'use strict';
/* Private multi-space LoveBooth cloud. The browser NEVER receives a group password hash
   or service-role key. Password checks + membership creation happen in an Edge Function. */
(() => {
  const cfg = window.LOVEBOOTH_SUPABASE || {};
  const configured = /^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(cfg.url || '') &&
    /^sb_publishable_/.test(cfg.publishableKey || '') && !cfg.publishableKey.includes('YOUR_');
  const client = configured && window.supabase?.createClient
    ? window.supabase.createClient(cfg.url, cfg.publishableKey, {
        auth: { autoRefreshToken:true, persistSession:true, detectSessionInUrl:false }
      }) : null;
  const bucket='lovebooth-spaces';
  const q = s => document.querySelector(s);
  let authUser=null, channel=null;
  // What was last announced, so background syncs stay silent when nothing changed.
  let lastRecords=null, lastSettings=null, lastQuiz=null;
  let selectSerial=0, spacesSerial=0, actionBusy=false;
  const store={
    get(key){try{return localStorage.getItem(key);}catch{return null;}},
    set(key,value){try{localStorage.setItem(key,value);}catch{/* storage blocked */}},
    remove(key){try{localStorage.removeItem(key);}catch{/* storage blocked */}}
  };
  /* Signed links last an hour. Reusing them keeps photos cached; making new ones every
     minute re-downloaded and redrew the whole gallery. */
  const signed=new Map();
  async function signedUrl(path){
    const known=signed.get(path);
    if(known&&known.until>Date.now())return known.url;
    const {data,error}=await client.storage.from(bucket).createSignedUrl(path,3600);
    if(error)return null;
    signed.set(path,{url:data.signedUrl,until:Date.now()+50*60*1000});
    return data.signedUrl;
  }
  function forget(){lastRecords=lastSettings=lastQuiz=null;api.records=[];api.settings=null;api.usage=null;}
  async function closeChannel(){const old=channel;channel=null;if(old)await client.removeChannel(old);}
  const api = {
    configured:!!client, client, user:null, space:null, spaces:[], records:[], settings:null, usage:null,
    emit(name,detail=null){window.dispatchEvent(new CustomEvent(name,{detail}));},
    async save({title,date,kind,image,motion=null}) {
      if(!api.user || !api.space)throw new Error('Create or join a space to save and share memories.');
      if(!image || !['image/jpeg','image/png','image/webp'].includes(image.type))
        throw new Error('Use JPG, PNG or WebP images.');
      if(image.size>1024*1024)throw new Error('Compressed photo must be under 1 MB.');
      if(motion && (!['video/webm','video/mp4'].includes(motion.type)||motion.size>4*1024*1024))
        throw new Error('Live Moment must be WebM/MP4 under 4 MB.');
      const form=new FormData();
      form.append('space_id',api.space.id);
      form.append('title',title);
      form.append('kind',kind);
      form.append('date',date||'');
      form.append('image',image,'memory.'+(image.type==='image/webp'?'webp':image.type==='image/png'?'png':'jpg'));
      if(motion)form.append('motion',motion,'moment.'+(motion.type==='video/mp4'?'mp4':'webm'));
      const {data,error}=await client.functions.invoke('media',{body:form});
      if(error){
        let message=error.message||'Upload failed';
        if(error.context?.json){try{const response=await error.context.json();message=response.error||message;}catch{}}
        throw new Error(message);
      }
      if(data?.error)throw new Error(data.error);
      if(!data?.ok)throw new Error('Media service returned an unexpected result.');
      await api.refresh();
      await api.readUsage();
    },
    async remove(record){
      if(!api.user||!api.space||record.space_id!==api.space.id||record.owner_id!==api.user.id)
        throw new Error('Only the uploader can remove this photo.');
      const {data,error}=await client.functions.invoke('media',{body:{action:'remove',id:record.id}});
      if(error){
        let message=error.message||'Could not remove photo';
        if(error.context?.json){try{const response=await error.context.json();message=response.error||message;}catch{}}
        throw new Error(message);
      }
      if(data?.error)throw new Error(data.error);
      if(!data?.ok)throw new Error('Media service returned an unexpected result.');
      await api.refresh();
      await api.readUsage();
    },
    async readUsage(){
      if(!api.space){api.usage=null;renderUsage();return;}
      const selected=api.space.id;
      const {data,error}=await client.from('spaces')
        .select('quota_bytes,quota_used_bytes,quota_reserved_bytes').eq('id',selected).single();
      if(error)throw error;
      if(api.space?.id!==selected)return;
      api.usage=data;
      renderUsage();
    },
    async refresh(){
      if(!api.space||!api.user){api.records=[];api.emit('lovecloud:updated');api.emit('lovecloud:streak');return;}
      const active=api.space.id;
      const {data,error}=await client.from('memories').select('id,space_id,owner_id,title,memory_date,kind,photo_path,motion_path,created_at,photo_day').eq('space_id',active).order('created_at',{ascending:false}).limit(500);
      if(error)throw error;
      const records=await Promise.all((data||[]).map(async row=>{
        const [img,mov]=await Promise.all([row.photo_path,row.motion_path].map(path=>path?signedUrl(path):null));
        return {...row,imageUrl:img,motionUrl:mov};
      }));
      if(api.space?.id!==active)return;
      const snapshot=JSON.stringify(records);
      if(snapshot===lastRecords)return;
      lastRecords=snapshot;
      api.records=records;api.emit('lovecloud:updated');api.emit('lovecloud:streak');
    },
    async readSettings(){
      if(!api.space)return;
      const active=api.space.id;
      const {data,error}=await client.from('space_settings').select('her_name,your_name,letters,quiz_questions,booth_preferences').eq('space_id',active).single();
      if(error)throw error;
      if(api.space?.id!==active)return;
      const snapshot=JSON.stringify(data);
      if(snapshot===lastSettings)return;
      lastSettings=snapshot;
      api.settings=data;
      api.emit('lovecloud:settings',data);
      // Only a changed quiz restarts the quiz; saving a song must not reset a game in progress.
      const questions=Array.isArray(data.quiz_questions)?data.quiz_questions:[], quiz=JSON.stringify(questions);
      if(quiz!==lastQuiz){lastQuiz=quiz;api.emit('lovecloud:quiz',questions);}
    },
    async readQuiz(){await api.readSettings();},
    async saveQuiz(questions){
      if(!api.space)throw new Error('Join your space first.');
      if(!Array.isArray(questions)||questions.length>20)throw new Error('Invalid quiz.');
      const {error}=await client.from('space_settings').update({quiz_questions:questions,updated_at:new Date().toISOString()}).eq('space_id',api.space.id);
      if(error)throw error;
      await api.readSettings();return true;
    },
    async saveMusicLinks(links){
      if(!api.space||!api.user)throw new Error('Join a private space to save its soundtrack.');
      if(!Array.isArray(links)||links.length>8)throw new Error('Your soundtrack can save up to 8 Spotify links.');
      const cleaned=links.map(item=>({
        type:String(item?.type||''),id:String(item?.id||''),label:String(item?.label||'').slice(0,48),artist:String(item?.artist||'').slice(0,48)
      }));
      if(cleaned.some(item=>!['track','album','playlist'].includes(item.type)||!/^[A-Za-z0-9]{22}$/.test(item.id)))
        throw new Error('Only Spotify track, album, and playlist links are supported.');
      const selected=api.space.id;
      const prefs={...(api.settings?.booth_preferences||{}),music_links:cleaned};
      const {error}=await client.from('space_settings').update({
        booth_preferences:prefs,updated_at:new Date().toISOString()
      }).eq('space_id',selected);
      if(error)throw error;
      if(api.space?.id===selected)await api.readSettings();
      return true;
    },
    async saveSettings(settings){
      if(!api.space)throw new Error('Join your space first.');
      const payload={
        her_name:String(settings.her_name||'').slice(0,45),your_name:String(settings.your_name||'').slice(0,45),
        letters:Array.isArray(settings.letters)?settings.letters:[],
        booth_preferences:{...(settings.booth_preferences||{}),
          music_links:Array.isArray(api.settings?.booth_preferences?.music_links)
            ?api.settings.booth_preferences.music_links:[]},updated_at:new Date().toISOString()
      };
      const {error}=await client.from('space_settings').update(payload).eq('space_id',api.space.id);
      if(error)throw error;
      await api.readSettings();return true;
    },
    async sync(){await Promise.all([api.refresh(),api.readSettings(),api.readUsage()]);},
    async selectSpace(id){
      const space=api.spaces.find(item=>item.id===id);
      if(!space)throw new Error('Space not available on this device.');
      const serial=++selectSerial;
      api.space=space;api.user=authUser;forget();
      store.set('lovebooth-active-space',id);
      updateUI();api.emit('lovecloud:session');api.emit('lovecloud:updated');
      await closeChannel();
      if(serial!==selectSerial)return; // another space was picked meanwhile
      channel=client.channel(`lovebooth-${id}`)
        .on('postgres_changes',{event:'*',schema:'public',table:'memories',filter:`space_id=eq.${id}`},()=>api.refresh().catch(()=>{}))
        .on('postgres_changes',{event:'UPDATE',schema:'public',table:'space_settings',filter:`space_id=eq.${id}`},()=>api.readSettings().catch(()=>{}))
        .subscribe();
      await api.sync();
    },
  };
  window.LoveCloud=api;
  function status(message){if(q('#cloudStatus'))q('#cloudStatus').textContent=message;}
  function renderUsage(){
    const box=q('#spaceStorage');
    if(!box)return;
    box.hidden=!api.space;
    const used=api.usage?.quota_used_bytes||0, pending=api.usage?.quota_reserved_bytes||0;
    const quota=api.usage?.quota_bytes||104857600;
    const fmt=bytes=>(bytes/1048576).toFixed(1)+' MB';
    q('#spaceStorageText').textContent=api.usage
      ?`${fmt(used)} used of ${fmt(quota)}${pending?' · '+fmt(pending)+' uploading':''}`
      :'Checking space usage...';
    q('#spaceStorageProgress').value=Math.min(100,Math.round((used+pending)*100/quota));
  }
  function updateUI(){
    const has=!!api.space;
    renderUsage();
    q('#spaceGate').hidden=has;
    q('#cloudActions').hidden=!has;
    const name=has?api.space.name:'Your own little world';
    q('#cloudWho').textContent=has?`${name} (${api.space.kind==='couple'?'couple':'group'})`:'';
    q('#spaceCodeLabel').textContent=has?`SPACE ID: ${api.space.code}`:'';
    q('#spaceSwitcher').replaceChildren();
    api.spaces.forEach(s=>{
      const opt=document.createElement('option');opt.value=s.id;opt.textContent=`${s.name} (${s.code})`;
      if(api.space?.id===s.id)opt.selected=true;
      q('#spaceSwitcher').append(opt);
    });
    q('#spaceSwitcher').hidden=api.spaces.length<2;
    const inSpace=!!api.space;
    status(inSpace?'Connected privately ♡ Your space remembers this device, even tomorrow.':
      client?'Create a space or join one with its ID and shared password.':'Connect Supabase to enable shared spaces.');
    q('#spaceHeaderName').textContent=inSpace?api.space.name:'Our Little Space';
  }
  function leaveSpace(){
    selectSerial++;closeChannel().catch(()=>{});
    api.spaces=[];api.space=null;api.user=null;forget();
    updateUI();api.emit('lovecloud:session');api.emit('lovecloud:updated');api.emit('lovecloud:streak');
  }
  async function refreshSpaces(preferred=null){
    const serial=++spacesSerial; // if two calls overlap, only the latest one applies
    if(!authUser){leaveSpace();return;}
    const {data:members,error:me}=await client.from('space_members').select('space_id').eq('user_id',authUser.id);
    if(serial!==spacesSerial)return;
    if(me)throw me;
    const ids=(members||[]).map(m=>m.space_id);
    if(!ids.length){leaveSpace();return;}
    const {data:spaces,error:se}=await client.from('spaces').select('id,code,name,kind,max_members').in('id',ids);
    if(serial!==spacesSerial)return;
    if(se)throw se;
    api.spaces=spaces||[];
    const choice=preferred||store.get('lovebooth-active-space');
    await api.selectSpace(api.spaces.some(s=>s.id===choice)?choice:api.spaces[0].id);
  }
  if(!client){
    // Without this the browser would submit the form itself and put the password in the address bar.
    ['#spaceJoinForm','#spaceCreateForm'].forEach(id=>q(id).addEventListener('submit',event=>{
      event.preventDefault();status('Could not reach the private space service. Check your connection, then reload this page.');
    }));
    ['#showCreateSpace','#showJoinSpace'].forEach((id,i)=>q(id).addEventListener('click',()=>toggleForm(i===0)));
    q('#spaceGate').hidden=false;q('#cloudActions').hidden=true;
    status(configured?'Could not reach the private space service. Check your connection, then reload this page.':'Connect a Supabase project first to create private shared spaces.');return;
  }
  function toggleForm(create){q('#spaceCreateForm').hidden=!create;q('#spaceJoinForm').hidden=create;
    q('#showCreateSpace').classList.toggle('is-active',create);q('#showJoinSpace').classList.toggle('is-active',!create);}
  q('#showCreateSpace').addEventListener('click',()=>toggleForm(true));
  q('#showJoinSpace').addEventListener('click',()=>toggleForm(false));
  async function ensureAuth(){
    const {data:{session}}=await client.auth.getSession();
    if(session?.user){authUser=session.user;return;}
    const {data,error}=await client.auth.signInAnonymously();
    if(error)throw new Error(`Anonymous sign-in failed: ${error.message}. Enable Anonymous Sign-Ins in Supabase Authentication.`);
    authUser=data.user;
  }
  async function runAction(action,details,button){
    button.disabled=true;actionBusy=true;status(action==='create'?'Creating your private space...':'Checking space password...');
    try {
      await ensureAuth();
      const {data,error}=await client.functions.invoke('spaces',{body:{action,...details}});
      if(error){
        let msg=error.message;
        if(error.context?.json){try{const response=await error.context.json();msg=response.error||msg;}catch{}}
        throw new Error(msg);
      }
      if(data?.error)throw new Error(data.error);
      if(!data?.space?.id)throw new Error('Space service returned an invalid response.');
      await refreshSpaces(data.space.id);
      if(action==='create')status(`Space created! Give your partner the ID ${data.space.code} and your shared password.`);
      else status(`Welcome back to ${data.space.name}! ♡`);
      q('#spaceJoinPassword').value='';q('#spaceCreatePassword').value='';
    }catch(error){status(`Could not ${action} space: ${error.message}`);}
    finally{button.disabled=false;actionBusy=false;}
  }
  q('#spaceCreateForm').addEventListener('submit',event=>{
    event.preventDefault();
    const button=q('#spaceCreateForm button[type="submit"]');
    runAction('create',{name:q('#spaceCreateName').value.trim(),kind:q('#spaceCreateKind').value,password:q('#spaceCreatePassword').value},button);
  });
  q('#spaceJoinForm').addEventListener('submit',event=>{
    event.preventDefault();
    const button=q('#spaceJoinForm button[type="submit"]');
    runAction('join',{code:q('#spaceJoinCode').value.trim().toUpperCase(),password:q('#spaceJoinPassword').value},button);
  });
  q('#spaceSwitcher').addEventListener('change',async event=>{try{await api.selectSpace(event.target.value)}catch(e){status(e.message)}});
  q('#joinAnotherSpace').addEventListener('click',()=>{
    q('#spaceGate').hidden=false; toggleForm(false);q('#spaceJoinCode').focus();
    status('Join or create another space. Your existing space remains saved on this device.');
  });
  q('#refreshCloud').addEventListener('click',async()=>{status('Refreshing...');try{await api.sync();status('Everything is up to date ♡')}catch(e){status(`Sync failed: ${e.message}`)}});
  q('#copySpaceInvite').addEventListener('click',async()=>{
    if(!api.space)return;
    try{await navigator.clipboard.writeText(`Come join my LoveBooth space! ♡\nSpace ID: ${api.space.code}\nWebsite: ${location.origin}${location.pathname}\nAsk me for the shared password privately.`);status('Invite copied! Send the password privately, not in a public post.');}
    catch{status(`Copy this space ID: ${api.space.code}`);}
  });
  q('#cloudLogout').addEventListener('click',async()=>{
    if(!window.confirm('Sign out on this device?\n\nTo come back you will need the space ID and password, and this device will use up a new spot in the space.'))return;
    const {error}=await client.auth.signOut();
    if(error){status(`Could not sign out: ${error.message}`);return;}
    authUser=null;store.remove('lovebooth-active-space');leaveSpace();
  });
  // Fires once on load with the saved session, then on every sign-in, token refresh and sign-out.
  client.auth.onAuthStateChange((event,session)=>{
    if(!session?.user){authUser=null;leaveSpace();return;}
    authUser=session.user;
    // Creating or joining loads its own space; do not race it.
    if(actionBusy||api.space||event==='TOKEN_REFRESHED')return;
    setTimeout(()=>{if(!actionBusy&&!api.space)refreshSpaces().catch(e=>status(e.message));},0);
  });
  // Settings are not in the realtime publication, so letters, quiz and songs a partner changes arrive here.
  const quietSync=()=>{if(api.space&&!document.hidden)Promise.all([api.refresh(),api.readSettings()]).catch(()=>{});};
  document.addEventListener('visibilitychange',quietSync);
  setInterval(quietSync,60000);
})();
