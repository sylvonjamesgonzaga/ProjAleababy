'use strict';
/* LoveBooth mini vinyl player.
   Spotify playback uses Spotify's official iFrame API; Spotify embed volume cannot
   be adjusted by a third-party page, so the slider is enabled for local audio only.
   Local files are never uploaded and object URLs are revoked on close/change. */
(() => {
  const el = id => document.getElementById(id);
  const form=el('musicAddForm');
  if(!form)return;
  const library=el('musicLibrary'), formStatus=el('musicFormStatus');
  const libraryStatus=el('musicLibraryStatus'), dock=el('musicDock');
  const dockTitle=el('musicDockTitle'), dockArtist=el('musicDockArtist');
  const playButton=el('musicMiniPlay'), slider=el('musicVolume');
  const volumeValue=el('musicVolumeValue'), volumeHint=el('musicVolumeHint');
  const volumeLabel=el('musicVolumeLabel');
  // iOS browsers reserve volume for the physical device buttons, even for local <audio>.
  const iOS=/iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1);
  const spotifyLink=el('musicSpotifyOpen'), dockToggle=el('musicDockToggle');
  const audio=el('musicLocalAudio'), filePicker=el('musicLocalFile');
  const help=el('musicPlayerHelp');
  const MAX_LINKS=8;
  let links=[], currentSpaceId=window.LoveCloud?.space?.id||null;
  let activeType=null, currentKey=null, currentItem=null, playing=false;
  let spotifyApi=null, spotifyApiPromise=null, controller=null, spotifyGeneration=0;
  let localUrl=null;

  const setStatus=message => {formStatus.textContent=message;};
  function parseSpotifyUrl(raw){
    let url;
    try{url=new URL(String(raw||'').trim());}
    catch{throw new Error('Paste a valid Spotify link.');}
    if(url.protocol!=='https:'||url.hostname!=='open.spotify.com'||url.port)
      throw new Error('Use an https://open.spotify.com song, album or playlist link.');
    let parts=url.pathname.split('/').filter(Boolean);
    if(/^intl-[a-z]{2}(?:-[a-z]{2})?$/i.test(parts[0]||''))parts=parts.slice(1);
    if(parts.length!==2||!['track','album','playlist'].includes(parts[0])||!/^[A-Za-z0-9]{22}$/.test(parts[1]))
      throw new Error('Choose a Spotify track, album or playlist link.');
    return {type:parts[0],id:parts[1]};
  }
  function itemKey(item){return item.type+':'+item.id;}
  function displayName(item){return item.label||(
    item.type==='track'?'Our favorite song':item.type==='album'?'An album for us':'Our Spotify playlist');}
  function displayArtist(item){return item.artist||(
    item.type==='track'?'From Spotify':item.type==='album'?'Spotify album':'Spotify playlist');}
  function setPlaying(value){
    playing=Boolean(value);
    dock.classList.toggle('is-playing',playing);
    playButton.textContent=playing?'❚❚':'▶';
    playButton.setAttribute('aria-label',playing?'Pause music':'Play music');
    playButton.title=playing?'Pause':'Play';
  }
  function syncMode(){
    const spotify=activeType==='spotify',local=activeType==='local';
    const adjustable=local&&!iOS;
    slider.disabled=!adjustable;
    slider.hidden=!adjustable;
    volumeLabel.textContent=spotify?'Spotify volume':iOS&&local?'iPhone/iPad volume':'Soft volume';
    volumeValue.textContent=adjustable?slider.value+'%':'On device';
    volumeHint.textContent=spotify
      ?'Spotify Embed does not allow websites to change its volume. Use your phone/computer volume or open Spotify.'
      : iOS&&local
        ?'iPhone/iPad controls audio loudness with the physical volume buttons.'
        : 'Adjust this slider to change the local audio volume; the music file stays on this device.';
    spotifyLink.hidden=!spotify;
    help.hidden=!spotify;
    const host=el('spotifyEmbedMount');
    if(host)host.hidden=!spotify;
    audio.hidden=!local;
    playButton.disabled=!local && !(spotify && controller);
  }
  function stopSpotify(){
    spotifyGeneration++;
    if(controller){
      try{controller.pause();controller.destroy();}catch(error){console.warn('Spotify player shutdown',error);}
      controller=null;
    }
    const host=ensureSpotifyMount();
    host.replaceChildren();
  }
  function ensureSpotifyMount(){
    let host=el('spotifyEmbedMount');
    if(!host){
      host=document.createElement('div');
      host.id='spotifyEmbedMount';
      host.className='spotify-embed-mount';
      el('musicDockBody').insertBefore(host,audio);
    }
    return host;
  }
  function stopLocal(){
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    if(localUrl){URL.revokeObjectURL(localUrl);localUrl=null;}
    filePicker.value='';
  }
  function stopMusic(){
    stopSpotify();
    stopLocal();
    activeType=null;
    currentKey=null;
    currentItem=null;
    setPlaying(false);
    dock.hidden=true;
    dock.classList.remove('is-minimized');
    dockToggle.textContent='−';
    dockToggle.setAttribute('aria-label','Minimize music player');
  }
  function revealDock(){
    dock.hidden=false;
    dock.classList.remove('is-minimized');
    dockToggle.textContent='−';
    dockToggle.setAttribute('aria-label','Minimize music player');
  }
  function spotifyApiReady(){
    if(spotifyApi)return Promise.resolve(spotifyApi);
    if(spotifyApiPromise)return spotifyApiPromise;
    spotifyApiPromise=new Promise((resolve,reject)=>{
      const prior=window.onSpotifyIframeApiReady;
      window.onSpotifyIframeApiReady=api=>{
        spotifyApi=api;
        try{if(typeof prior==='function')prior(api);}catch{}
        resolve(api);
      };
      const script=document.createElement('script');
      script.src='https://open.spotify.com/embed/iframe-api/v1';
      script.async=true;
      script.onerror=()=>reject(new Error('Spotify embed API could not load.'));
      document.head.appendChild(script);
    });
    return spotifyApiPromise;
  }
  function makeFallbackIframe(item){
    const host=ensureSpotifyMount();
    host.replaceChildren();
    const iframe=document.createElement('iframe');
    iframe.title='Spotify music player';
    iframe.allow='autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture';
    iframe.referrerPolicy='strict-origin-when-cross-origin';
    iframe.src='https://open.spotify.com/embed/'+item.type+'/'+item.id;
    host.append(iframe);
    help.textContent='Use Play/Pause inside Spotify. Your browser did not enable mini-button controls.';
    controller=null;
    syncMode();
  }
  async function chooseMusic(item){
    const parsed=parseSpotifyUrl('https://open.spotify.com/'+item.type+'/'+item.id);
    const itemUrl='https://open.spotify.com/'+parsed.type+'/'+parsed.id;
    if(activeType==='spotify'&&currentKey===itemKey(parsed)){
      revealDock();
      return;
    }
    if(activeType==='local')stopLocal();
    currentItem=item;
    currentKey=itemKey(parsed);
    activeType='spotify';
    dockTitle.textContent=displayName(item);
    dockArtist.textContent=displayArtist(item);
    spotifyLink.href=itemUrl;
    help.textContent='Tap Play in Spotify if your browser blocks the mini button.';
    setPlaying(false);revealDock();syncMode();
    libraryStatus.textContent='Your mini player stays while you explore LoveBooth ♡';
    if(controller){
      try{controller.loadEntity(itemUrl);playButton.disabled=false;return;}
      catch(error){stopSpotify();}
    }
    const generation=++spotifyGeneration;
    try{
      const api=await spotifyApiReady();
      if(generation!==spotifyGeneration||activeType!=='spotify')return;
      const host=ensureSpotifyMount();
      host.replaceChildren();
      api.createController(host,{uri:'spotify:'+parsed.type+':'+parsed.id,width:'100%',height:154},embed=>{
        if(generation!==spotifyGeneration||activeType!=='spotify'){
          try{embed.destroy();}catch{}
          return;
        }
        controller=embed;syncMode();
        embed.addListener('ready',()=>{if(generation===spotifyGeneration)playButton.disabled=false;});
        embed.addListener('playback_started',()=>{if(generation===spotifyGeneration)setPlaying(true);});
        embed.addListener('playback_update',event=>{
          if(generation===spotifyGeneration&&typeof event?.data?.isPaused==='boolean')
            setPlaying(!event.data.isPaused);
        });
      });
    }catch(error){
      if(generation!==spotifyGeneration)return;
      console.warn('Spotify mini player fallback',error);
      makeFallbackIframe(parsed);
    }
  }
  async function playPause(){
    if(activeType==='local'){
      if(audio.paused){
        try{await audio.play();}
        catch(error){setStatus('Tap Play again or check this audio format on your device.');}
      }else audio.pause();
    }else if(activeType==='spotify'&&controller){
      try{if(playing)controller.pause();else controller.resume();}
      catch(error){help.textContent='Use Play/Pause inside the Spotify player.';}
    }
  }
  async function chooseLocalFile(file){
    if(!file)return;
    if(file.size===0||file.size>100*1024*1024){
      setStatus('Please choose a playable audio file smaller than 100 MB.');
      return;
    }
    if(!file.type.startsWith('audio/')&&!/\.(mp3|m4a|ogg|wav|webm)$/i.test(file.name)){
      setStatus('Choose an audio file like MP3, M4A, OGG or WAV.');
      return;
    }
    stopSpotify();stopLocal();
    localUrl=URL.createObjectURL(file);
    activeType='local';currentKey=null;currentItem=null;
    dockTitle.textContent=file.name.replace(/\.[^.]+$/,'').slice(0,70)||'Our local song';
    dockArtist.textContent='Music from this device';
    audio.src=localUrl;
    if(!iOS) audio.volume=Number(slider.value)/100;
    revealDock();syncMode();setPlaying(false);
    help.textContent='';
    libraryStatus.textContent='Local audio stays on this device. Nothing was uploaded.';
    try{await audio.play();}
    catch(error){setStatus('Song selected. Press ▶ to play when your browser allows it.');}
  }
  audio.addEventListener('play',()=>{if(activeType==='local')setPlaying(true);});
  audio.addEventListener('pause',()=>{if(activeType==='local')setPlaying(false);});
  audio.addEventListener('ended',()=>{if(activeType==='local')setPlaying(false);});
  audio.addEventListener('error',()=>{if(activeType==='local')setStatus('This audio format is not playable in your browser.');});
  slider.addEventListener('input',()=>{
    if(activeType==='local'&&!iOS){
      audio.volume=Number(slider.value)/100;
      volumeValue.textContent=slider.value+'%';
    }
  });
  playButton.addEventListener('click',playPause);
  filePicker.addEventListener('change',()=>chooseLocalFile(filePicker.files?.[0]));
  el('musicDockClose').addEventListener('click',stopMusic);
  dockToggle.addEventListener('click',()=>{
    const minimized=dock.classList.toggle('is-minimized');
    dockToggle.textContent=minimized?'▢':'−';
    dockToggle.setAttribute('aria-label',minimized?'Expand music player':'Minimize music player');
  });

  async function saveLinks(next){
    const cloud=window.LoveCloud;
    if(!cloud?.space||!cloud?.saveMusicLinks)
      throw new Error('Join a private space before saving shared music.');
    await cloud.saveMusicLinks(next);
  }
  function renderLibrary(){
    library.replaceChildren();
    const cloud=window.LoveCloud;
    if(!cloud?.space){
      const p=document.createElement('p');p.className='control-hint';
      p.textContent='Create or join a private space to save your Spotify soundtrack ♡';
      library.append(p);
      libraryStatus.textContent='Spotify links are private to each space.';
      return;
    }
    if(!links.length){
      const p=document.createElement('p');p.className='control-hint';
      p.textContent='No songs yet. Add the first track that reminds you of each other ♡';
      library.append(p);
      libraryStatus.textContent='0 of '+MAX_LINKS+' favorites saved';
      return;
    }
    libraryStatus.textContent=links.length+' of '+MAX_LINKS+' favorites saved to this space';
    links.forEach((item,index)=>{
      const row=document.createElement('div');row.className='music-track';
      const icon=document.createElement('span');icon.className='music-track-icon';
      icon.setAttribute('aria-hidden','true');
      icon.textContent=item.type==='track'?'♫':item.type==='album'?'♪':'♡';
      const info=document.createElement('div');info.className='music-track-info';
      const heading=document.createElement('strong');heading.textContent=displayName(item);
      const artist=document.createElement('small');
      artist.textContent=displayArtist(item)+' · Spotify '+item.type;
      info.append(heading,artist);
      const listen=document.createElement('button');listen.type='button';
      listen.className='music-track-play';listen.textContent='▶ Listen';
      listen.setAttribute('aria-label','Open '+displayName(item)+' in the music player');
      listen.addEventListener('click',()=>chooseMusic(item));
      const remove=document.createElement('button');remove.type='button';
      remove.className='music-track-remove';remove.textContent='×';
      remove.title='Remove from our soundtrack';
      remove.setAttribute('aria-label','Remove '+displayName(item));
      remove.addEventListener('click',async()=>{
        if(!window.confirm('Remove this Spotify link from our playlist?'))return;
        remove.disabled=true;
        try{
          await saveLinks(links.filter((_,i)=>i!==index));
          if(activeType==='spotify'&&currentKey===itemKey(item))stopMusic();
          setStatus('Song removed from this space.');
        }catch(error){
          setStatus(error.message||'Could not remove song.');remove.disabled=false;
        }
      });
      row.append(icon,info,listen,remove);library.append(row);
    });
  }
  function renderFromSettings(settings){
    const fromCloud=settings?.booth_preferences?.music_links;
    links=Array.isArray(fromCloud)?fromCloud.filter(item=>
      item&&['track','album','playlist'].includes(item.type)&&/^[A-Za-z0-9]{22}$/.test(item.id))
      .slice(0,MAX_LINKS):[];
    renderLibrary();
  }
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    const button=form.querySelector('button[type="submit"]');button.disabled=true;
    try{
      const parsed=parseSpotifyUrl(el('musicSpotifyUrl').value);
      parsed.label=el('musicNickname').value.trim().slice(0,48);
      parsed.artist=el('musicArtist').value.trim().slice(0,48);
      if(links.some(item=>itemKey(item)===itemKey(parsed)))
        throw new Error('This Spotify link is already in your soundtrack.');
      if(links.length>=MAX_LINKS)
        throw new Error('Your private space can save up to 8 links. Remove one first.');
      await saveLinks([...links,parsed]);
      form.reset();
      setStatus('Added to your shared soundtrack! ♡');
      chooseMusic(parsed);
    }catch(error){setStatus(error.message||'Could not save song.');}
    finally{button.disabled=false;}
  });

  window.addEventListener('lovecloud:session',()=>{
    const nextId=window.LoveCloud?.space?.id||null;
    if(nextId!==currentSpaceId){
      currentSpaceId=nextId;
      links=[];stopMusic();renderLibrary();setStatus('');
    }
  });
  window.addEventListener('lovecloud:settings',event=>renderFromSettings(event.detail||{}));
  if(window.LoveCloud?.settings)renderFromSettings(window.LoveCloud.settings);
  else renderLibrary();
  syncMode();
})();