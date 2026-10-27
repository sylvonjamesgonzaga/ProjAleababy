'use strict';
/* LoveBooth — camera/game/quiz locally; private cloud shares only after sign-in. */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const conf = window.LOVEBOOTH_CONFIG || {};
let toastTimeout;
function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => { el.hidden = true; }, 4500);
}
function safeText(el, txt) { if (el) el.textContent = String(txt ?? ''); }
/* Dark mode & WebAudio effects: entirely opt-in through browser interaction. */
let darkMode = localStorage.getItem('lovebooth-theme') === 'dark';
let muted = localStorage.getItem('lovebooth-muted') === 'yes';
let audioContext = null;
function sound(name = 'tap') {
  if (muted) return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    audioContext ||= new Ctx();
    if (audioContext.state === 'suspended') audioContext.resume();
    const sequences = {
      shutter:[[800,.045,0],[550,.075,.048]],
      countdown:[[510,.07,0]],
      flap:[[650,.06,0],[820,.05,.065]],
      point:[[700,.08,0],[980,.11,.075]],
      crash:[[360,.11,0],[180,.15,.11]],
      win:[[520,.12,0],[730,.13,.12],[1040,.25,.25]],
      tap:[[630,.045,0]]
    };
    for(const [freq,duration,delay] of (sequences[name] || sequences.tap)) {
      const oscillator=audioContext.createOscillator(), gain=audioContext.createGain();
      oscillator.type=name==='crash'?'triangle':'sine';
      oscillator.frequency.setValueAtTime(freq,audioContext.currentTime+delay);
      gain.gain.setValueAtTime(.0001,audioContext.currentTime+delay);
      gain.gain.exponentialRampToValueAtTime(name==='shutter'?.17:.085,audioContext.currentTime+delay+.008);
      gain.gain.exponentialRampToValueAtTime(.0001,audioContext.currentTime+delay+duration);
      oscillator.connect(gain);gain.connect(audioContext.destination);
      oscillator.start(audioContext.currentTime+delay);
      oscillator.stop(audioContext.currentTime+delay+duration+.01);
    }
  } catch(error) { /* sound effects are optional */ }
}
function syncTheme() {
  document.documentElement.dataset.theme = darkMode ? 'dark' : 'light';
  $('#themeToggle').innerHTML = darkMode ? '☀ <span>Light</span>' : '☾ <span>Dark</span>';
  $('#themeToggle').setAttribute('aria-label',darkMode?'Switch to light mode':'Switch to dark mode');
  document.querySelector('meta[name="theme-color"]').content=darkMode?'#211828':'#fff6f5';
}
function syncSound() {
  $('#soundToggle').innerHTML = muted ? '♩ <span>Muted</span>' : '♫ <span>Sound on</span>';
  $('#soundToggle').setAttribute('aria-label',muted?'Unmute sounds':'Mute sounds');
}
$('#themeToggle').addEventListener('click',()=>{darkMode=!darkMode;localStorage.setItem('lovebooth-theme',darkMode?'dark':'light');syncTheme();sound('tap');});
$('#soundToggle').addEventListener('click',()=>{muted=!muted;localStorage.setItem('lovebooth-muted',muted?'yes':'no');syncSound();if(!muted)sound('point');});
syncTheme();syncSound();
function navigate() {
  const pages = ['home', 'studio', 'arcade', 'scrapbook', 'letters', 'music'];
  const name = pages.includes(location.hash.substring(1)) ? location.hash.substring(1) : 'home';
  $$('.page').forEach(el => { el.hidden = el.dataset.page !== name; });
  $$('[data-nav]').forEach(el => {
    const active = el.dataset.nav === name;
    el.classList.toggle('is-active', active);
    if (active) el.setAttribute('aria-current', 'page'); else el.removeAttribute('aria-current');
  });
  $('#mobileNav').hidden = true;
  $('#menuToggle').setAttribute('aria-expanded', 'false');
  $('#menuToggle').setAttribute('aria-label', 'Open navigation');
  if (name !== 'studio') stopCamera();
  window.scrollTo({ top: 0, behavior: 'instant' });
}
$('#menuToggle').addEventListener('click', () => {
  const shouldOpen = $('#mobileNav').hidden;
  $('#mobileNav').hidden = !shouldOpen;
  $('#menuToggle').setAttribute('aria-expanded', String(shouldOpen));
  $('#menuToggle').setAttribute('aria-label', shouldOpen ? 'Close navigation' : 'Open navigation');
});
window.addEventListener('hashchange', navigate);
window.addEventListener('resize', () => {
  if (window.innerWidth > 1020) {
    $('#mobileNav').hidden = true;
    $('#menuToggle').setAttribute('aria-expanded', 'false');
  }
});
safeText($('#herNameHero'), conf.herName || 'cutie');
safeText($('#yourNameSignature'), conf.yourName || 'your favorite person');
safeText($('#footerYear'), String(new Date().getFullYear()));

