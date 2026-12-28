'use strict';
/* LoveBooth — camera/game/quiz locally; private cloud shares only after sign-in. */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const conf = window.LOVEBOOTH_CONFIG || {};
const store = {
  get(key) { try { return localStorage.getItem(key); } catch { return null; } },
  set(key, value) { try { localStorage.setItem(key, value); } catch { /* storage blocked */ } }
};
const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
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
let darkMode = store.get('lovebooth-theme') === 'dark';
let muted = store.get('lovebooth-muted') === 'yes';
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
      tap:[[630,.045,0]],
      paper:[[300,.05,0],[360,.05,.28],[430,.07,.6]],
      print:Array.from({length:9},(_,i)=>[i%2?210:180,.1,i*.26])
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
  document.querySelector('meta[name="theme-color"]').content=darkMode?'#17132a':'#fff6f5';
}
function syncSound() {
  $('#soundToggle').innerHTML = muted ? '♩ <span>Muted</span>' : '♫ <span>Sound on</span>';
  $('#soundToggle').setAttribute('aria-label',muted?'Unmute sounds':'Mute sounds');
}
$('#themeToggle').addEventListener('click',()=>{darkMode=!darkMode;store.set('lovebooth-theme',darkMode?'dark':'light');syncTheme();sound('tap');});
$('#soundToggle').addEventListener('click',()=>{muted=!muted;store.set('lovebooth-muted',muted?'yes':'no');syncSound();if(!muted)sound('point');});
syncTheme();syncSound();
const pageTitles = { home:'LoveBooth ♡ A little world for us', studio:'Photo booth', arcade:'Love arcade', scrapbook:'Scrapbook', letters:'Letters', music:'Music' };
let currentPage = null;
let tapPoint = null;
/* Remember where a link was tapped so the next room can open from that spot. */
document.addEventListener('click', event => {
  const link = event.target.closest?.('a[href^="#"]');
  if (!link) return;
  const box = link.getBoundingClientRect();
  tapPoint = event.detail ? [event.clientX, event.clientY] : [box.left + box.width / 2, box.top + box.height / 2];
}, true);
function showPage(name) {
  $$('.page').forEach(el => { el.hidden = el.dataset.page !== name; });
  $$('[data-nav]').forEach(el => {
    const active = el.dataset.nav === name;
    el.classList.toggle('is-active', active);
    if (active) el.setAttribute('aria-current', 'page'); else el.removeAttribute('aria-current');
  });
  document.documentElement.dataset.room = name;
  document.title = name === 'home' ? pageTitles.home : `${pageTitles[name]} · LoveBooth`;
  $('#mobileNav').hidden = true;
  $('#menuToggle').setAttribute('aria-expanded', 'false');
  $('#menuToggle').setAttribute('aria-label', 'Open navigation');
  window.scrollTo({ top: 0, behavior: 'instant' });
  // The link that was used may be on the page that just closed; keep keyboard focus in view.
  if (currentPage && !document.activeElement?.getClientRects().length) $('#main').focus({ preventScroll: true });
  currentPage = name;
}
function navigate() {
  const requested = location.hash.substring(1);
  const name = pageTitles[requested] ? requested : 'home';
  if (name !== 'studio') stopCamera();
  const root = document.documentElement;
  root.style.setProperty('--tap-x', tapPoint ? `${tapPoint[0]}px` : '50%');
  root.style.setProperty('--tap-y', tapPoint ? `${tapPoint[1]}px` : '50%');
  tapPoint = null;
  const animate = currentPage && currentPage !== name && document.startViewTransition &&
    !reduceMotion() && !document.hidden && !document.body.classList.contains('tour-is-open');
  if (!animate) { showPage(name); return; }
  const change = document.startViewTransition(() => showPage(name));
  change.ready.catch(() => {}); change.finished.catch(() => {});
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
/* Safari ignores CanvasRenderingContext2D.filter, so photos taken on an iPhone used to come out
   unfiltered even though the live preview looked right. Detect that and do the maths by hand. */
const canvasFilterWorks = (() => {
  try {
    const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d');
    ctx.filter = 'grayscale(1)'; ctx.fillStyle = '#f00'; ctx.fillRect(0, 0, 1, 1);
    const [red, green] = ctx.getImageData(0, 0, 1, 1).data;
    return Math.abs(red - green) < 4;
  } catch { return false; }
})();
function filterMatrix(name, value) {
  const mix = (from, to, t) => from.map((row, y) => row.map((n, x) => n + (to[y][x] - n) * t));
  const same = [[1,0,0,0],[0,1,0,0],[0,0,1,0]];
  const gray = [0,1,2].map(() => [.2126,.7152,.0722,0]);
  if (name === 'saturate') return mix(gray, same, value);
  if (name === 'grayscale') return mix(same, gray, Math.min(1, value));
  if (name === 'sepia') return mix(same, [[.393,.769,.189,0],[.349,.686,.168,0],[.272,.534,.131,0]], Math.min(1, value));
  if (name === 'brightness') return same.map(row => row.map(n => n * value));
  if (name === 'contrast') return same.map(row => [...row.slice(0, 3).map(n => n * value), 127.5 * (1 - value)]);
  if (name === 'hue-rotate') {
    const c = Math.cos(value * Math.PI / 180), k = Math.sin(value * Math.PI / 180);
    return [[.213+c*.787-k*.213,.715-c*.715-k*.715,.072-c*.072+k*.928,0],
      [.213-c*.213+k*.143,.715+c*.285+k*.140,.072-c*.072-k*.283,0],
      [.213-c*.213-k*.787,.715-c*.715+k*.715,.072+c*.928+k*.072,0]];
  }
  return same;
}
function applyFilterByHand(ctx, width, height, css) {
  const steps = [...css.matchAll(/([\w-]+)\(([\d.]+)(?:deg)?\)/g)].map(m => filterMatrix(m[1], Number(m[2])));
  if (!steps.length) return;
  const image = ctx.getImageData(0, 0, width, height), data = image.data;
  const clamp = n => n < 0 ? 0 : n > 255 ? 255 : n;
  for (let i = 0; i < data.length; i += 4) {
    let red = data[i], green = data[i+1], blue = data[i+2];
    for (const m of steps) {
      const nr = clamp(m[0][0]*red + m[0][1]*green + m[0][2]*blue + m[0][3]);
      const ng = clamp(m[1][0]*red + m[1][1]*green + m[1][2]*blue + m[1][3]);
      blue = clamp(m[2][0]*red + m[2][1]*green + m[2][2]*blue + m[2][3]);
      red = nr; green = ng;
    }
    data[i] = red; data[i+1] = green; data[i+2] = blue;
  }
  ctx.putImageData(image, 0, 0);
}
/* One 4:3 photo with the chosen filter baked in. */
function photoFrom(source, mirrored = false, w = 840, h = 630, quality = .9) {
  const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (canvasFilterWorks) ctx.filter = currentFilters();
  coverDraw(ctx, source, 0, 0, w, h, mirrored);
  if (!canvasFilterWorks) applyFilterByHand(ctx, w, h, currentFilters());
  return canvas.toDataURL('image/jpeg', quality);
}
function currentFilters() { return filterCss[$('#boothFilter').value] || 'none'; }
function updateCameraAppearance() {
  video.style.filter = currentFilters();
  // Only the selfie camera is mirrored, matching what the saved photo does.
  video.classList.toggle('is-mirrored', facingMode === 'user');
}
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
    (shooting ? 'Taking your pictures! ♡' : shotData.length === 4 ? 'Not your best one? Tap a photo to retake it.' : running ? 'Camera is ready. Smile!' : 'Camera is off'));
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
  return photoFrom(video, facingMode === 'user');
}
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
function flashScreen() {
  const el = $('#cameraFlash');
  el.classList.remove('is-on'); void el.offsetWidth; el.classList.add('is-on');
}
async function runCountdown(seconds) {
  const el = $('#cameraCountdown');
  for (let n = seconds; n > 0; n--) {
    if (!cameraStream) break;
    safeText(el, n);
    el.hidden = false;
    el.classList.remove('is-tick'); void el.offsetWidth; el.classList.add('is-tick');
    sound('countdown');
    await wait(1000);
  }
  if (seconds === 0) await wait(400);
  $('#cameraCountdown').hidden = true;
}
/* The four thumbnails beside the camera. Tapping one offers to retake just that photo. */
let pickedShot = null;
function drawShots() {
  $$('.shot-slot').forEach((slot, idx) => {
    slot.replaceChildren(); slot.classList.remove('is-new', 'is-next');
    if (shotData[idx]) {
      const pick = document.createElement('button'); pick.type = 'button'; pick.className = 'shot-pick';
      pick.setAttribute('aria-label', `Photo ${idx + 1}${motionClips[idx] ? ' with live moment' : ''}. Retake or replace it`);
      const img = document.createElement('img'); img.src = shotData[idx]; img.alt = '';
      pick.append(img); pick.addEventListener('click', () => pickShot(pickedShot === idx ? null : idx));
      slot.append(pick);
      if (motionClips[idx]) {
        const live = document.createElement('span'); live.className = 'shot-live'; live.textContent = '▶ LIVE'; live.ariaHidden = 'true';
        slot.append(live);
      }
    } else {
      const number = document.createElement('span'); number.textContent = String(idx + 1).padStart(2, '0'); slot.append(number);
    }
  });
  safeText($('#shotCounter'), `${shotData.length} / 4`);
  pickShot(null);
}
function pickShot(idx) {
  if (idx !== null && shooting) return;
  // Photos taken together show both people, so one phone alone can't redo them.
  if (idx !== null && document.body.classList.contains('is-far')) { toast('These were taken together. Use “Take 4 new ones together” to redo them.'); return; }
  pickedShot = idx;
  $$('.shot-slot').forEach((slot, i) => {
    slot.classList.toggle('is-picked', i === idx);
    slot.querySelector('.shot-pick')?.setAttribute('aria-pressed', String(i === idx));
  });
  $('#shotTools').hidden = idx === null; $('#cameraBar').hidden = idx !== null;
  if (idx === null) return;
  safeText($('#shotToolsTitle'), `Photo ${idx + 1}`);
  $('#shotPlay').hidden = !motionClips[idx];
}
function renderShots() {
  drawShots();
  $('#resultPanel').hidden = true;
  stripCanvas = null; stripSerial++;
  decor = []; selectedDecor = null; renderDecor(); markStripUnsaved();
  refreshCameraControls();
}
/* Countdown, optional live clip, then the photo. Gives null if the camera went away meanwhile. */
async function takeOne(message) {
  safeText($('#cameraStatus'), message);
  await runCountdown(Number($('#boothCountdown').value));
  if (!cameraStream) return null;
  const movie = $('#captureMode').value === 'motion' ? await recordMotionMoment() : null;
  if (!cameraStream) return null; // left the booth mid-pose
  const still = captureShot();
  sound('shutter'); flashScreen();
  return { still, movie };
}
/* Swap one photo and keep everything else, including the stickers on the strip. */
async function replaceShot(idx, still, movie = null) {
  shotData[idx] = still; motionClips[idx] = movie;
  drawShots(); $$('.shot-slot')[idx].classList.add('is-new');
  if (shotData.length === 4) await renderStrip();
  toast(`Photo ${idx + 1} is replaced.${shotData.length === 4 ? ' Your strip is updated. ♡' : ''}`);
}
$('#shotRetake').addEventListener('click', async () => {
  const idx = pickedShot; if (idx === null || shooting || cameraPending) return;
  if (!cameraStream) await startCamera();
  if (!cameraStream || shooting || !shotData[idx]) return;
  shooting = true; pickShot(null); refreshCameraControls();
  $$('.shot-slot')[idx].classList.add('is-next');
  try {
    const shot = await takeOne(`Photo ${idx + 1} again — get ready!`);
    if (shot) await replaceShot(idx, shot.still, shot.movie);
  } catch (error) { console.error(error); toast('Could not take a photo. Your old one is still here.'); }
  finally { shooting = false; $('#cameraCountdown').hidden = true; $$('.shot-slot')[idx].classList.remove('is-next'); refreshCameraControls(); }
});
$('#shotPlay').addEventListener('click', () => openMotion(motionClips[pickedShot]));
$('#shotToolsClose').addEventListener('click', () => { const slot = $$('.shot-slot')[pickedShot]; pickShot(null); slot?.querySelector('.shot-pick')?.focus(); });
$('#shotReplace').addEventListener('click', () => $('#replacePhoto').click());
$('#replacePhoto').addEventListener('change', async event => {
  const file = event.target.files[0], idx = pickedShot; event.target.value = '';
  if (!file || idx === null || shooting) return;
  if (file.size > 15 * 1024 * 1024) { toast('Each photo must be smaller than 15 MB.'); return; }
  const src = URL.createObjectURL(file);
  try {
    const still = photoFrom(await imageFromDataUrl(src));
    if (shotData[idx] && !shooting) await replaceShot(idx, still);
  } catch (error) { console.error(error); toast('That photo could not be opened. Try another file.'); }
  finally { URL.revokeObjectURL(src); refreshCameraControls(); }
});
$('#retakeFromStrip').addEventListener('click', () => {
  $('.camera-shell').scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' });
  $('.shot-pick')?.focus({ preventScroll: true });
});
function clearShots() { if (shooting) return; shotData = []; motionClips = []; $('#uploadPhotos').value = ''; renderShots(); toast('Fresh start! Ready for new memories. ♡'); }
$('#clearPhotos').addEventListener('click', clearShots);
$('#takePhotos').addEventListener('click', async () => {
  if (shooting || !cameraStream || shotData.length >= 4) return;
  shooting = true; refreshCameraControls();
  try {
    while (shotData.length < 4 && cameraStream) {
      $$('.shot-slot')[shotData.length].classList.add('is-next');
      const shot = await takeOne(`Pose ${shotData.length + 1} of 4 — get ready!`);
      if (!shot) break;
      shotData.push(shot.still); motionClips.push(shot.movie);
      renderShots();
      $$('.shot-slot')[shotData.length - 1].classList.add('is-new');
      await wait(600);
    }
    if (shotData.length === 4) await renderStrip({ reveal: true });
  } catch (error) { console.error(error); toast('Could not take a photo. Please try again.'); }
  finally { shooting = false; $('#cameraCountdown').hidden = true; $$('.shot-slot').forEach(slot => slot.classList.remove('is-next')); refreshCameraControls(); }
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
  if (shotData.length >= 4) { toast('You already have four photos. Tap Start over to make a new strip.'); event.target.value = ''; return; }
  const allowed = files.slice(0, 4 - shotData.length);
  try {
    for (const file of allowed) {
      if (file.size > 15 * 1024 * 1024) { toast('Each photo must be smaller than 15 MB.'); continue; }
      const src = URL.createObjectURL(file);
      try {
        const img = await imageFromDataUrl(src);
        shotData.push(photoFrom(img)); motionClips.push(null);
        renderShots();
      } finally { URL.revokeObjectURL(src); }
    }
    if (shotData.length === 4) await renderStrip({ reveal: true });
    else toast(`${shotData.length} of 4 photos ready. Add ${4 - shotData.length} more!`);
  } catch (error) { console.error(error); toast('One photo could not be opened. Try another file.'); }
  event.target.value = '';
});
/* DECORATE — stickers the couple drops on a finished strip. x/y are 0–1 of the strip. */
let decor = [];
let selectedDecor = null;
let stripSerial = 0;
let stripUrl = null;
function markStripUnsaved() {
  const button = $('#saveStrip');
  button.disabled = false; button.textContent = '☁ Save to shared scrapbook';
}
function placeSticker(el, item) {
  el.style.left = `${item.x * 100}%`; el.style.top = `${item.y * 100}%`;
  el.style.setProperty('--s', item.s); el.style.setProperty('--r', `${item.r}deg`);
}
function selectDecor(item) {
  selectedDecor = item;
  $('#decorTools').hidden = !item;
  $$('.sticker', $('#decorLayer')).forEach((el, i) => el.classList.toggle('is-selected', decor[i] === item));
}
function renderDecor() {
  const layer = $('#decorLayer'); layer.replaceChildren();
  decor.forEach(item => {
    const el = document.createElement('button'); el.type = 'button'; el.className = 'sticker';
    el.innerHTML = LoveStickers.svg(item.id);
    el.setAttribute('aria-label', `${LoveStickers.names[item.id]} sticker. Drag it, or use the arrow keys to move it.`);
    placeSticker(el, item);
    LoveStickers.draggable(el, { box: layer, get: () => item,
      set: pos => { Object.assign(item, pos); placeSticker(el, item); },
      onPick: () => selectDecor(item), onDrop: markStripUnsaved });
    el.addEventListener('focus', () => selectDecor(item));
    el.addEventListener('keydown', event => {
      const action = { Delete:'remove', Backspace:'remove', '+':'bigger', '=':'bigger', '-':'smaller', r:'rotate' }[event.key];
      if (action) { event.preventDefault(); changeDecor(action); }
    });
    layer.append(el);
  });
  selectDecor(decor.includes(selectedDecor) ? selectedDecor : null);
}
function changeDecor(action) {
  const item = selectedDecor; if (!item) return;
  if (action === 'remove') { decor = decor.filter(other => other !== item); renderDecor(); }
  else {
    if (action === 'bigger') item.s = Math.min(2.6, item.s * 1.18);
    if (action === 'smaller') item.s = Math.max(.45, item.s / 1.18);
    if (action === 'rotate') item.r += 15;
    placeSticker($$('.sticker', $('#decorLayer'))[decor.indexOf(item)], item);
  }
  markStripUnsaved();
}
LoveStickers.ids.forEach(id => {
  const button = document.createElement('button'); button.type = 'button'; button.innerHTML = LoveStickers.svg(id);
  button.setAttribute('aria-label', `Add ${LoveStickers.names[id].toLowerCase()} sticker`);
  button.addEventListener('click', () => {
    if (decor.length >= 30) { toast('That is a lot of stickers! Remove one to add another.'); return; }
    const item = { id, x: .25 + Math.random() * .5, y: .2 + Math.random() * .6, s: 1, r: Math.round(Math.random() * 30 - 15) };
    decor.push(item); selectedDecor = item; renderDecor(); markStripUnsaved(); sound('tap');
  });
  $('#stickerTray').append(button);
});
$$('[data-decor]').forEach(button => button.addEventListener('click', () => changeDecor(button.dataset.decor)));
/* The printed strip plus its stickers, for saving and downloading. */
async function decoratedStrip() {
  const canvas = document.createElement('canvas'); canvas.width = stripCanvas.width; canvas.height = stripCanvas.height;
  const ctx = canvas.getContext('2d'); ctx.drawImage(stripCanvas, 0, 0);
  const base = canvas.width * ($('#stripBoard').classList.contains('is-grid') ? .17 : .26);
  for (const item of decor) {
    const art = await LoveStickers.image(item.id), size = base * item.s;
    ctx.save(); ctx.translate(item.x * canvas.width, item.y * canvas.height); ctx.rotate(item.r * Math.PI / 180);
    ctx.drawImage(art, -size / 2, -size / 2, size, size); ctx.restore();
  }
  return canvas;
}
function playPrinter() {
  const printer = $('#printer');
  $('#resultPanel').scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' });
  if (reduceMotion()) return;
  printer.classList.remove('is-printing'); void printer.offsetWidth; printer.classList.add('is-printing');
  sound('print');
  setTimeout(() => printer.classList.remove('is-printing'), 2700);
}
async function renderStrip({ reveal = false } = {}) {
  if (shotData.length !== 4) return;
  const serial = ++stripSerial; // a newer change wins if two renders overlap
  try {
    const cornerArt = { bows: 'bow', stars: 'star', hearts: 'heart' }[$('#boothStickers').value];
    const corner = cornerArt ? await LoveStickers.image(cornerArt) : null;
    const imgs = await Promise.all(shotData.map(imageFromDataUrl));
    if (document.fonts?.ready) await document.fonts.ready;
    const layout = $('#boothLayout').value;
    const themeName = $('#boothFrame').value;
    const theme = frameStyles[themeName] || frameStyles.pink;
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
      if (corner) { const size = isGrid ? 88 : 112; ctx.drawImage(corner, x + pw - size * .78, y - size * .24, size, size); }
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
    // Encoding a strip this big in one go froze the page just as the printer started, so let the browser do it in the background.
    const url = URL.createObjectURL(await canvasToBlob(canvas, 'image/png'));
    if (serial !== stripSerial) { URL.revokeObjectURL(url); return; }
    if (stripUrl) URL.revokeObjectURL(stripUrl);
    stripUrl = url; stripCanvas = canvas; markStripUnsaved();
    $('#stripBoard').classList.toggle('is-grid', isGrid);
    $('#previewMotion').hidden = !motionClips.some(Boolean);
    $('#downloadMotion').hidden = !motionClips.some(Boolean);
    $('#stripOutput').src = url;
    $('#resultPanel').hidden = false;
    if (reveal) {
      safeText($('#resultFeedback'), 'Your photos stay on your device unless you choose to save or share them.');
      playPrinter();
    }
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
$('#downloadStrip').addEventListener('click', async () => {
  if (!stripCanvas) return;
  try {
    const blob = await canvasToBlob(await decoratedStrip(), 'image/png');
    const url = URL.createObjectURL(blob), anchor = document.createElement('a');
    anchor.href = url; anchor.download = `lovebooth-${manilaDay(new Date())}.png`;
    document.body.append(anchor); anchor.click(); anchor.remove(); setTimeout(() => URL.revokeObjectURL(url), 1500);
    toast('Saved! Keep this little moment close. ♡');
  } catch (error) { console.error(error); toast('Could not prepare the download. Please try again.'); }
});

/* SCRAPBOOK — private cloud album for the active space. */
const displayTitle = item => String(item.title || '').startsWith('LoveBooth cover ·') ? 'Our cover photo ♡' : item.title;
function renderMemories() {
  const cloudItems = (window.LoveCloud?.records || []).map(item=>({...item,title:displayTitle(item),source:'cloud',date:item.memory_date,createdAt:Date.parse(item.created_at)}));
  const items=cloudItems.sort((a,b)=>b.createdAt-a.createdAt);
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
    const card = document.createElement('article'); card.className = record.kind === 'booth' ? 'memory-card is-strip' : 'memory-card';
    card.dataset.id = record.id;
    const src = record.imageUrl || null;
    if(src) {
      const img=document.createElement('img');img.src=src;img.alt=record.title;img.loading='lazy';img.decoding='async';
      img.addEventListener('click',()=>showPhoto(src,record.title,record.id)); img.tabIndex=0; img.setAttribute('role','button');
      img.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();showPhoto(src,record.title,record.id);}});
      card.append(img);
    }
    if(record.motionUrl) {
      const play=document.createElement('button');play.className='memory-live';play.type='button';play.textContent='▶ Play Live moment';
      play.addEventListener('click',()=>openMotion(record.motionUrl));card.append(play);
    }
    const meta = document.createElement('div'); meta.className = 'memory-meta';
    const textPart = document.createElement('div');
    const title = document.createElement('h3'); title.textContent = record.title;
    const time = document.createElement('time');
    if (record.date) { time.textContent = record.date; time.dateTime = record.date; }
    textPart.append(title, time);
    const del = document.createElement('button'); del.type = 'button'; del.className = 'memory-delete'; del.textContent = 'Remove'; del.setAttribute('aria-label', `Remove memory ${record.title}`);
    del.addEventListener('click', async () => {
      if(!confirm('Remove this memory from our shared album?'))return;
      try {await window.LoveCloud.remove(record);toast('Removed from our shared album.');}catch(e){toast(`Remove failed: ${e.message}`);}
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
  const btn = $('#saveStrip'); btn.disabled = true; btn.textContent = 'Saving…';
  const serial = stripSerial; let saved = false;
  try {
    const blob = await optimizePhotoForCloud(await decoratedStrip());
    if(window.LoveCloud?.user) {
      const clip=motionClips.find(Boolean)||null;
      const uploadMotion=clip?.size<=4*1024*1024?clip:null;
      await window.LoveCloud.save({ title:'From our LoveBooth ♡', date:manilaDay(new Date()), kind:'booth', image:blob, motion:uploadMotion });
      if(clip && !uploadMotion)toast('Live Moment clip was too large for cloud storage; still photo saved.');
      safeText($('#resultFeedback'), 'Saved privately to your space. Streak updated! ♡');
    } else {
      throw new Error('Create or join a space to share this strip. You can still download the PNG.');
    }
    saved = true;
    sound('win');toast('Your photo strip is in your private scrapbook!');window.dispatchEvent(new CustomEvent('lovebooth:celebrate',{detail:{kind:'photo'}}));
  } catch (error) {console.error(error);safeText($('#resultFeedback'),error.message);toast(error.message);}
  finally {
    // Stay disabled once saved, so a second tap cannot upload the same strip again.
    if (saved && serial === stripSerial) btn.textContent = '♥ Saved to our scrapbook'; else markStripUnsaved();
  }
});
renderMemories();

