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
  function sparkle(origin) {
    if (reducedMotion) return;
    const host = $('#loveConfetti');
    if (!host) return;
    const center = origin?.getBoundingClientRect();
    const x = center ? center.left + center.width/2 : window.innerWidth/2;
    const y = center ? center.top + center.height/2 : window.innerHeight*.5;
    const particles = [];
    for (let i=0; i<7; i++) {
      const span = document.createElement('span');
      span.className = 'love-particle';
      span.textContent = i%3===0 ? '✦' : '♥';
      span.style.left = (x + (i-3)*24) + 'px';
      span.style.top = (y + (i%2?15:-12)) + 'px';
      span.style.animationDelay = (i*0.04) + 's';
      host.append(span);
      particles.push(span);
    }
    setTimeout(() => particles.forEach(p => p.remove()),1400);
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
  function decorateHearts() {
    $$('.memory-card').forEach(card => {
      if (card.querySelector('.memory-heart')) return;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'memory-heart';
      button.textContent = '♡ Little heart';
      button.setAttribute('aria-label','Send a little heart animation (only on this device)');
      button.setAttribute('aria-pressed','false');
      button.title = 'A playful local reaction; not shared with your space';
      button.addEventListener('click',() => {
        const on = button.getAttribute('aria-pressed') !== 'true';
        button.setAttribute('aria-pressed',String(on));
        button.textContent = on ? '♥ Loved!' : '♡ Little heart';
        if (on) sparkle(button);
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

  /* Seven clear steps for a first-time visitor, with skip/replay/feature links. */
  const steps = [
    {icon:'♡',title:'Welcome to your little world!',body:'LoveBooth is a private place for a couple or friend group. Explore the photobooth, games, scrapbook, love letters and music together.',page:'#home'},
    {icon:'🔒',title:'Start with a private space',body:'Open Scrapbook, choose Create a space and set a strong shared password. Give your partner the invite ID and password separately. Already invited? Use Join a space. Your device stays signed in.',page:'#scrapbook'},
    {icon:'📷',title:'Make a photo strip',body:'In Photo booth, allow the camera or upload four pictures. Choose a filter, stickers and a frame. Download your strip or save a compressed copy privately to your shared space.',page:'#studio'},
    {icon:'🐉',title:'Play the love arcade',body:'Play Flappy Dragon or challenge each other with a custom quiz. Edit quiz questions after joining a space, and watch a tiny celebration when you finish.',page:'#arcade'},
    {icon:'📖',title:'Keep your favorite moments',body:'Scrapbook holds your private photo gallery and a shared photobooth streak. Tap + Add a memory to upload a compressed photo. On Home, tap either Polaroid to add your own cover picture.',page:'#scrapbook'},
    {icon:'💌',title:'Open a letter together',body:'Find little love letters for different moods. Members can change the recipient name, message and photobooth defaults under Scrapbook → Customize.',page:'#letters'},
    {icon:'♫',title:'Add your soundtrack',body:'Music lets your space save Spotify links and play local files on your device. Use the moon/sun for dark or light mode and ✿ for blush, lavender or peach. Sound effects play only after interactions.',page:'#music'}
  ];
  const tour = $('#tourDialog');
  let currentStep = 0;
  function renderTour() {
    const step = steps[currentStep];
    $('#tourIcon').textContent = step.icon;
    $('#tourTitle').textContent = step.title;
    $('#tourDescription').textContent = step.body;
    $('#tourProgress').textContent = 'Step ' + (currentStep+1) + ' of ' + steps.length;
    $('#tourPrev').disabled = currentStep===0;
    $('#tourNext').textContent = currentStep===steps.length-1 ? 'Finish tour ♡' : 'Next →';
    $('#tourTry').textContent = currentStep===0?'Start exploring ↗':'Visit ' + step.page.substring(1) + ' ↗';
    const dots = $('#tourDots');
    dots.replaceChildren();
    steps.forEach((unused,index) => {
      const dot = document.createElement('span');
      if (index===currentStep) dot.setAttribute('aria-current','step');
      dots.append(dot);
    });
  }
  function endTour() {
    safeStorage.set('lovebooth-tour-seen-v2','yes');
    if (tour?.open) tour.close();
  }
  function startTour(step=0) {
    if (!tour || tour.open) return;
    currentStep = step;
    renderTour();
    $('#mobileNav').hidden = true;
    $('#menuToggle')?.setAttribute('aria-expanded','false');
    tour.showModal();
    $('#tourNext').focus();
  }
  $('#tourPrev')?.addEventListener('click',()=>{if(currentStep>0){currentStep--;renderTour();}});
  $('#tourNext')?.addEventListener('click',()=>{
    if(currentStep>=steps.length-1) {endTour();return;}
    currentStep++;renderTour();
  });
  $('#tourTry')?.addEventListener('click',()=>{
    const href = steps[currentStep].page;
    endTour();
    window.location.hash = href;
  });
  $('#tourSkip')?.addEventListener('click',endTour);
  $('#tourClose')?.addEventListener('click',endTour);
  tour?.addEventListener('close',()=>safeStorage.set('lovebooth-tour-seen-v2','yes'));
  ['tourOpen','mobileTourOpen','tourStartHome'].forEach(id =>
    $('#' + id)?.addEventListener('click',()=>startTour())
  );
  if (!safeStorage.get('lovebooth-tour-seen-v2')) {
    requestAnimationFrame(() => {
      if (!tour.open && !document.querySelector('dialog[open]')) startTour();
    });
  }
})();