/* PHOTO BOOTH — browser camera, four captured shots, canvas export */
let cameraStream = null;
let facingMode = 'user';
let shooting = false;
let shotData = [];
let motionClips = [];
let stripCanvas = null;
const video = $('#cameraVideo');
const filterCss = {
  natural: 'none',
  rosy: 'saturate(1.35) contrast(1.05) sepia(.12)',
  vintage: 'sepia(.42) saturate(.82) contrast(1.08)',
  mono: 'grayscale(1) contrast(1.18)',
  dreamy: 'saturate(1.08) hue-rotate(12deg) brightness(1.10)'
};
const frameStyles = {
  pink: { bg: '#ffe0e9', ink: '#af4a77', edge: '#ff9ebf' },
  lilac: { bg: '#e9dbfb', ink: '#73569c', edge: '#c2a2ea' },
  cream: { bg: '#fff4db', ink: '#9b6a59', edge: '#e7b9a0' },
  pixel: { bg: '#4a3053', ink: '#fff0fa', edge: '#ff90c1' }
};
function currentFilters() { return filterCss[$('#boothFilter').value] || 'none'; }
function updateCameraAppearance() { video.style.filter = currentFilters(); }
$('#boothFilter').addEventListener('change', updateCameraAppearance);
/* Robust camera lifecycle: permissions, fallback devices, and navigation races. */
let cameraRequestSerial = 0;
let cameraPending = false;
let cameraNote = '';
function cameraStatus(message) {
  cameraNote = message || '';
  refreshCameraControls();
}
function refreshCameraControls() {
  const running = Boolean(cameraStream && cameraStream.getVideoTracks().some(track => track.readyState === 'live'));
  safeText($('#cameraStatus'),cameraPending ? 'Opening your camera…' : cameraNote ||
    (shooting ? 'Taking your pictures! ♡' : running ? 'Camera is ready. Smile!' : 'Camera is off'));
  $('#toggleCamera').textContent = running ? 'Turn camera off' : cameraPending ? 'Opening…' : 'Turn camera on';
  $('#toggleCamera').disabled = cameraPending;
  $('#takePhotos').disabled = !running || shooting || shotData.length >= 4;
  $('#flipCamera').disabled = shooting || cameraPending;
  const help=$('#cameraHelp');
  if(help) {
    help.textContent = cameraNote && !running ? cameraNote : '';
    help.hidden = !(cameraNote && !running);
  }
}
function releaseCameraTracks() {
  const old=cameraStream;
  cameraStream=null;
  if(old) old.getTracks().forEach(track => track.stop());
  try{video.pause();}catch{}
  video.srcObject=null;
  video.hidden=true;
  $('#cameraPlaceholder').hidden=false;
}
function stopCamera() {
  ++cameraRequestSerial; // invalidate a pending permission request on route changes
  cameraPending=false;
  cameraNote='';
  releaseCameraTracks();
  refreshCameraControls();
}
function cameraFailureDescription(error) {
  const name=String(error?.name || '');
  const framePolicy=document.permissionsPolicy || document.featurePolicy;
  if(!window.isSecureContext)return 'Camera access needs HTTPS or localhost. Open the website directly using a secure link.';
  if(framePolicy?.allowsFeature && !framePolicy.allowsFeature('camera'))
    return 'The preview iframe blocks camera access. Open the website in a new tab (or allow camera on the iframe).';
  if(name==='NotAllowedError'||name==='PermissionDeniedError'||name==='SecurityError')
    return 'Camera permission was blocked. Allow Camera in this site’s browser permissions, then try again. Also check your device privacy settings.';
  if(name==='NotFoundError'||name==='DevicesNotFoundError')
    return 'No usable camera was detected. Connect/enable a camera or upload four pictures instead.';
  if(name==='NotReadableError'||name==='TrackStartError')
    return 'Your camera is busy or unavailable. Close Zoom/Meet/other camera apps, check system camera privacy, then retry.';
  if(name==='OverconstrainedError')return 'This camera cannot use the requested mode. Try switching front/back camera.';
  if(name==='AbortError')return 'Camera setup was interrupted. Please retry.';
  if(name==='NotSupportedError')return 'This browser cannot preview the selected camera. Try an updated browser or upload photos.';
  return 'Could not start the camera ('+(name || 'unknown error')+'). Check permission and the browser console, or upload four pictures instead.';
}
async function startCamera() {
  if(cameraPending || shooting)return;
  if(!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    const message='Camera requires a secure page (HTTPS or localhost). Open this preview in a browser tab, not an unsecured iframe.';
    cameraStatus(message);toast(message);return;
  }
  if($('#studio-heading')?.closest('.page')?.hidden)return;
  const requestId=++cameraRequestSerial;
  cameraPending=true;
  cameraNote='';
  releaseCameraTracks();
  refreshCameraControls();
  let stream=null;
  try {
    const policy=document.permissionsPolicy || document.featurePolicy;
    if(policy?.allowsFeature && !policy.allowsFeature('camera'))
      throw new DOMException('Camera disallowed by embedding permissions','NotAllowedError');
    try {
      stream=await navigator.mediaDevices.getUserMedia({
        audio:false,video:{facingMode:{ideal:facingMode}}
      });
    } catch(error) {
      // Some devices reject facingMode constraints despite having a working camera.
      if(!['NotFoundError','OverconstrainedError','ConstraintNotSatisfiedError'].includes(error?.name))throw error;
      stream=await navigator.mediaDevices.getUserMedia({audio:false,video:true});
    }
    if(requestId!==cameraRequestSerial || $('#studio-heading')?.closest('.page')?.hidden) {
      stream.getTracks().forEach(track=>track.stop());return;
    }
    cameraStream=stream;
    video.muted=true;video.defaultMuted=true;video.autoplay=true;video.playsInline=true;
    video.setAttribute('playsinline','');
    video.srcObject=stream;
    video.hidden=false;
    $('#cameraPlaceholder').hidden=true;
    updateCameraAppearance();
    try {await video.play();}
    catch(error) {
      if(requestId!==cameraRequestSerial)return;
      throw error;
    }
    if(requestId!==cameraRequestSerial)return;
    if(!stream.getVideoTracks().some(track=>track.readyState==='live'))
      throw new DOMException('Camera video ended','NotReadableError');
    stream.getVideoTracks().forEach(track=>track.addEventListener('ended',()=>{if(cameraStream===stream) {
      stopCamera();cameraStatus('Camera connection ended. Tap Turn camera on to reconnect.');
    }}));
    cameraNote='';
  } catch(error) {
    if(requestId!==cameraRequestSerial) {
      if(stream)stream.getTracks().forEach(track=>track.stop());
      return;
    }
    releaseCameraTracks();
    console.warn('LoveBooth camera failure:',error?.name,error?.message,error);
    const message=cameraFailureDescription(error);
    cameraNote=message;
    toast(message);
  } finally {
    if(requestId===cameraRequestSerial){cameraPending=false;refreshCameraControls();}
  }
}
$('#toggleCamera').addEventListener('click',()=>{if(cameraStream)stopCamera();else startCamera();});
$('#flipCamera').addEventListener('click',async()=>{
  facingMode=facingMode==='user'?'environment':'user';
  if(cameraStream)await startCamera();
  else toast('Camera switched. Tap Turn camera on to try it.');
});
window.addEventListener('pagehide', stopCamera);
function coverDraw(ctx, source, x, y, w, h, flip = false) {
  const sw = source.videoWidth || source.naturalWidth || source.width;
  const sh = source.videoHeight || source.naturalHeight || source.height;
  if (!sw || !sh) throw new Error('Image is not ready yet.');
  const scale = Math.max(w / sw, h / sh);
  const cropW = w / scale, cropH = h / scale;
  const cropX = (sw - cropW) / 2, cropY = (sh - cropH) / 2;
  ctx.save();
  if (flip) { ctx.translate(x + w, y); ctx.scale(-1, 1); ctx.drawImage(source, cropX, cropY, cropW, cropH, 0, 0, w, h); }
  else ctx.drawImage(source, cropX, cropY, cropW, cropH, x, y, w, h);
  ctx.restore();
}
function captureShot() {
  if (!cameraStream || video.readyState < 2) throw new Error('Camera is not ready.');
  const canvas = document.createElement('canvas');
  canvas.width = 840; canvas.height = 630;
  const ctx = canvas.getContext('2d');
  ctx.filter = currentFilters();
  coverDraw(ctx, video, 0, 0, canvas.width, canvas.height, facingMode === 'user');
  ctx.filter = 'none';
  return canvas.toDataURL('image/jpeg', .90);
}
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function runCountdown(seconds) {
  for (let n = seconds; n > 0; n--) {
    safeText($('#cameraCountdown'), n);
    $('#cameraCountdown').hidden = false;
    sound('countdown');
    await wait(1000);
  }
  if (seconds === 0) await wait(400);
  $('#cameraCountdown').hidden = true;
}
function renderShots() {
  const slots = $$('.shot-slot');
  slots.forEach((slot, idx) => {
    slot.replaceChildren();
    if (shotData[idx]) {
      const img = document.createElement('img'); img.src = shotData[idx]; img.alt = `Photo ${idx + 1}`;
      slot.append(img);
      if(motionClips[idx]) {
        const play=document.createElement('button');play.className='shot-live';play.textContent='▶ LIVE';
        play.type='button';play.setAttribute('aria-label',`Play live moment ${idx+1}`);
        play.addEventListener('click',()=>openMotion(motionClips[idx]));slot.append(play);
      }
    } else {
      const number = document.createElement('span'); number.textContent = String(idx + 1).padStart(2, '0'); slot.append(number);
    }
  });
  safeText($('#shotCounter'), `${shotData.length} / 4`);
  $('#resultPanel').hidden = true;
  stripCanvas = null;
  refreshCameraControls();
}
function clearShots() { if (shooting) return; shotData = []; motionClips = []; $('#uploadPhotos').value = ''; renderShots(); toast('Fresh start! Ready for new memories. ♡'); }
$('#clearPhotos').addEventListener('click', clearShots);
$('#takePhotos').addEventListener('click', async () => {
  if (shooting || !cameraStream || shotData.length >= 4) return;
  shooting = true; refreshCameraControls();
  try {
    while (shotData.length < 4 && cameraStream) {
      safeText($('#cameraStatus'), `Pose ${shotData.length + 1} of 4 — get ready!`);
      await runCountdown(Number($('#boothCountdown').value));
      if (!cameraStream) break;
      let movie = null;
      if($('#captureMode').value === 'motion') movie = await recordMotionMoment();
      const still = captureShot();
      sound('shutter');
      shotData.push(still); motionClips.push(movie);
      renderShots();
      await wait(500);
    }
    if (shotData.length === 4) await renderStrip();
  } catch (error) { console.error(error); toast('Could not take a photo. Please try again.'); }
  finally { shooting = false; $('#cameraCountdown').hidden = true; refreshCameraControls(); }
});
async function imageFromDataUrl(src) {
  const img = new Image();
  img.src = src;
  if (img.decode) await img.decode();
  else await new Promise((res, rej) => { img.onload = res; img.onerror = rej; });
  return img;
}
$('#uploadPhotos').addEventListener('change', async event => {
  if (shooting) return;
  const files = [...event.target.files].filter(f => f.type.startsWith('image/'));
  if (!files.length) return;
  const allowed = files.slice(0, 4 - shotData.length);
  try {
    for (const file of allowed) {
      if (file.size > 15 * 1024 * 1024) { toast('Each photo must be smaller than 15 MB.'); continue; }
      const src = URL.createObjectURL(file);
      try {
        const img = await imageFromDataUrl(src);
        const canvas = document.createElement('canvas'); canvas.width = 840; canvas.height = 630;
        const ctx = canvas.getContext('2d'); ctx.filter = currentFilters();
        coverDraw(ctx, img, 0, 0, 840, 630);
        shotData.push(canvas.toDataURL('image/jpeg', .9)); motionClips.push(null);
        renderShots();
      } finally { URL.revokeObjectURL(src); }
    }
    if (shotData.length === 4) await renderStrip();
    else toast(`${shotData.length} of 4 photos ready. Add ${4 - shotData.length} more!`);
  } catch (error) { console.error(error); toast('One photo could not be opened. Try another file.'); }
  event.target.value = '';
});
function roundRect(ctx, x, y, w, h, r, fill) {
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fillStyle = fill; ctx.fill();
}
async function renderStrip() {
  if (shotData.length !== 4) return;
  try {
    const imgs = await Promise.all(shotData.map(imageFromDataUrl));
    if (document.fonts?.ready) await document.fonts.ready;
    const layout = $('#boothLayout').value;
    const themeName = $('#boothFrame').value;
    const theme = frameStyles[themeName] || frameStyles.pink;
    const stickerStyle = $('#boothStickers').value;
    const isGrid = layout === 'grid';
    const w = isGrid ? 1000 : 780;
    const h = isGrid ? 1150 : 2220;
    const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = theme.bg; ctx.fillRect(0, 0, w, h);
    const caption = $('#boothCaption').value.trim().slice(0, 42) || 'you + me = ♡';
    // Print-quality image spacing in both layout modes.
    const photos = isGrid
      ? [{ x: 52, y: 135 }, { x: 507, y: 135 }, { x: 52, y: 487 }, { x: 507, y: 487 }]
      : [{ x: 72, y: 160 }, { x: 72, y: 625 }, { x: 72, y: 1090 }, { x: 72, y: 1555 }];
    const pw = isGrid ? 441 : 636, ph = isGrid ? 330 : 435;
    ctx.fillStyle = theme.ink;
    ctx.textAlign = 'center';
    ctx.font = `600 ${isGrid ? 50 : 43}px 'Fredoka',sans-serif`;
    ctx.fillText('LOVEBOOTH ♡', w / 2, isGrid ? 89 : 98);
    imgs.forEach((img, i) => {
      const { x, y } = photos[i];
      ctx.fillStyle = theme.edge;
      ctx.fillRect(x - 7, y - 7, pw + 14, ph + 14);
      coverDraw(ctx, img, x, y, pw, ph);
      if (themeName === 'pixel') { ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.strokeRect(x, y, pw, ph); }
      if (stickerStyle !== 'none') {
        const sticker = stickerStyle === 'bows' ? '🎀' : stickerStyle === 'stars' ? '✦' : '♥';
        ctx.font = `${isGrid ? 44 : 52}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.shadowColor = '#63415b'; ctx.shadowBlur = 5;
        ctx.fillStyle = stickerStyle === 'stars' ? '#fff7a7' : '#ff8caf';
        ctx.fillText(sticker, x + pw - 33, y + 61);
        ctx.shadowBlur = 0;
      }
    });
    const d = new Date();
    ctx.fillStyle = theme.ink;
    const footerY = isGrid ? 954 : 2075;
    ctx.font = `600 ${isGrid ? 49 : 46}px 'Caveat',cursive`;
    // Fit long captions rather than clipping them.
    let fontSize = isGrid ? 49 : 46;
    while (fontSize > 20 && ctx.measureText(caption).width > w - 80) {
      fontSize -= 2; ctx.font = `600 ${fontSize}px 'Caveat',cursive`;
    }
    ctx.fillText(caption, w / 2, footerY);
    ctx.font = `700 ${isGrid ? 21 : 20}px 'DM Sans',sans-serif`;
    ctx.fillText(`${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}    ✦    made with love`, w / 2, footerY + 50);
    ctx.font = `${isGrid ? 50 : 42}px sans-serif`;
    ctx.fillText('♡  ✦  ♡', w / 2, isGrid ? 1074 : 2177);
    stripCanvas = canvas;
    $('#previewMotion').hidden = !motionClips.some(Boolean);
    $('#downloadMotion').hidden = !motionClips.some(Boolean);
    $('#stripOutput').src = canvas.toDataURL('image/png');
    $('#resultPanel').hidden = false;
    safeText($('#resultFeedback'), 'Your photos stay on your device unless you choose to save or share them.');
    toast('Ta-da! Your photo keepsake is ready. ♡');
    $('#resultPanel').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (error) { console.error(error); toast('Could not assemble the photo strip.'); }
}
$('#boothLayout').addEventListener('change', () => { if (shotData.length === 4) renderStrip(); });
$('#boothFrame').addEventListener('change', () => { if (shotData.length === 4) renderStrip(); });
$('#boothStickers').addEventListener('change', () => { if (shotData.length === 4) renderStrip(); });
$('#boothCaption').addEventListener('change', () => { if (shotData.length === 4) renderStrip(); });
async function recordMotionMoment() {
  if (!cameraStream || typeof MediaRecorder === 'undefined') return null;
  const mime = ['video/mp4','video/webm;codecs=vp8','video/webm'].find(t=>MediaRecorder.isTypeSupported(t));
  if (!mime) return null;
  try {
    const pieces=[];
    const recorder=new MediaRecorder(cameraStream,{mimeType:mime,videoBitsPerSecond:400000});
    recorder.ondataavailable=e=>{if(e.data?.size)pieces.push(e.data);};
    const done=new Promise(resolve=>{recorder.onstop=()=>resolve(pieces.length?new Blob(pieces,{type:mime.startsWith('video/mp4')?'video/mp4':'video/webm'}):null);recorder.onerror=()=>resolve(null);});
    recorder.start();
    await wait(1600); // brief moving clip, still captured immediately afterward
    if(recorder.state!=='inactive')recorder.stop();
    const clip=await done;
    return clip?.size && clip.size<14*1024*1024 ? clip : null;
  } catch(e){console.warn('Live capture unavailable:',e);return null;}
}
let activeMotionUrl = null;
function openMotion(blobOrUrl) {
  if(!blobOrUrl)return;
  if(activeMotionUrl?.startsWith('blob:'))URL.revokeObjectURL(activeMotionUrl);
  activeMotionUrl = typeof blobOrUrl==='string' ? blobOrUrl : URL.createObjectURL(blobOrUrl);
  const player=$('#motionPlayer');player.src=activeMotionUrl;
  $('#motionDialog').showModal();player.play().catch(()=>{});
}
$('#previewMotion').addEventListener('click',()=>openMotion(motionClips.find(Boolean)));
$('#downloadMotion').addEventListener('click',()=>{
  const clip=motionClips.find(Boolean);if(!clip)return;
  const url=URL.createObjectURL(clip),a=document.createElement('a');a.href=url;
  a.download=`lovebooth-live-${manilaDay(new Date())}.${clip.type==='video/mp4'?'mp4':'webm'}`;
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
});
$('#motionClose').addEventListener('click',()=>$('#motionDialog').close());
$('#motionDialog').addEventListener('close',()=>{$('#motionPlayer').pause();$('#motionPlayer').removeAttribute('src');$('#motionPlayer').load();if(activeMotionUrl?.startsWith('blob:'))URL.revokeObjectURL(activeMotionUrl);activeMotionUrl=null;});
$('#downloadStrip').addEventListener('click', () => {
  if (!stripCanvas) return;
  const anchor = document.createElement('a');
  anchor.href = stripCanvas.toDataURL('image/png');
  anchor.download = `lovebooth-${new Date().toISOString().slice(0,10)}.png`;
  document.body.append(anchor); anchor.click(); anchor.remove();
  toast('Saved! Keep this little moment close. ♡');
});

/* SCRAPBOOK — signed private cloud for couple accounts, or IndexedDB fallback. */
let memoryDb = null;
let memoryDbUnavailable = false;
const fallbackMemories = [];
let activeObjectUrls = [];
async function getMemoryDb() {
  if (memoryDbUnavailable || !window.indexedDB) throw new Error('Local storage unavailable');
  if (memoryDb) return memoryDb;
  memoryDb = await new Promise((resolve, reject) => {
    const request = indexedDB.open('LoveBoothMemoryBook', 1);
    request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains('memories')) request.result.createObjectStore('memories', { keyPath: 'id' }); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Memory book is open in another tab'));
  });
  return memoryDb;
}
async function dbOperation(mode, callback) {
  const db = await getMemoryDb();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('memories', mode);
    const req = callback(transaction.objectStore('memories'));
    let result;
    req.onsuccess = () => { result = req.result; };
    req.onerror = () => reject(req.error);
    transaction.oncomplete = () => resolve(result);
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}
function randomId() { return `${Date.now()}-${Math.random().toString(36).slice(2)}`; }
async function addMemory(record) {
  try { await dbOperation('readwrite', store => store.put(record)); }
  catch (error) { memoryDbUnavailable = true; fallbackMemories.push(record); toast('Local memory storage is unavailable. This memory will last only until you close this page.'); }
  await renderMemories();
}
async function loadMemories() {
  if (memoryDbUnavailable) return [...fallbackMemories];
  try { return await dbOperation('readonly', store => store.getAll()); }
  catch { memoryDbUnavailable = true; return [...fallbackMemories]; }
}
async function removeMemory(id) {
  if (!window.confirm('Remove this memory?')) return;
  if (!memoryDbUnavailable) {
    try { await dbOperation('readwrite', store => store.delete(id)); }
    catch { toast('Could not delete memory. Please try again.'); return; }
  } else {
    const index = fallbackMemories.findIndex(item => item.id === id);
    if (index !== -1) fallbackMemories.splice(index, 1);
  }
  await renderMemories();
}
async function renderMemories() {
  activeObjectUrls.forEach(url => URL.revokeObjectURL(url)); activeObjectUrls = [];
  // Never mix personal offline memories between private spaces.
  const localItems = [];
  const cloudItems = (window.LoveCloud?.records || []).map(item=>({...item,source:'cloud',date:item.memory_date,createdAt:Date.parse(item.created_at)}));
  const items=[...cloudItems,...localItems].sort((a,b)=>b.createdAt-a.createdAt);
  const grid = $('#memoryGrid'); grid.replaceChildren();
  safeText($('#memoryCount'), `(${items.length})`);
  if (!items.length) {
    const empty = document.createElement('div'); empty.className = 'memory-empty';
    const doodle = document.createElement('div'); doodle.className = 'empty-doodle'; doodle.textContent = '♡ ✿';
    const title = document.createElement('h3'); title.textContent = 'Your first memory goes here ♡';
    const p = document.createElement('p'); p.textContent = 'No photos in this space yet. Start your story with a favorite picture, or save a photobooth strip. Your photos stay private to this space.';
    const link = document.createElement('a'); link.href = '#studio'; link.className = 'text-link'; link.textContent = 'Try the photo booth ↗';
    empty.append(doodle, title, p, link); grid.append(empty); return;
  }
  items.forEach(record => {
    const card = document.createElement('article'); card.className = 'memory-card';
    let src = record.imageUrl || null;
    if(record.image) {src=URL.createObjectURL(record.image);activeObjectUrls.push(src);}
    if(src) {
      const img=document.createElement('img');img.src=src;img.alt=record.title;img.loading='lazy';
      img.addEventListener('click',()=>showPhoto(src,record.title)); img.tabIndex=0;
      img.addEventListener('keydown',e=>{if(e.key==='Enter')showPhoto(src,record.title);});
      card.append(img);
    }
    if(record.motion || record.motionUrl) {
      const play=document.createElement('button');play.className='memory-live';play.type='button';play.textContent='▶ Play Live moment';
      play.addEventListener('click',()=>openMotion(record.motion || record.motionUrl));card.append(play);
    }
    const meta = document.createElement('div'); meta.className = 'memory-meta';
    const textPart = document.createElement('div');
    const title = document.createElement('h3'); title.textContent = record.title;
    const time = document.createElement('time');
    if (record.date) { time.textContent = record.date; time.dateTime = record.date; }
    textPart.append(title, time);
    const del = document.createElement('button'); del.type = 'button'; del.className = 'memory-delete'; del.textContent = 'Remove'; del.setAttribute('aria-label', `Remove memory ${record.title}`);
    del.addEventListener('click', async () => {
      if(record.source==='cloud') {
        if(!confirm('Remove this memory from our shared album?'))return;
        try {await window.LoveCloud.remove(record);toast('Removed from our shared album.');}catch(e){toast(`Remove failed: ${e.message}`);}
      } else removeMemory(record.id);
    });
    if(record.source==='cloud' && record.owner_id!==window.LoveCloud?.user?.id)del.hidden=true;
    if(record.source==='cloud') {const tag=document.createElement('span');tag.className='cloud-tag';tag.textContent='☁ Shared';textPart.append(tag);}
    meta.append(textPart, del); card.append(meta); grid.append(card);
  });
}
function canvasToBlob(canvas, type = 'image/jpeg', quality = .84) {
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Cannot create image blob')), type, quality));
}
/* Compress uploads, but keep original-resolution photobooth downloads unchanged.
   WebP falls back to JPEG on browsers without WebP canvas encoding. */
async function optimizePhotoForCloud(fileOrCanvas) {
  let image, objectUrl=null;
  try {
    if (fileOrCanvas instanceof HTMLCanvasElement) image=fileOrCanvas;
    else {
      objectUrl=URL.createObjectURL(fileOrCanvas);
      image=await imageFromDataUrl(objectUrl);
    }
    const width=image.naturalWidth||image.width;
    const height=image.naturalHeight||image.height;
    if(!width||!height)throw new Error('The selected image could not be decoded.');
    let maxEdge=1440;
    for(let attempt=0;attempt<6;attempt++) {
      const factor=Math.min(1,maxEdge/Math.max(width,height));
      const canvas=document.createElement('canvas');
      canvas.width=Math.max(1,Math.round(width*factor));
      canvas.height=Math.max(1,Math.round(height*factor));
      const context=canvas.getContext('2d');
      if(!context)throw new Error('Image compression unavailable on this browser');
      context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);
      context.drawImage(image,0,0,canvas.width,canvas.height);
      const quality=Math.max(.60,.84-attempt*.045);
      let result=await canvasToBlob(canvas,'image/webp',quality);
      if(result.type!=='image/webp')result=await canvasToBlob(canvas,'image/jpeg',quality);
      if(result.size<=1024*1024)return result;
      maxEdge=Math.round(maxEdge*.82);
    }
    throw new Error('Could not compress photo under 1 MB. Choose a smaller picture.');
  } finally {if(objectUrl)URL.revokeObjectURL(objectUrl);}
}
$('#memoryForm').addEventListener('submit', async event => {
  event.preventDefault();
  const file = $('#memoryPhoto').files[0];
  const title = $('#memoryTitle').value.trim();
  const status = $('#memoryFormStatus');
  if (!file || !file.type.startsWith('image/')) { safeText(status, 'Please choose a picture.'); return; }
  if (file.size > 15 * 1024 * 1024) { safeText(status, 'Please choose a photo smaller than 15 MB.'); return; }
  if (!title) { safeText(status, 'Your memory needs a title.'); return; }
  const button = $('#memoryForm button[type="submit"]'); button.disabled = true;
  safeText(status,'Uploading privately to your space...');
  try {
    if (!window.LoveCloud?.space) throw new Error('Create or join a private space first.');
    const blob=await optimizePhotoForCloud(file);
    await window.LoveCloud.save({title,date:$('#memoryDate').value,kind:'memory',image:blob});
    event.target.reset();safeText(status,'Saved privately to this space! ♡');window.dispatchEvent(new CustomEvent('lovebooth:celebrate',{detail:{kind:'memory'}}));
  }catch(error){console.error(error);safeText(status,error.message||'Could not save. Please retry.');}
  finally { button.disabled = false; }
});
$('#saveStrip').addEventListener('click', async () => {
  if (!stripCanvas) return;
  const btn = $('#saveStrip'); btn.disabled = true;
  try {
    const blob = await optimizePhotoForCloud(stripCanvas);
    if(window.LoveCloud?.user) {
      const clip=motionClips.find(Boolean)||null;
      const uploadMotion=clip?.size<=4*1024*1024?clip:null;
      await window.LoveCloud.save({ title:'From our LoveBooth ♡', date:manilaDay(new Date()), kind:'booth', image:blob, motion:uploadMotion });
      if(clip && !uploadMotion)toast('Live Moment clip was too large for cloud storage; still photo saved.');
      safeText($('#resultFeedback'), 'Saved privately to both devices — streak updated! ♡');
    } else {
      throw new Error('Create or join a space to share this strip. You can still download the PNG.');
    }
    sound('win');toast('Your photo strip is in your private scrapbook!');window.dispatchEvent(new CustomEvent('lovebooth:celebrate',{detail:{kind:'photo'}}));
  } catch (error) {console.error(error);safeText($('#resultFeedback'),error.message);toast(error.message);}
  finally { btn.disabled = false; }
});
renderMemories();

/* FLAPPY DRAGON — native canvas game, supports tap, mouse and Space. */
const dragonCanvas=$('#dragonCanvas'),dctx=dragonCanvas.getContext('2d');
let dragonState='ready',dragonY=225,dragonSpeed=0,dragonScore=0,dragonPipes=[],dragonFrame=0,dragonLast=0,dragonRaf=0;
const dragonBestKey=()=>`lovebooth-dragon-best-${window.LoveCloud?.space?.id||'guest'}`;
let dragonBest=Number(localStorage.getItem(dragonBestKey())||0);
safeText($('#dragonBest'),dragonBest);
const dW=420,dH=480;
function drawPixelBox(x,y,w,h,color){dctx.fillStyle=color;dctx.fillRect(Math.round(x),Math.round(y),w,h);}
function drawDragon(y,wing=0) {
  const x=110;
  dctx.save();dctx.translate(x,y);dctx.rotate(Math.max(-.35,Math.min(.6,dragonSpeed*.035)));
  drawPixelBox(-22,-10,44,30,'#6b4597');drawPixelBox(-13,-23,28,25,'#a68adc');drawPixelBox(2,-30,26,25,'#a68adc');
  drawPixelBox(15,-16,22,19,'#bd92e8');drawPixelBox(23,-8,18,10,'#f1c2eb');
  drawPixelBox(-31,-12,14,19,'#a68adc');drawPixelBox(-42,-3,14,10,'#a68adc');
  drawPixelBox(-16,wing?-25:-12,20,23,'#f3a8d4');drawPixelBox(-11,wing?-33:-18,13,10,'#ffdbf0');
  drawPixelBox(11,-19,8,8,'#311f54');drawPixelBox(14,-18,3,3,'#fff');
  drawPixelBox(21,3,7,5,'#f6dc8e');dctx.restore();
}
function drawDragonStage(t) {
  const sky=dctx.createLinearGradient(0,0,0,dH);sky.addColorStop(0,'#a8c6f8');sky.addColorStop(1,'#ffdeee');dctx.fillStyle=sky;dctx.fillRect(0,0,dW,dH);
  for(let i=0;i<5;i++){
    const x=(i*114-(t*.35)%540+540)%540-60,y=67+(i%3)*86;
    drawPixelBox(x,y,65,16,'#ffffffbd');drawPixelBox(x+16,y-12,35,14,'#ffffffbd');
  }
  dctx.fillStyle='#da9dd2';
  for(const pipe of dragonPipes){
    const lower=pipe.gapY+160;
    drawPixelBox(pipe.x,0,67,pipe.gapY-80,'#9261c4');drawPixelBox(pipe.x-5,pipe.gapY-100,77,22,'#c28bdd');
    drawPixelBox(pipe.x,lower+18,67,dH-lower-40,'#9261c4');drawPixelBox(pipe.x-5,lower+12,77,22,'#c28bdd');
    drawPixelBox(pipe.x+17,pipe.gapY-126,12,12,'#fde5a8');drawPixelBox(pipe.x+38,lower+50,12,12,'#fde5a8');
  }
  drawPixelBox(0,dH-24,dW,24,'#7ac1a5');drawPixelBox(0,dH-24,dW,5,'#b4e2b4');
  drawDragon(dragonY,Math.floor(t/150)%2);
  if(dragonState!=='playing'){
    dctx.textAlign='center';dctx.font='bold 15px "Press Start 2P",monospace';
    dctx.fillStyle='#36224c';dctx.fillText(dragonState==='over'?'GAME OVER':'FLAPPY DRAGON',dW/2,100);
    dctx.font='bold 14px "DM Sans",sans-serif';dctx.fillText('Tap / click / SPACE to fly ♡',dW/2,130);
  }
}
function stopDragon(message){
  dragonState='over';cancelAnimationFrame(dragonRaf);drawDragonStage(performance.now());
  sound('crash');safeText($('#dragonMessage'),message||`You flew through ${dragonScore} gates!`);
  $('#startDragon').textContent='↻ Try again';$('#startDragon').disabled=false;
}
function dragonLoop(now) {
  if(dragonState!=='playing')return;
  const dt=Math.min(33,now-dragonLast||16)/16.667;
  dragonLast=now;dragonFrame+=dt;
  dragonSpeed+=.34*dt;dragonY+=dragonSpeed*dt;
  if(dragonFrame>100){dragonFrame=0;dragonPipes.push({x:dW+8,gapY:112+Math.random()*105,passed:false});}
  for(const pipe of dragonPipes){
    pipe.x-=2.1*dt;
    if(!pipe.passed && pipe.x+67<95){pipe.passed=true;dragonScore++;sound('point');safeText($('#dragonScore'),dragonScore);
      if(dragonScore>dragonBest){dragonBest=dragonScore;localStorage.setItem(dragonBestKey(),dragonBest);safeText($('#dragonBest'),dragonBest);}}
    const collideX=110+19>pipe.x && 110-19<pipe.x+67;
    const inGap=dragonY-23>=pipe.gapY-80 && dragonY+22<=pipe.gapY+172;
    if(collideX && !inGap){stopDragon();return;}
  }
  dragonPipes=dragonPipes.filter(p=>p.x>-85);
  if(dragonY<25||dragonY>dH-51){stopDragon();return;}
  drawDragonStage(now);dragonRaf=requestAnimationFrame(dragonLoop);
}
function startDragon(){
  dragonState='playing';dragonY=225;dragonSpeed=-4.5;dragonFrame=0;dragonScore=0;dragonPipes=[];
  dragonLast=performance.now();safeText($('#dragonScore'),'0');safeText($('#dragonMessage'),'Fly through the candy gates!');
  $('#startDragon').textContent='🐉 Flying...';$('#startDragon').disabled=true;
  sound('flap');cancelAnimationFrame(dragonRaf);dragonRaf=requestAnimationFrame(dragonLoop);dragonCanvas.focus({preventScroll:true});
}
function flapDragon(){if(dragonState!=='playing'){startDragon();return;}dragonSpeed=-5.7;sound('flap');}
$('#startDragon').addEventListener('click',startDragon);
dragonCanvas.addEventListener('pointerdown',e=>{e.preventDefault();flapDragon();});
window.addEventListener('keydown',e=>{
  if(e.code!=='Space'||!location.hash.includes('arcade')||['INPUT','TEXTAREA','SELECT','BUTTON'].includes(document.activeElement?.tagName))return;
  if($('#quizEditDialog').open)return;
  e.preventDefault();flapDragon();
});
drawDragonStage(0);
window.addEventListener('hashchange',()=>{if(location.hash!=='#arcade'&&dragonState==='playing')stopDragon('Paused. Come back and try again!');});

$('#gameDialogClose').addEventListener('click', () => $('#gameDialog').close());
$('#gameDialogOkay').addEventListener('click', () => $('#gameDialog').close());
$('#gameDialog').addEventListener('click', e => { if (e.target === $('#gameDialog')) $('#gameDialog').close(); });

/* LITTLE LOVE QUIZ — edit the questions in config.js */
let quizIndex = -1;
let quizScore = 0;
let quizSelected = false;
let quizFinished = false;
let quizQuestions = Array.isArray(conf.quizQuestions) ? conf.quizQuestions : [];

function presentQuestion() {
  if (!quizQuestions.length) { safeText($('#quizQuestion'), 'Add questions to config.js to play!'); return; }
  const q = quizQuestions[quizIndex];
  safeText($('#quizProgress'), `QUESTION ${String(quizIndex + 1).padStart(2, '0')} / ${String(quizQuestions.length).padStart(2, '0')}`);
  $('#quizBar').style.width = `${(quizIndex / quizQuestions.length) * 100}%`;
  safeText($('#quizQuestion'), q.question);
  $('#quizOptions').replaceChildren(); safeText($('#quizFeedback'), '');
  quizSelected = false;
  q.answers.forEach((answer, i) => {
    const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'quiz-option'; btn.textContent = `${String.fromCharCode(65+i)}.  ${answer}`;
    btn.addEventListener('click', () => {
      if (quizSelected) return;
      quizSelected = true;
      if (i === q.correct) { quizScore++;sound('point'); } else sound('tap');
      $$('.quiz-option', $('#quizOptions')).forEach((option, index) => {
        option.disabled = true;
        if (index === q.correct) option.classList.add('correct');
        else if (index === i) option.classList.add('wrong');
      });
      safeText($('#quizFeedback'), q.note || (i === q.correct ? 'Sweet answer! ♡' : 'Every answer can be a cute story.'));
      $('#quizNext').disabled = false;
      $('#quizNext').textContent = quizIndex === quizQuestions.length - 1 ? 'See my results ↗' : 'Next question ↗';
      safeText($('#quizScore'), `${quizScore} / ${quizQuestions.length} sweet answers`);
    });
    $('#quizOptions').append(btn);
  });
  $('#quizNext').disabled = true;
  $('#quizNext').textContent = 'Pick an answer first ♡';
}
$('#quizNext').addEventListener('click', () => {
  if (quizFinished) { quizFinished = false; quizIndex = -1; quizScore = 0; }
  quizIndex++;
  if (quizIndex >= quizQuestions.length) {
    quizFinished = true; sound('win');window.dispatchEvent(new CustomEvent('lovebooth:celebrate',{detail:{kind:'quiz'}}));
    $('#quizBar').style.width = '100%';
    safeText($('#quizProgress'), 'GAME COMPLETE');
    safeText($('#quizQuestion'), `${quizScore} / ${quizQuestions.length} — a perfect little adventure! ♡`);
    $('#quizOptions').replaceChildren();
    const message = document.createElement('p'); message.className = 'quiz-empty';
    message.textContent = 'No matter the score, our little moments are the real prize. ✨';
    $('#quizOptions').append(message);
    safeText($('#quizFeedback'), 'Psst... there are no losers in our love arcade.');
    $('#quizNext').textContent = '↻ Play again'; $('#quizNext').disabled = false; return;
  }
  presentQuestion();
});

/* OPEN-WHEN LETTERS — content comes from config.js */
let letters=Array.isArray(conf.letters)?conf.letters:[];
function renderLetters() {
  const grid=$('#letterGrid');grid.replaceChildren();
  letters.forEach((letter)=>{
    const btn=document.createElement('button');btn.type='button';btn.className=`letter-card letter-${letter.color||'pink'}`;
    const emoji=document.createElement('span');emoji.className='letter-icon';emoji.textContent=letter.emoji||'💌';
    const title=document.createElement('h3');title.textContent=letter.title||'For you';
    const desc=document.createElement('p');desc.textContent=letter.short||'A tiny love note';
    const link=document.createElement('span');link.className='letter-open';link.textContent='Open this letter ↗';
    btn.append(emoji,title,desc,link);
    btn.addEventListener('click',()=>{
      safeText($('#dialogTitle'),`When ${(letter.title||'you need me').toLowerCase()}...`);
      safeText($('#dialogBody'),letter.body||'You deserve all the love in the world. ♡');
      safeText($('#dialogSignature'),`Always, ${$('#yourNameSignature').textContent||'me'} ♡`);
      $('#letterDialog').showModal();sound('tap');
    });grid.append(btn);
  });
}
renderLetters();
$('#letterClose').addEventListener('click', () => $('#letterDialog').close());
$('#letterDialog').addEventListener('click', e => { if (e.target === $('#letterDialog')) $('#letterDialog').close(); });

navigate();

/* Shared photo memories, streak, editable quiz and personal starter gallery. */
function manilaDay(date) {
  const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Manila',day:'2-digit',month:'2-digit',year:'numeric'});
  const p=Object.fromEntries(fmt.formatToParts(date).map(x=>[x.type,x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}
function renderFeaturedCloud() {
  const grid=$('#featuredGrid');grid.replaceChildren();
  const items=(window.LoveCloud?.records||[]).filter(item=>!!item.imageUrl).slice(0,8);
  $('#featuredGallery').hidden=!items.length;
  items.forEach(item=>{
    const figure=document.createElement('figure');figure.className='featured-photo';
    const img=document.createElement('img');img.src=item.imageUrl;img.alt=item.title;img.loading='lazy';
    const caption=document.createElement('figcaption');caption.textContent=item.title;
    const button=document.createElement('button');button.type='button';button.className='featured-open';
    button.setAttribute('aria-label',`View ${item.title}`);
    button.addEventListener('click',()=>showPhoto(item.imageUrl,item.title));
    figure.append(img,caption,button);grid.append(figure);
  });
}
function showPhoto(url,title='Our little moment ♡') {
  safeText($('#photoDialogTitle'),title);
  $('#photoDialogImage').src=url;
  $('#photoDialog').showModal();sound('tap');
}
$('#photoDialogClose').addEventListener('click',()=>$('#photoDialog').close());
$('#photoDialog').addEventListener('close',()=>$('#photoDialogImage').removeAttribute('src'));
function updateStreak() {
  const cloud=window.LoveCloud;
  if(!cloud?.space){safeText($('#streakCount'),'—');safeText($('#streakMessage'),'Join a space and save a photostrip to begin your shared streak.');return;}
  const dates=new Set((cloud.records||[]).filter(x=>x.kind==='booth').map(x=>x.photo_day));
  const today=manilaDay(new Date());
  const yesterday=manilaDay(new Date(Date.now()-86400000));
  let day=dates.has(today)?today:yesterday, count=0;
  while(dates.has(day)){
    count++;
    const d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()-1);
    day=d.toISOString().slice(0,10);
  }
  safeText($('#streakCount'),`${count} day${count===1?'':'s'}`);
  safeText($('#streakMessage'),dates.has(today)?'You kept your streak glowing today! Come back tomorrow. ♡':
    count?'Add a photobooth strip today to keep your streak alive!':'Your shared streak starts with your first saved photobooth strip.');
}
window.addEventListener('lovecloud:updated',()=>{renderMemories();renderFeaturedCloud();updateStreak();});
window.addEventListener('lovecloud:streak',updateStreak);
window.addEventListener('lovecloud:session',()=>{
  updateStreak();
  $('#quizSaveHint').textContent=window.LoveCloud?.space?'Your quiz syncs only within this private space.':'Join a space to save a custom quiz.';
});
window.addEventListener('lovecloud:quiz',event=>{
  if(Array.isArray(event.detail)) {
    quizQuestions=event.detail.length?event.detail:(conf.quizQuestions||[]);
    quizIndex=-1;quizFinished=false;quizScore=0;
    $('#quizNext').disabled=false;$('#quizNext').textContent='Start quiz ↗';
    safeText($('#quizQuestion'),'Ready for our customized love quiz?');
    $('#quizOptions').replaceChildren();
  }
});

const quizRows=$('#quizEditRows');
function newQuizRow(item={question:'',answers:['','',''],correct:0,note:''}){
  const card=document.createElement('fieldset');card.className='quiz-edit-row';
  const legend=document.createElement('legend');legend.textContent=`Question ${quizRows.children.length+1}`;card.append(legend);
  const question=document.createElement('input');question.className='q-question';question.placeholder='Where did we first meet?';question.maxLength=220;question.value=item.question||'';
  const qLabel=document.createElement('label');qLabel.textContent='Question';qLabel.append(question);card.append(qLabel);
  (item.answers?.length===3?item.answers:['','','']).forEach((answer,i)=>{
    const input=document.createElement('input');input.className='q-answer';input.placeholder=`Answer ${i+1}`;input.maxLength=160;input.value=answer;
    const l=document.createElement('label');l.textContent=`Answer ${i+1}`;l.append(input);card.append(l);
  });
  const select=document.createElement('select');select.className='q-correct';
  ['Answer 1','Answer 2','Answer 3'].forEach((name,i)=>{const o=document.createElement('option');o.value=i;o.textContent=name;select.append(o);});
  select.value=String(item.correct||0);const correctLabel=document.createElement('label');correctLabel.textContent='Correct answer';correctLabel.append(select);card.append(correctLabel);
  const note=document.createElement('input');note.className='q-note';note.value=item.note||'';note.maxLength=220;note.placeholder='A cute explanation (optional)';
  const noteLabel=document.createElement('label');noteLabel.textContent='Sweet message after answering';noteLabel.append(note);card.append(noteLabel);
  const remove=document.createElement('button');remove.type='button';remove.className='btn btn-outline';remove.textContent='Remove question';
  remove.addEventListener('click',()=>{card.remove();quizRows.querySelectorAll('legend').forEach((el,i)=>el.textContent=`Question ${i+1}`);});card.append(remove);
  quizRows.append(card);
}
$('#editQuiz').addEventListener('click',()=>{
  quizRows.replaceChildren();quizQuestions.forEach(newQuizRow);$('#quizEditStatus').textContent='';
  $('#quizEditDialog').showModal();sound('tap');
});
$('#quizEditClose').addEventListener('click',()=>$('#quizEditDialog').close());
$('#addQuizQuestion').addEventListener('click',()=>{if(quizRows.children.length<20)newQuizRow();else safeText($('#quizEditStatus'),'Maximum 20 questions.');});
$('#saveQuizQuestions').addEventListener('click',async()=>{
  const questions=[];
  for(const row of quizRows.children){
    const question=$('.q-question',row).value.trim();
    const answers=$$('.q-answer',row).map(el=>el.value.trim());
    if(!question||answers.some(a=>!a)){safeText($('#quizEditStatus'),'Please complete each question and all three answers.');return;}
    questions.push({question,answers,correct:Number($('.q-correct',row).value),note:$('.q-note',row).value.trim()});
  }
  if(!questions.length){safeText($('#quizEditStatus'),'Add at least one question.');return;}
  const button=$('#saveQuizQuestions');button.disabled=true;
  try {
    if(!window.LoveCloud?.space)throw new Error('Create or join a space before saving its quiz.');
    await window.LoveCloud.saveQuiz(questions);
    quizQuestions=questions;
    quizIndex=-1;quizScore=0;quizFinished=false;$('#quizNext').disabled=false;$('#quizNext').textContent='Start quiz ↗';
    $('#quizOptions').replaceChildren();safeText($('#quizQuestion'),'Ready for our custom quiz? ♡');
    $('#quizEditDialog').close();sound('win');
    toast('Quiz saved for your private space! ♡');
  } catch(error){safeText($('#quizEditStatus'),`Could not sync quiz: ${error.message}`);}
  finally{button.disabled=false;}
});
updateStreak();

/* PRIVATE SPACE PERSONALIZATION */
const spaceDialog=$('#spaceSettingsDialog');
const defaultLetters=Array.isArray(conf.letters)?conf.letters:[];
let lastSpaceId=null;
function applySpaceSettings(settings){
  safeText($('#herNameHero'),settings.her_name||'cutie');
  safeText($('#yourNameSignature'),settings.your_name||'your favorite person');
  letters=Array.isArray(settings.letters)&&settings.letters.length?settings.letters:defaultLetters;
  renderLetters();
  const prefs=settings.booth_preferences||{};
  if(prefs.frame && [...$('#boothFrame').options].some(opt=>opt.value===prefs.frame))$('#boothFrame').value=prefs.frame;
  if(typeof prefs.caption==='string')$('#boothCaption').value=prefs.caption.slice(0,42);
  for(const [id,key] of [['boothLayout','layout'],['boothFilter','filter'],['boothStickers','stickers'],['boothCountdown','countdown']]){
    const element=$('#'+id);
    if(prefs[key] && [...element.options].some(opt=>opt.value===prefs[key]))element.value=prefs[key];
  }
  updateCameraAppearance();
}
window.addEventListener('lovecloud:settings',event=>applySpaceSettings(event.detail||{}));
window.addEventListener('lovecloud:session',()=>{
  const id=window.LoveCloud?.space?.id||null;
  if(lastSpaceId!==id){
    lastSpaceId=id;
    // Prevent displaying one space's personalized content in another space.
    applySpaceSettings({her_name:'cutie',your_name:'your favorite person',letters:defaultLetters,booth_preferences:{frame:'pink',layout:'strip',filter:'natural',stickers:'hearts',countdown:'3',caption:'you + me = ♡'}});
    dragonBest=Number(localStorage.getItem(dragonBestKey())||0);safeText($('#dragonBest'),dragonBest);
    quizQuestions=Array.isArray(conf.quizQuestions)?conf.quizQuestions:[];
    quizIndex=-1;quizScore=0;quizFinished=false;$('#quizNext').disabled=false;$('#quizNext').textContent='Start quiz ↗';
    safeText($('#quizQuestion'),'Ready for a little love quiz? ♡');$('#quizOptions').replaceChildren();
  }
});
$('#customizeSpace').addEventListener('click',()=>{
  const settings=window.LoveCloud?.settings||{};
  $('#spaceHerName').value=settings.her_name||'cutie';
  $('#spaceYourName').value=settings.your_name||'your favorite person';
  $('#spaceDefaultFrame').value=settings.booth_preferences?.frame||'pink';
  $('#spaceDefaultLayout').value=settings.booth_preferences?.layout||'strip';
  $('#spaceDefaultFilter').value=settings.booth_preferences?.filter||'natural';
  $('#spaceDefaultStickers').value=settings.booth_preferences?.stickers||'hearts';
  $('#spaceDefaultCountdown').value=settings.booth_preferences?.countdown||'3';
  $('#spaceDefaultCaption').value=settings.booth_preferences?.caption||'you + me = ♡';
  const items=Array.isArray(settings.letters)&&settings.letters.length?settings.letters:defaultLetters;
  const grid=$('#spaceLetterFields');grid.replaceChildren();
  items.forEach((item,i)=>{
    const wrapper=document.createElement('label');wrapper.textContent=`${item.emoji||'💌'} ${item.title||`Letter ${i+1}`}`;
    const title=document.createElement('input');title.type='text';title.maxLength=70;title.value=item.title||'';title.className='space-letter-title';title.setAttribute('aria-label','Letter title');
    const textarea=document.createElement('textarea');textarea.rows=3;textarea.maxLength=1800;textarea.value=item.body||'';
    wrapper.append(title,textarea);grid.append(wrapper);
  });
  safeText($('#spaceSettingsStatus'),'');spaceDialog.showModal();
});
$('#spaceSettingsClose').addEventListener('click',()=>spaceDialog.close());
$('#spaceSettingsForm').addEventListener('submit',async event=>{
  event.preventDefault();
  const button=$('#spaceSettingsForm button[type="submit"]');button.disabled=true;
  try {
    const items=Array.isArray(window.LoveCloud?.settings?.letters)&&window.LoveCloud.settings.letters.length?window.LoveCloud.settings.letters:defaultLetters;
    const edited=Array.from($('#spaceLetterFields').querySelectorAll('label')).map((row,i)=>({
      ...items[i],title:row.querySelector('input').value.trim()||`Letter ${i+1}`,body:row.querySelector('textarea').value.trim()
    }));
    await window.LoveCloud.saveSettings({
      her_name:$('#spaceHerName').value.trim(),your_name:$('#spaceYourName').value.trim(),
      letters:edited,booth_preferences:{frame:$('#spaceDefaultFrame').value,layout:$('#spaceDefaultLayout').value,filter:$('#spaceDefaultFilter').value,stickers:$('#spaceDefaultStickers').value,countdown:$('#spaceDefaultCountdown').value,caption:$('#spaceDefaultCaption').value.trim()}
    });
    spaceDialog.close();toast('Your space has been customized! ♡');sound('win');
  }catch(error){safeText($('#spaceSettingsStatus'),error.message||'Could not save settings.');}
  finally{button.disabled=false;}
});