/* FLAPPY DRAGON — native canvas game, supports tap, mouse and Space. */
const dragonCanvas=$('#dragonCanvas'),dctx=dragonCanvas.getContext('2d');
dctx.scale(2,2); // drawn at 420×480, rendered at twice that so text stays sharp
let dragonState='ready',dragonY=225,dragonSpeed=0,dragonScore=0,dragonPipes=[],dragonFrame=0,dragonLast=0,dragonRaf=0;
const dragonBestKey=()=>`lovebooth-dragon-best-${window.LoveCloud?.space?.id||'guest'}`;
let dragonBest=Number(store.get(dragonBestKey())||0);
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
  const dt=Math.max(0,Math.min(33,now-dragonLast))/16.667;
  dragonLast=now;dragonFrame+=dt;
  dragonSpeed+=.34*dt;dragonY+=dragonSpeed*dt;
  if(dragonFrame>100){dragonFrame=0;dragonPipes.push({x:dW+8,gapY:112+Math.random()*105,passed:false});}
  for(const pipe of dragonPipes){
    pipe.x-=2.1*dt;
    if(!pipe.passed && pipe.x+67<95){pipe.passed=true;dragonScore++;sound('point');safeText($('#dragonScore'),dragonScore);
      if(dragonScore>dragonBest){dragonBest=dragonScore;store.set(dragonBestKey(),dragonBest);safeText($('#dragonBest'),dragonBest);}}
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
  if(document.querySelector('dialog[open]')||document.body.classList.contains('tour-is-open'))return;
  e.preventDefault();flapDragon();
});
drawDragonStage(0);
window.addEventListener('hashchange',()=>{if(location.hash!=='#arcade'&&dragonState==='playing')stopDragon('Paused. Come back and try again!');});

