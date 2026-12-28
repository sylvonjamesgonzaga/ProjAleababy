'use strict';
/* LoveBooth V2 UX additions.
   Uses the existing private LoveCloud media endpoint and under-1MB compressor.
   Cover Polaroids are private "memory" records; no user photos ship with the site. */
(() => {
  const $ = selector => document.querySelector(selector);
  const $$ = selector => Array.from(document.querySelectorAll(selector));
  const cloud = () => window.LoveCloud;
  const toastMessage = message => {
    if (typeof window.toast === 'function') window.toast(message);
    else {
      const el = $('#toast');
      if (el) { el.textContent = message; el.hidden = false; }
    }
  };
  const safeStorage = {
    get(key) { try { return localStorage.getItem(key); } catch { return null; } },
    set(key,value) { try { localStorage.setItem(key,value); } catch {} }
  };
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* Three coordinated palettes, saved on this device only. */
  const palettes = [
    {id:'blush',name:'Strawberry blush'},
    {id:'lavender',name:'Dreamy lavender'},
    {id:'peach',name:'Warm peach'}
  ];
  let palette = safeStorage.get('lovebooth-accent-v2') || 'blush';
  if (!palettes.some(p => p.id === palette)) palette = 'blush';
  function syncAccent() {
    document.documentElement.dataset.accent = palette;
    const name = palettes.find(p => p.id === palette).name;
    ['accentCycle','mobileAccentCycle'].forEach(id => {
      const el = $('#' + id);
      if (el) { el.title = 'Palette: ' + name + ' (click to change)'; el.setAttribute('aria-label','Color palette: ' + name + '. Change colors'); }
    });
  }
  function cycleAccent() {
    palette = palettes[(palettes.findIndex(p => p.id === palette) + 1) % palettes.length].id;
    safeStorage.set('lovebooth-accent-v2',palette);
    syncAccent();
    toastMessage('Palette: ' + palettes.find(p => p.id === palette).name + ' ♡');
  }
  $('#accentCycle')?.addEventListener('click',cycleAccent);
  $('#mobileAccentCycle')?.addEventListener('click',cycleAccent);
  syncAccent();

  /* Non-distracting, reduced-motion-aware celebration after real actions. */
  const burstArt = ['heart','star','sparkle','bow','flower','butterfly'];
  function sparkle(origin) {
    if (reducedMotion) return;
    const host = $('#loveConfetti');
    if (!host) return;
    const box = origin?.getBoundingClientRect();
    const x = box ? box.left + box.width/2 : innerWidth/2;
    const y = box ? box.top + box.height/2 : innerHeight*.45;
    const count = origin ? 8 : 18, reach = origin ? 110 : Math.min(innerWidth,innerHeight)*.55;
    const particles = Array.from({length:count},(_,i) => {
      const angle = i/count*Math.PI*2 + Math.random()*.4, far = reach*(.55+Math.random()*.45);
      const span = document.createElement('span');
      span.className = 'love-particle';
      span.innerHTML = window.LoveStickers.svg(burstArt[i%burstArt.length]);
      span.style.cssText = `left:${x}px;top:${y}px;--w:${origin?30:34+Math.random()*34}px;--dx:${Math.cos(angle)*far}px;--dy:${Math.sin(angle)*far}px;--dr:${Math.random()*300-150}deg`;
      host.append(span);
      return span;
    });
    setTimeout(() => particles.forEach(p => p.remove()),1200);
  }
  window.addEventListener('lovebooth:celebrate', () => sparkle());

  /* The two homepage Polaroids are saved via the same private, quota-enforced
     1 MB memory upload that the scrapbook uses. Uploads are not public URLs. */
  const polaroids = $$('.cover-polaroid');
  const coverTitles = {left:'LoveBooth cover · left',right:'LoveBooth cover · right'};
  const input = $('#coverPhotoInput');
  let selectedSlot = null;
  let uploading = false;
  function showCovers() {
    const signedIn = !!(cloud()?.space && cloud()?.user);
    const records = signedIn ? (cloud()?.records || []) : [];
    for (const button of polaroids) {
      const slot = button.dataset.coverSlot;
      const record = records.find(item => item.kind === 'memory' && item.title === coverTitles[slot] && item.imageUrl);
      const image = button.querySelector('.cover-photo');
      const placeholder = button.querySelector('.cover-placeholder');
      if (!image || !placeholder) continue;
      if (record) {
        image.src = record.imageUrl;
        image.alt = slot === 'left' ? 'First shared cover memory' : 'Second shared cover memory';
        image.hidden = false;
        placeholder.hidden = true;
        button.classList.add('has-cover');
        button.setAttribute('aria-label','Change ' + (slot==='left'?'first':'second') + ' private cover photo');
      } else {
        image.removeAttribute('src');
        image.alt = '';
        image.hidden = true;
        placeholder.hidden = false;
        button.classList.remove('has-cover');
        button.setAttribute('aria-label','Add ' + (slot==='left'?'first':'second') + ' private cover photo');
      }
    }
  }
  polaroids.forEach(button => button.addEventListener('click', () => {
    if (uploading) return;
    if (!cloud()?.space || !cloud()?.user) {
      toastMessage('First create or join your private space, then add your cover photos. ♡');
      window.location.hash = '#scrapbook';
      return;
    }
    selectedSlot = button.dataset.coverSlot;
    input.value = '';
    input.click();
  }));
  input?.addEventListener('change', async () => {
    const slot = selectedSlot;
    const file = input.files?.[0];
    if (!file || !slot || uploading) return;
    if (!file.type.startsWith('image/') || file.size > 15*1024*1024) {
      toastMessage('Choose a supported image smaller than 15 MB.'); return;
    }
    if (!cloud()?.user || !cloud()?.space) {
      toastMessage('Join your private space before saving photos.'); return;
    }
    const target = polaroids.find(button => button.dataset.coverSlot === slot);
    const selectedSpaceId = cloud().space.id;
    uploading = true;
    polaroids.forEach(button => {button.disabled=true;button.setAttribute('aria-busy','true');});
    toastMessage('Compressing and saving your private cover photo…');
    try {
      if (typeof window.optimizePhotoForCloud !== 'function') throw new Error('Photo compression is not available.');
      const compressed = await window.optimizePhotoForCloud(file);
      if (compressed.size > 1024*1024) throw new Error('Photo exceeds the 1 MB upload limit.');
      if (cloud()?.space?.id !== selectedSpaceId) throw new Error('Your active space changed. Please select the photo again.');
      // The existing Edge Function checks membership, file size and storage quota.
      await cloud().save({title:coverTitles[slot],kind:'memory',date:'',image:compressed});
      showCovers();
      sparkle(target);
      toastMessage('Cover photo saved to your private space and scrapbook! ♡');
    } catch (error) {
      toastMessage(error?.message || 'Could not save this photo.');
    } finally {
      uploading = false;
      polaroids.forEach(button => {button.disabled=false;button.removeAttribute('aria-busy');});
      input.value = '';
    }
  });
  window.addEventListener('lovecloud:session',showCovers);
  window.addEventListener('lovecloud:updated',showCovers);
  showCovers();

  /* Gallery-first layout: a purposeful entry point beside the images. */
  $('#jumpAddMemory')?.addEventListener('click', () => {
    const form = $('#memoryForm');
    if (!form) return;
    form.scrollIntoView({behavior:reducedMotion?'auto':'smooth',block:'center'});
    const field = $('#memoryPhoto');
    if (field) field.focus({preventScroll:true});
  });
  let loved = new Set();
  try { loved = new Set(JSON.parse(safeStorage.get('lovebooth-hearts') || '[]')); } catch {}
  function decorateHearts() {
    $$('.memory-card').forEach(card => {
      if (card.querySelector('.memory-heart')) return;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'memory-heart';
      const already = loved.has(card.dataset.id);
      button.textContent = already ? '♥ Loved!' : '♡ Little heart';
      button.setAttribute('aria-label','Send a little heart animation (only on this device)');
      button.setAttribute('aria-pressed',String(already));
      button.title = 'A playful local reaction; not shared with your space';
      button.addEventListener('click',() => {
        const on = button.getAttribute('aria-pressed') !== 'true';
        button.setAttribute('aria-pressed',String(on));
        button.textContent = on ? '♥ Loved!' : '♡ Little heart';
        if (on) { loved.add(card.dataset.id); sparkle(button); } else loved.delete(card.dataset.id);
        safeStorage.set('lovebooth-hearts',JSON.stringify([...loved].slice(-500)));
      });
      card.append(button);
    });
  }
  window.addEventListener('lovecloud:updated',decorateHearts);
  window.addEventListener('lovecloud:session',decorateHearts);
  // Legacy code renders initially before this script executes.
  decorateHearts();

  /* The crowded space settings dialog now has three accessible tabs. */
  const settingsTabs = $$('#spaceSettingsForm [role="tab"]');
  const panels = $$('#spaceSettingsForm [data-settings-panel]');
  function showSettingsTab(name,focus=false) {
    for (const tab of settingsTabs) {
      const active = tab.dataset.panel === name;
      tab.setAttribute('aria-selected',String(active));
      tab.tabIndex = active?0:-1;
      if (active && focus) tab.focus();
    }
    for (const panel of panels) panel.hidden = panel.dataset.settingsPanel !== name;
  }
  settingsTabs.forEach((tab,index) => {
    tab.addEventListener('click',() => showSettingsTab(tab.dataset.panel));
    tab.addEventListener('keydown',event => {
      if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
      event.preventDefault();
      let next = index;
      if (event.key==='ArrowRight') next=(index+1)%settingsTabs.length;
      if (event.key==='ArrowLeft') next=(index+settingsTabs.length-1)%settingsTabs.length;
      if (event.key==='Home') next=0;
      if (event.key==='End') next=settingsTabs.length-1;
      showSettingsTab(settingsTabs[next].dataset.panel,true);
    });
  });
  $('#customizeSpace')?.addEventListener('click',()=>showSettingsTab('personal'));
  showSettingsTab('personal');

  /* Feature-anchored tour: actual on-page controls get a live spotlight.
     Uses the existing hash router; users can click the highlighted target. */
  const steps = [
    {icon:'♡', title:'Welcome to LoveBooth!', body:'This is your private little world for photos, memories, play, letters and music. We’ll show you where everything lives.', page:'#home', target:'.hero-copy'},
    {icon:'📸', title:'Your very own Polaroids', body:'Tap either Polaroid to choose your picture. When you’re inside a private space, the photo is compressed and saved privately for your partner to see.', page:'#home', target:'.cover-polaroid[data-cover-slot="right"]'},
    {icon:'💬', title:'One question a day', body:'Answer today’s question here. You can only read each other’s answers after you have both written one.', page:'#home', target:'#dailyPanel h2', fallback:'#dailyPanel'},
    {icon:'🔒', title:'First, make your private space', body:'Create a space with a strong shared password, or join using the eight-character ID and password from your partner. Only members can see the shared memories.', page:'#scrapbook', target:'#spaceGate', fallback:'#cloudPanel'},
    {icon:'📷', title:'Switch on the photo booth', body:'Tap Turn camera on, allow browser access, then take four pictures (or upload them). When your strip prints, cover it in stickers before you save it.', page:'#studio', target:'#toggleCamera'},
    {icon:'🦋', title:'Far apart? Still one strip', body:'Both of you tap Meet in the booth on your own phone. You see each other, count down together and get the same strip.', page:'#studio', target:'#farPanel'},
    {icon:'🐉', title:'Two little games!', body:'Play Flappy Dragon or test how well you know each other. Members can create their own quiz questions.', page:'#arcade', target:'.dragon-card .game-card-header', fallback:'#arcade-heading'},
    {icon:'📖', title:'Your shared scrapbook', body:'Uploaded memories and saved photo strips appear in this private gallery. Your daily photobooth streak is tracked here too.', page:'#scrapbook', target:'#memoryGrid'},
    {icon:'✦', title:'Add your first memory', body:'Use + Add a memory, choose a photo and a title, and save it. Images are compressed before upload to help conserve shared storage.', page:'#scrapbook', target:'#jumpAddMemory'},
    {icon:'🎨', title:'Make everything yours', body:'Members can use Customize to edit names, photobooth defaults and private love letters. The settings are organized into three easy tabs.', page:'#scrapbook', target:'#customizeSpace', fallback:'#cloudPanel'},
    {icon:'💌', title:'Letters for every kind of day', body:'Open a little letter when you need a boost, a hug, or a reminder that someone cares about you. Below them, seal a time capsule that stays locked until the date you pick.', page:'#letters', target:'.letters-intro', fallback:'#letters-heading'},
    {icon:'♫', title:'Our little soundtrack', body:'Add Spotify favorites to the shared music list, or play a local song on your device. The music controls stay available while exploring.', page:'#music', target:'#musicAddForm', fallback:'#music-heading'},
    {icon:'☀', title:'The look is yours!', body:'Use this toggle for light or dark mode. Choose Strawberry Blush, Lavender or Peach with the ✿ palette control. You can replay this tour anytime from the ? button.', page:'#home', target:'#themeToggle'}
  ];
  const tour = $('#tourDialog');
  const focusRing = document.createElement('div');
  focusRing.id = 'tourFocusRing';
  focusRing.className = 'tour-focus-ring';
  focusRing.hidden = true;
  focusRing.setAttribute('aria-hidden','true');
  document.body.append(focusRing);
  const FIRST_VISIT_TOUR_DELAY_MS = 10_000;
  const TOUR_SEEN_KEY = 'lovebooth-tour-seen-v3';
  let currentStep = 0, tourActive = false, positionRaf=0, introTimer=null;

  function getVisibleTarget(step) {
    const visible = selector => {
      const el = selector && $(selector);
      return el && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden' ? el : null;
    };
    return visible(step.target) || visible(step.fallback) || visible(step.page.replace('#','[data-page="')+'"]');
  }
  function positionTour() {
    if(!tourActive)return;
    const target=getVisibleTarget(steps[currentStep]);
    const w=window.innerWidth,h=window.innerHeight;
    if(!target){
      focusRing.hidden=true;
      tour.style.left='max(12px,calc((100vw - 420px) / 2))';
      tour.style.top='auto';
      tour.style.bottom='16px';
      return;
    }
    const rect=target.getBoundingClientRect(), margin=7;
    const left=Math.max(7,Math.min(w-14,rect.left-margin));
    const top=Math.max(7,Math.min(h-14,rect.top-margin));
    const right=Math.max(left+7,Math.min(w-7,rect.right+margin));
    const bottom=Math.max(top+7,Math.min(h-7,rect.bottom+margin));
    Object.assign(focusRing.style,{left:left+'px',top:top+'px',width:(right-left)+'px',height:(bottom-top)+'px'});
    focusRing.hidden=false;
    const cardW=Math.min(420,w-24),cardH=tour.offsetHeight||300;
    const preferBelow=bottom + cardH + 23 <= h;
    const preferAbove=top - cardH - 23 >= 0;
    const y=preferBelow ? bottom + 15 : preferAbove ? top - cardH - 15 : h-cardH-12;
    let x = Math.max(12,Math.min(w-cardW-12,left + ((right-left)-cardW)/2));
    if(w>920) {
      if(right+cardW+22<w) {x=right+14;Object.assign(tour.style,{top:Math.max(12,Math.min(h-cardH-12,top))+'px'});}
      else if(left-cardW-22>0){x=left-cardW-14;Object.assign(tour.style,{top:Math.max(12,Math.min(h-cardH-12,top))+'px'});}
      else tour.style.top=Math.max(12,y)+'px';
    } else tour.style.top=Math.max(12,y)+'px';
    tour.style.left=x+'px';
    tour.style.bottom='auto';
  }
  function queueTourPosition(){
    if(!tourActive)return;
    cancelAnimationFrame(positionRaf);
    positionRaf=requestAnimationFrame(positionTour);
  }
  function moveToStep() {
    if(!tourActive)return;
    const step=steps[currentStep];
    $('#tourIcon').textContent=step.icon;
    $('#tourTitle').textContent=step.title;
    $('#tourDescription').textContent=step.body;
    $('#tourProgress').textContent='Step '+(currentStep+1)+' of '+steps.length;
    $('#tourPrev').disabled=currentStep===0;
    $('#tourNext').textContent=currentStep===steps.length-1?'Finish tour ♡':'Next →';
    $('#tourTry').textContent=currentStep===0?'Explore LoveBooth ↗':'Try this feature ↗';
    const dots=$('#tourDots');
    dots.replaceChildren();
    steps.forEach((unused,i)=>{const dot=document.createElement('span');if(i===currentStep)dot.setAttribute('aria-current','step');dots.append(dot);});
    focusRing.hidden=true;
    if(location.hash!==step.page) location.hash=step.page;
    // Wait for the existing hash router to reveal the requested feature page.
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      if(!tourActive)return;
      const el=getVisibleTarget(step);
      if(el)el.scrollIntoView({behavior:'instant',block:'center',inline:'nearest'});
      queueTourPosition();
      setTimeout(queueTourPosition,100);
    }));
  }
  function endTour(){
    if(!tourActive)return;
    tourActive=false;
    safeStorage.set(TOUR_SEEN_KEY,'yes');
    focusRing.hidden=true;
    tour.hidden=true;
    document.body.classList.remove('tour-is-open');
    cancelAnimationFrame(positionRaf);
  }
  function startTour(index=0){
    if(tourActive || !tour)return;
    // Starting the tour manually cancels its scheduled automatic introduction.
    if(introTimer!==null){clearTimeout(introTimer);introTimer=null;}
    currentStep=index;
    tourActive=true;
    tour.hidden=false;
    document.body.classList.add('tour-is-open');
    const mobileNav=$('#mobileNav');
    if(mobileNav)mobileNav.hidden=true;
    $('#menuToggle')?.setAttribute('aria-expanded','false');
    moveToStep();
    $('#tourNext')?.focus({preventScroll:true});
  }
  $('#tourPrev')?.addEventListener('click',()=>{if(currentStep>0){currentStep--;moveToStep();}});
  $('#tourNext')?.addEventListener('click',()=>{if(currentStep>=steps.length-1){endTour();return;}currentStep++;moveToStep();});
  $('#tourTry')?.addEventListener('click',()=>{
    const step=steps[currentStep];
    endTour();
    if(location.hash!==step.page)location.hash=step.page;
    requestAnimationFrame(()=>{const el=$(step.target)||$(step.fallback);el?.focus?.({preventScroll:true});});
  });
  ['tourClose','tourSkip'].forEach(id=>$('#'+id)?.addEventListener('click',endTour));
  ['tourOpen','mobileTourOpen','tourStartHome'].forEach(id=>$('#'+id)?.addEventListener('click',()=>startTour()));
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&tourActive){event.preventDefault();endTour();}});
  window.addEventListener('resize',queueTourPosition,{passive:true});
  window.addEventListener('scroll',queueTourPosition,{passive:true});
  window.addEventListener('hashchange',()=>{if(tourActive){setTimeout(queueTourPosition,50);}});
  // New visitors get time to explore before their optional guided introduction.
  // Never show it again after Skip/Close/Finish, and don't interrupt open dialogs.
  /* Never cover someone who is typing, posing or mid-game. */
  const isBusy = () => document.hidden || document.querySelector('dialog[open]') ||
    /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName) ||
    cameraStream || shotData.length > 0 || dragonState === 'playing' || quizIndex >= 0;
  function scheduleFirstVisitTour() {
    if(safeStorage.get(TOUR_SEEN_KEY) || tourActive || introTimer!==null)return;
    introTimer=setTimeout(()=>{
      introTimer=null;
      if(safeStorage.get(TOUR_SEEN_KEY) || tourActive)return;
      if(isBusy()){scheduleFirstVisitTour();return;}
      startTour();
    },FIRST_VISIT_TOUR_DELAY_MS);
  }
  scheduleFirstVisitTour();
  window.addEventListener('pagehide',()=>{
    if(introTimer!==null){clearTimeout(introTimer);introTimer=null;}
  });

  /* Homepage stickers: drag them anywhere. Positions stay on this device. */
  const board = $('#heroStickers');
  const POSITIONS_KEY = 'lovebooth-hero-stickers';
  // Phones stack the hero, so they get their own starting spots.
  const homeStickers = [
    {id:'bow',w:118,r:-10,wide:[.985,.62],tall:[.92,.77]},
    {id:'sparkle',w:74,r:8,wide:[.535,.2],tall:[.07,.62]},
    {id:'butterfly',w:104,r:12,wide:[.545,.5],tall:[.09,.82]},
    {id:'cherry',w:92,r:-6,wide:[.74,.93],tall:[.93,.88]},
    {id:'smile',w:80,r:-12,wide:[.44,.11],tall:[.9,.035]},
    {id:'heart',w:66,r:14,wide:[.45,.86],tall:[.07,.06]}
  ];
  const tall = window.matchMedia('(max-width: 820px)');
  let moved = {};
  try { moved = JSON.parse(safeStorage.get(POSITIONS_KEY) || '{}') || {}; } catch {}
  function drawHomeStickers() {
    const layout = tall.matches ? 'tall' : 'wide';
    board.replaceChildren();
    homeStickers.forEach((sticker,index) => {
      const key = layout + ':' + sticker.id;
      const saved = moved[key];
      const valid = Array.isArray(saved) && saved.length===2 && saved.every(n => n>=0 && n<=1);
      const [x,y] = valid ? saved : sticker[layout];
      const pos = {x,y};
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'sticker';
      el.innerHTML = window.LoveStickers.svg(sticker.id);
      el.setAttribute('aria-label',window.LoveStickers.names[sticker.id] + ' sticker. Drag it, or use the arrow keys to move it.');
      el.style.setProperty('--full',sticker.w + 'px');
      if (layout === 'wide') el.style.setProperty('--w',sticker.w + 'px');
      el.style.setProperty('--r',sticker.r + 'deg');
      el.style.setProperty('--n',index);
      const place = () => { el.style.left = pos.x*100 + '%'; el.style.top = pos.y*100 + '%'; };
      place();
      window.LoveStickers.draggable(el,{ box:board, get:() => pos,
        set:next => { Object.assign(pos,next); place(); },
        onDrop:() => { moved[key] = [pos.x,pos.y]; safeStorage.set(POSITIONS_KEY,JSON.stringify(moved)); $('#resetStickers').hidden = false; }
      });
      board.append(el);
    });
    $('#resetStickers').hidden = !Object.keys(moved).some(key => key.startsWith(layout + ':'));
  }
  if (board) {
    drawHomeStickers();
    tall.addEventListener('change',drawHomeStickers);
    $('#resetStickers').addEventListener('click',() => { moved = {}; safeStorage.set(POSITIONS_KEY,'{}'); drawHomeStickers(); });
    let arrived = true;
    try { arrived = sessionStorage.getItem('lovebooth-arrived') === 'yes'; sessionStorage.setItem('lovebooth-arrived','yes'); } catch {}
    if (!arrived && !reducedMotion && !document.querySelector('.home-page').hidden) {
      document.body.classList.add('is-arriving');
      setTimeout(() => document.body.classList.remove('is-arriving'),1800);
    }
  }
})();
