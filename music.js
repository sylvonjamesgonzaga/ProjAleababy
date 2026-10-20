'use strict';
/* LoveBooth shared soundtrack: only Spotify embed links, never copyrighted audio uploads.
   One Spotify iframe stays outside the routed pages so tab navigation doesn't recreate it. */
(() => {
  const get = id => document.getElementById(id);
  const form = get('musicAddForm');
  if (!form) return;
  const library = get('musicLibrary');
  const status = get('musicFormStatus');
  const libraryStatus = get('musicLibraryStatus');
  const dock = get('musicDock');
  const frame = get('spotifyEmbed');
  const title = get('musicDockTitle');
  const spotifyLink = get('musicSpotifyOpen');
  const toggle = get('musicDockToggle');
  let links = [];
  let currentSpaceId = window.LoveCloud?.space?.id || null;
  let currentKey = null;
  const MAX_LINKS = 8;

  function parseSpotifyUrl(raw) {
    let url;
    try { url = new URL(String(raw || '').trim()); }
    catch { throw new Error('Paste a valid Spotify URL.'); }
    if (url.protocol !== 'https:' || url.hostname !== 'open.spotify.com' || url.port)
      throw new Error('Use an https://open.spotify.com song, album, or playlist link.');
    let parts = url.pathname.split('/').filter(Boolean);
    if (/^intl-[a-z]{2}(?:-[a-z]{2})?$/i.test(parts[0] || '')) parts = parts.slice(1);
    if (parts.length !== 2 || !['track', 'album', 'playlist'].includes(parts[0]) ||
        !/^[A-Za-z0-9]{22}$/.test(parts[1])) {
      throw new Error('Choose a Spotify track, album, or playlist link.');
    }
    return { type:parts[0], id:parts[1] };
  }

  function displayName(item) {
    return item.label || (item.type === 'track' ? 'Our favorite song' :
      item.type === 'album' ? 'An album for us' : 'Our Spotify playlist');
  }
  function itemKey(item) { return item.type + ':' + item.id; }
  function setStatus(message) { status.textContent = message; }
  function stopMusic() {
    frame.removeAttribute('src');
    dock.hidden = true;
    dock.classList.remove('is-minimized');
    toggle.textContent = '−';
    toggle.setAttribute('aria-label', 'Minimize music player');
    currentKey = null;
  }
  function chooseMusic(item) {
    // Construct embed URLs exclusively from validated Spotify types and 22-character IDs.
    const validated = parseSpotifyUrl('https://open.spotify.com/' + item.type + '/' + item.id);
    const url = 'https://open.spotify.com/' + validated.type + '/' + validated.id;
    const key = itemKey(validated);
    if (currentKey !== key) frame.src = 'https://open.spotify.com/embed/' +
      validated.type + '/' + validated.id + '?utm_source=lovebooth';
    currentKey = key;
    title.textContent = displayName(item);
    spotifyLink.href = url;
    dock.hidden = false;
    dock.classList.remove('is-minimized');
    toggle.textContent = '−';
    toggle.setAttribute('aria-label', 'Minimize music player');
    libraryStatus.textContent = 'Tap Play inside the Spotify player. It stays available when you switch LoveBooth pages.';
  }
  async function saveLinks(next) {
    const cloud = window.LoveCloud;
    if (!cloud?.space || !cloud?.saveMusicLinks)
      throw new Error('Join your private LoveBooth space before saving music.');
    await cloud.saveMusicLinks(next);
  }
  function renderLibrary() {
    library.replaceChildren();
    const cloud = window.LoveCloud;
    if (!cloud?.space) {
      const p = document.createElement('p');
      p.className = 'control-hint';
      p.textContent = 'Create or join a private LoveBooth space to build your shared playlist ♡';
      library.append(p);
      libraryStatus.textContent = 'Spotify songs are saved privately to each space.';
      return;
    }
    if (!links.length) {
      const p = document.createElement('p');
      p.className = 'control-hint';
      p.textContent = 'No songs here yet. Add the first track that reminds you of each other ♡';
      library.append(p);
      libraryStatus.textContent = '0 of ' + MAX_LINKS + ' favorites saved';
      return;
    }
    libraryStatus.textContent = links.length + ' of ' + MAX_LINKS + ' favorites saved to this space';
    links.forEach((item,index)=>{
      const row = document.createElement('div');
      row.className = 'music-track';
      const icon = document.createElement('span');
      icon.className = 'music-track-icon';
      icon.setAttribute('aria-hidden','true');
      icon.textContent = item.type === 'track' ? '♫' : item.type === 'album' ? '♪' : '♡';
      const information = document.createElement('div');
      information.className = 'music-track-info';
      const heading = document.createElement('strong');
      heading.textContent = displayName(item);
      const kind = document.createElement('small');
      kind.textContent = 'Spotify ' + item.type;
      information.append(heading,kind);
      const listen = document.createElement('button');
      listen.type = 'button';
      listen.className = 'music-track-play';
      listen.textContent = '▶ Listen';
      listen.setAttribute('aria-label','Open Spotify player for ' + displayName(item));
      listen.addEventListener('click',()=>chooseMusic(item));
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'music-track-remove';
      remove.textContent = '×';
      remove.title = 'Remove from this space';
      remove.setAttribute('aria-label','Remove ' + displayName(item));
      remove.addEventListener('click',async()=>{
        if(!window.confirm('Remove this Spotify link from our little playlist?'))return;
        remove.disabled = true;
        try {
          await saveLinks(links.filter((_,i)=>i!==index));
          if(currentKey === itemKey(item))stopMusic();
          setStatus('Song removed from this space.');
        } catch(error){
          setStatus(error.message || 'Could not remove song.');
          remove.disabled = false;
        }
      });
      row.append(icon,information,listen,remove);
      library.append(row);
    });
  }
  function renderFromSettings(settings) {
    const fromCloud = settings?.booth_preferences?.music_links;
    links = Array.isArray(fromCloud) ? fromCloud.filter(item=>
      item && ['track','album','playlist'].includes(item.type) &&
      /^[A-Za-z0-9]{22}$/.test(item.id)).slice(0,MAX_LINKS) : [];
    renderLibrary();
  }
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      const parsed = parseSpotifyUrl(get('musicSpotifyUrl').value);
      parsed.label = get('musicNickname').value.trim().slice(0,48);
      if(links.some(item=>itemKey(item)===itemKey(parsed)))
        throw new Error('That Spotify link is already in your soundtrack.');
      if(links.length >= MAX_LINKS)
        throw new Error('Your space can save up to 8 links. Remove one first.');
      await saveLinks([...links,parsed]);
      form.reset();
      setStatus('Added to your shared soundtrack! ♡');
      chooseMusic(parsed);
    } catch(error) {
      setStatus(error.message || 'Could not save Spotify link.');
    } finally {
      button.disabled = false;
    }
  });
  get('musicDockClose').addEventListener('click',stopMusic);
  toggle.addEventListener('click',()=>{
    const minimized = dock.classList.toggle('is-minimized');
    toggle.textContent = minimized ? '▢' : '−';
    toggle.setAttribute('aria-label',minimized?'Expand music player':'Minimize music player');
  });
  window.addEventListener('lovecloud:session',()=>{
    const spaceId = window.LoveCloud?.space?.id || null;
    if(spaceId!==currentSpaceId) {
      currentSpaceId=spaceId;
      links=[];
      stopMusic();
      renderLibrary();
      setStatus('');
    }
  });
  window.addEventListener('lovecloud:settings',event=>{
    renderFromSettings(event.detail || {});
  });
  if(window.LoveCloud?.settings)renderFromSettings(window.LoveCloud.settings);
  else renderLibrary();
})();