/* LITTLE LOVE QUIZ — edit the questions in config.js */
let quizIndex = -1;
let quizScore = 0;
let quizSelected = false;
let quizFinished = false;
let quizQuestions = Array.isArray(conf.quizQuestions) ? conf.quizQuestions : [];

function resetQuiz(heading) {
  quizIndex = -1; quizScore = 0; quizFinished = false; quizSelected = false;
  $('#quizNext').disabled = false; $('#quizNext').textContent = 'Start quiz ↗';
  $('#quizBar').style.width = '0%';
  safeText($('#quizProgress'), 'READY?'); safeText($('#quizFeedback'), ''); safeText($('#quizScore'), 'Made just for us ♡');
  safeText($('#quizQuestion'), heading); $('#quizOptions').replaceChildren();
}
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
  if (quizFinished) { quizFinished = false; quizIndex = -1; quizScore = 0; safeText($('#quizScore'), 'Made just for us ♡'); }
  quizIndex++;
  if (quizIndex >= quizQuestions.length) {
    quizFinished = true; sound('win');window.dispatchEvent(new CustomEvent('lovebooth:celebrate',{detail:{kind:'quiz'}}));
    $('#quizBar').style.width = '100%';
    safeText($('#quizProgress'), 'GAME COMPLETE');
    safeText($('#quizQuestion'), quizScore === quizQuestions.length ? `${quizScore} / ${quizQuestions.length}, a perfect score! ♡` : `${quizScore} / ${quizQuestions.length} sweet answers ♡`);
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
// Lowercase only the first letter, so names inside a title keep their capitals.
const lowerFirst=text=>/^I\b/.test(text)?text:text.charAt(0).toLowerCase()+text.slice(1);
function renderLetters() {
  const grid=$('#letterGrid');grid.replaceChildren();
  letters.forEach((letter)=>{
    const btn=document.createElement('button');btn.type='button';const tone=['blue','pink','cream','yellow','purple','rose'].includes(letter.color)?letter.color:'pink';
    btn.className=`letter-card letter-${tone}`;
    const emoji=document.createElement('span');emoji.className='letter-icon';emoji.textContent=letter.emoji||'💌';
    const title=document.createElement('h3');title.textContent=letter.title||'For you';
    const desc=document.createElement('p');desc.textContent=letter.short||'A tiny love note';
    const link=document.createElement('span');link.className='letter-open';link.textContent='Open this letter ↗';
    btn.append(emoji,title,desc,link);
    btn.addEventListener('click',()=>{
      safeText($('#dialogTitle'),`When ${lowerFirst(letter.title||'you need me')}...`);
      safeText($('#dialogBody'),letter.body||'You deserve all the love in the world. ♡');
      safeText($('#dialogSignature'),`Always, ${$('#yourNameSignature').textContent||'me'} ♡`);
      $('#letterDialog').className=`letter-dialog letter-${tone}`;
      $('.letter-paper .dialog-icon').textContent=letter.emoji||'💌';
      $('#letterDialog').showModal();$('.letter-paper').scrollTop=0;sound('paper');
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
    const img=document.createElement('img');img.src=item.imageUrl;img.alt=displayTitle(item);img.loading='lazy';
    const caption=document.createElement('figcaption');caption.textContent=displayTitle(item);
    const button=document.createElement('button');button.type='button';button.className='featured-open';
    button.setAttribute('aria-label',`View ${displayTitle(item)}`);
    button.addEventListener('click',()=>showPhoto(item.imageUrl,displayTitle(item),item.id));
    figure.append(img,caption,button);grid.append(figure);
  });
}
function showPhoto(url,title='Our little moment ♡',id=null) {
  safeText($('#photoDialogTitle'),title);
  $('#photoDialogImage').src=url;$('#photoDialogImage').alt=title;
  $('#photoDialog').showModal();sound('tap');
  window.dispatchEvent(new CustomEvent('lovebooth:photo',{detail:id}));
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
    const custom=event.detail.length>0;
    quizQuestions=custom?event.detail:(conf.quizQuestions||[]);
    resetQuiz(custom?'Ready for our customized love quiz?':'Ready for a tiny love quiz?');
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
    resetQuiz('Ready for our custom quiz? ♡');
    $('#quizEditDialog').close();sound('win');
    toast('Quiz saved for your private space! ♡');
  } catch(error){safeText($('#quizEditStatus'),`Could not sync quiz: ${error.message}`);}
  finally{button.disabled=false;}
});
updateStreak();

/* PRIVATE SPACE PERSONALIZATION */
const spaceDialog=$('#spaceSettingsDialog');
let lastBoothPrefs='';
/* The date in Customize, or anniversaryDate in config.js, turns the tag under the Polaroids into a counter. */
function renderDaysTogether(date){
  const start=/^\d{4}-\d{2}-\d{2}$/.test(date||'')?Date.parse(`${date}T00:00:00Z`):NaN;
  const days=Math.floor((Date.parse(`${manilaDay(new Date())}T00:00:00Z`)-start)/86400000);
  const show=Number.isFinite(days)&&days>=0;
  safeText($('#daysTogether'),show?`${days.toLocaleString('en-US')} DAY${days===1?'':'S'}`:'GOOD TIMES');
  safeText($('#daysTogetherLabel'),show?'TOGETHER, AND COUNTING':'ARE MADE TOGETHER');
}
const defaultLetters=Array.isArray(conf.letters)?conf.letters:[];
let lastSpaceId=null;
function applySpaceSettings(settings){
  safeText($('#herNameHero'),settings.her_name||'cutie');
  safeText($('#yourNameSignature'),settings.your_name||'your favorite person');
  letters=Array.isArray(settings.letters)&&settings.letters.length?settings.letters:defaultLetters;
  renderLetters();
  const prefs=settings.booth_preferences||{};
  renderDaysTogether(prefs.anniversary||conf.anniversaryDate);
  // A partner saving a song or letter must not reset the booth while you are using it.
  const {music_links,anniversary,...boothPrefs}=prefs,signature=JSON.stringify(boothPrefs);
  if(signature===lastBoothPrefs)return;
  lastBoothPrefs=signature;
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
    dragonBest=Number(store.get(dragonBestKey())||0);safeText($('#dragonBest'),dragonBest);
    quizQuestions=Array.isArray(conf.quizQuestions)?conf.quizQuestions:[];
    resetQuiz('Ready for a tiny love quiz?');
  }
});
$('#customizeSpace').addEventListener('click',()=>{
  const settings=window.LoveCloud?.settings||{};
  $('#spaceHerName').value=settings.her_name||'cutie';
  $('#spaceYourName').value=settings.your_name||'your favorite person';
  $('#spaceAnniversary').value=settings.booth_preferences?.anniversary||'';
  $('#spaceAnniversary').max=manilaDay(new Date());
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
      letters:edited,booth_preferences:{frame:$('#spaceDefaultFrame').value,layout:$('#spaceDefaultLayout').value,filter:$('#spaceDefaultFilter').value,stickers:$('#spaceDefaultStickers').value,countdown:$('#spaceDefaultCountdown').value,caption:$('#spaceDefaultCaption').value.trim(),anniversary:$('#spaceAnniversary').value}
    });
    spaceDialog.close();toast('Your space has been customized! ♡');sound('win');
  }catch(error){safeText($('#spaceSettingsStatus'),error.message||'Could not save settings.');}
  finally{button.disabled=false;}
});
renderDaysTogether(conf.anniversaryDate);
LoveStickers.paint();
