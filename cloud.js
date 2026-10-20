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
  let authUser=null, channel=null, lastSetting=null;
  const api = {
    configured:!!client, client, user:null, space:null, spaces:[], records:[], settings:null,
    emit(name,detail=null){window.dispatchEvent(new CustomEvent(name,{detail}));},
    async save({title,date,kind,image,motion=null}) {
      if(!api.user || !api.space)throw new Error('Create or join a space to save and share memories.');
      if(!image || !['image/jpeg','image/png','image/webp'].includes(image.type))throw new Error('Use JPG, PNG or WebP images.');
      if(image.size>14*1024*1024)throw new Error('Photo exceeds 14 MB.');
      const owner=api.user.id, spaceId=api.space.id, id=crypto.randomUUID();
      const ext=image.type==='image/png'?'png':image.type==='image/webp'?'webp':'jpg';
      const photo_path=`${spaceId}/${owner}/${id}.${ext}`;
      let motion_path=null;const uploaded=[];
      try {
        const {error:ie}=await client.storage.from(bucket).upload(photo_path,image,{contentType:image.type,upsert:false});
        if(ie)throw ie;uploaded.push(photo_path);
        if(motion && ['video/webm','video/mp4'].includes(motion.type) && motion.size<=14*1024*1024){
          motion_path=`${spaceId}/${owner}/${id}.${motion.type==='video/mp4'?'mp4':'webm'}`;
          const {error:me}=await client.storage.from(bucket).upload(motion_path,motion,{contentType:motion.type,upsert:false});
          if(me)throw me;uploaded.push(motion_path);
        }
        const {error:de}=await client.from('memories').insert({space_id:spaceId,owner_id:owner,kind,title:title.slice(0,85),memory_date:date||null,photo_path,motion_path});
        if(de)throw de;
      }catch(err){if(uploaded.length)await client.storage.from(bucket).remove(uploaded);throw err;}
      await api.refresh();
    },
    async remove(record){
      if(!api.user||!api.space||record.space_id!==api.space.id||record.owner_id!==api.user.id)throw new Error('Only the uploader can remove this photo.');
      const {error}=await client.from('memories').delete().eq('id',record.id).eq('space_id',api.space.id).eq('owner_id',api.user.id);
      if(error)throw error;
      await client.storage.from(bucket).remove([record.photo_path,record.motion_path].filter(Boolean));
      await api.refresh();
    },
    async refresh(){
      if(!api.space||!api.user){api.records=[];api.emit('lovecloud:updated');api.emit('lovecloud:streak');return;}
      const active=api.space.id;
      const {data,error}=await client.from('memories').select('id,space_id,owner_id,title,memory_date,kind,photo_path,motion_path,created_at,photo_day').eq('space_id',active).order('created_at',{ascending:false}).limit(500);
      if(error)throw error;
      const records=await Promise.all((data||[]).map(async row=>{
        const [img,mov]=await Promise.all([row.photo_path,row.motion_path].map(async path=>{
          if(!path)return null;
          const {data:u,error:e}=await client.storage.from(bucket).createSignedUrl(path,3600);
          return e?null:u.signedUrl;
        }));
        return {...row,imageUrl:img,motionUrl:mov};
      }));
      if(api.space?.id!==active)return;
      api.records=records;api.emit('lovecloud:updated');api.emit('lovecloud:streak');
    },
    async readSettings(){
      if(!api.space)return;
      const active=api.space.id;
      const {data,error}=await client.from('space_settings').select('her_name,your_name,letters,quiz_questions,booth_preferences').eq('space_id',active).single();
      if(error)throw error;
      if(api.space?.id!==active)return;
      api.settings=data; lastSetting=data;
      api.emit('lovecloud:settings',data);
      api.emit('lovecloud:quiz',Array.isArray(data.quiz_questions)?data.quiz_questions:[]);
    },
    async readQuiz(){await api.readSettings();},
    async saveQuiz(questions){
      if(!api.space)throw new Error('Join your space first.');
      if(!Array.isArray(questions)||questions.length>20)throw new Error('Invalid quiz.');
      const {error}=await client.from('space_settings').update({quiz_questions:questions,updated_at:new Date().toISOString()}).eq('space_id',api.space.id);
      if(error)throw error;
      await api.readSettings();return true;
    },
    async saveSettings(settings){
      if(!api.space)throw new Error('Join your space first.');
      const payload={
        her_name:String(settings.her_name||'').slice(0,45),your_name:String(settings.your_name||'').slice(0,45),
        letters:Array.isArray(settings.letters)?settings.letters:[],
        booth_preferences:settings.booth_preferences||{},updated_at:new Date().toISOString()
      };
      const {error}=await client.from('space_settings').update(payload).eq('space_id',api.space.id);
      if(error)throw error;
      await api.readSettings();return true;
    },
    async sync(){await Promise.all([api.refresh(),api.readSettings()]);},
    async selectSpace(id){
      const space=api.spaces.find(item=>item.id===id);
      if(!space)throw new Error('Space not available on this device.');
      api.space=space;api.user=authUser;api.records=[];api.settings=null;
      localStorage.setItem('lovebooth-active-space',id);
      updateUI();api.emit('lovecloud:session');api.emit('lovecloud:updated');
      if(channel)await client.removeChannel(channel);
      channel=client.channel(`lovebooth-${id}`)
        .on('postgres_changes',{event:'*',schema:'public',table:'memories',filter:`space_id=eq.${id}`},()=>api.refresh().catch(()=>{}))
        .on('postgres_changes',{event:'UPDATE',schema:'public',table:'space_settings',filter:`space_id=eq.${id}`},()=>api.readSettings().catch(()=>{}))
        .subscribe();
      await api.sync();
    },
  };
  window.LoveCloud=api;
  function status(message){if(q('#cloudStatus'))q('#cloudStatus').textContent=message;}
  function updateUI(){
    const has=!!api.space;
    q('#spaceGate').hidden=has;
    q('#cloudActions').hidden=!has;
    const name=has?api.space.name:'Your own little world';
    q('#cloudWho').textContent=has?`${name} · ${api.space.kind==='couple'?'Couple':'Group'}`:'';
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
  async function refreshSpaces(preferred=null){
    if(!authUser){api.spaces=[];api.space=null;api.user=null;api.records=[];api.settings=null;updateUI();api.emit('lovecloud:session');api.emit('lovecloud:updated');return;}
    const {data:members,error:me}=await client.from('space_members').select('space_id').eq('user_id',authUser.id);
    if(me)throw me;
    const ids=(members||[]).map(m=>m.space_id);
    if(!ids.length){api.spaces=[];api.space=null;api.user=null;api.records=[];api.settings=null;updateUI();api.emit('lovecloud:session');api.emit('lovecloud:updated');return;}
    const {data:spaces,error:se}=await client.from('spaces').select('id,code,name,kind,max_members').in('id',ids);
    if(se)throw se;
    api.spaces=spaces||[];
    const choice=preferred||localStorage.getItem('lovebooth-active-space');
    await api.selectSpace(api.spaces.some(s=>s.id===choice)?choice:api.spaces[0].id);
  }
  if(!client){q('#spaceGate').hidden=false;q('#cloudActions').hidden=true;status('Connect a Supabase project first to create private shared spaces.');return;}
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
    button.disabled=true;status(action==='create'?'Creating your private space...':'Checking space password...');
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
    finally{button.disabled=false;}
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
    await client.auth.signOut();authUser=null;api.space=null;api.user=null;api.spaces=[];api.records=[];api.settings=null;
    localStorage.removeItem('lovebooth-active-space');updateUI();api.emit('lovecloud:session');api.emit('lovecloud:updated');
  });
  let authRefresh=0;
  client.auth.onAuthStateChange((_event,session)=>{
    if(!session?.user){authUser=null;api.user=null;api.space=null;api.spaces=[];api.records=[];api.settings=null;updateUI();api.emit('lovecloud:session');api.emit('lovecloud:updated');return;}
    authUser=session.user;
    // Avoid racing a create/join call as Supabase refreshes its token.
    if(!api.space && ++authRefresh===1) setTimeout(()=>refreshSpaces().catch(e=>status(e.message)).finally(()=>{authRefresh=0;}),0);
  });
  client.auth.getSession().then(({data})=>{
    if(data.session?.user){authUser=data.session.user;return refreshSpaces();}
    updateUI();
  }).catch(e=>status(`Session restore failed: ${e.message}`));
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&api.space)api.refresh().catch(()=>{});});
  setInterval(()=>{if(api.space)api.refresh().catch(()=>{});},60000);
})();
