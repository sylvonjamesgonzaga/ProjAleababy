/* LoveBooth Free Public Booth — standalone, no backend, no account. Photos stay in the browser. */
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const LAYOUTS = {
    strip4:{name:'4-strip',cols:1,rows:4,cw:640,ch:480,pad:48,gap:26,bottom:150},
    strip3:{name:'3-strip',cols:1,rows:3,cw:700,ch:525,pad:48,gap:26,bottom:150},
    grid4:{name:'2×2 grid',cols:2,rows:2,cw:560,ch:560,pad:48,gap:26,bottom:150},
    duo:{name:'Duo',cols:1,rows:2,cw:800,ch:600,pad:52,gap:28,bottom:150},
    polaroid:{name:'Polaroid',cols:1,rows:1,cw:900,ch:900,pad:60,gap:0,bottom:260}
  };
  const FILTERS={natural:'Natural',rosy:'Rosy',vintage:'Vintage',mono:'B&W',dreamy:'Dreamy',cool:'Cool'};
  const FRAMES={
    strawberry:{name:'Strawberry',bg:'#ffd6e3',ink:'#7a2b4a'},
    lavender:{name:'Lavender',bg:'#e3d8ff',ink:'#4b3a85'},
    cream:{name:'Cream',bg:'#fff6e4',ink:'#6b4f2a'},
    mint:{name:'Mint',bg:'#d6f5e6',ink:'#1f5a43'},
    midnight:{name:'Midnight',bg:'#1f1b2e',ink:'#ffd6e3'},
    film:{name:'Film',bg:'#ffffff',ink:'#222222'}
  };
  const STICKERS={hearts:['♡','♥'],stars:['✦','★'],bows:['🎀','✿'],sparkle:['✨','💖'],none:[]};
  const S={layout:'strip4',filter:'natural',frame:'strawberry',stickers:'hearts',stamp:true,caption:'',countdown:3,shots:[],facing:'user',stream:null,busy:false,cancel:false,retake:-1};
  const count=()=>LAYOUTS[S.layout].cols*LAYOUTS[S.layout].rows;

  function radioGroup(host,entries,key,render){
    host.innerHTML='';
    entries.forEach(([id,label],i)=>{
      const b=document.createElement('button');b.type='button';b.setAttribute('role','radio');
      b.className=render?render.cls:'pb-chip';b.dataset.id=id;b.setAttribute('aria-checked',String(S[key]===id));b.tabIndex=S[key]===id?0:-1;
      if(render)render.fill(b,id,label);else b.textContent=label;
      b.addEventListener('click',()=>{S[key]=id;sync(host);onOption(key);});
      b.addEventListener('keydown',(e)=>{
        if(!['ArrowRight','ArrowLeft','ArrowDown','ArrowUp'].includes(e.key))return;
        e.preventDefault();const items=[...host.children];
        const n=items[(i+(e.key==='ArrowRight'||e.key==='ArrowDown'?1:-1)+items.length)%items.length];n.focus();n.click();
      });
      host.appendChild(b);
    });
    function sync(h){[...h.children].forEach(c=>{const on=c.dataset.id===S[key];c.setAttribute('aria-checked',String(on));c.tabIndex=on?0:-1;});}
  }
  function glyph(id){
    const L=LAYOUTS[id],g=document.createElement('span');g.className='pb-glyph';g.style.gridTemplateColumns=`repeat(${L.cols},1fr)`;
    const ratio=L.ch/L.cw;
    for(let i=0;i<L.cols*L.rows;i++){const c=document.createElement('i');c.style.height=Math.max(6,Math.round((30/L.cols)*ratio))+'px';g.appendChild(c);}
    return g;
  }
  function buildControls(){
    radioGroup($('pbLayouts'),Object.entries(LAYOUTS).map(([k,v])=>[k,v.name]),'layout',{cls:'pb-chip',fill:(b,id,label)=>{b.appendChild(glyph(id));const s=document.createElement('span');s.textContent=label;b.appendChild(s);}});
    radioGroup($('pbFilters'),Object.entries(FILTERS),'filter');
    radioGroup($('pbFrames'),Object.entries(FRAMES).map(([k,v])=>[k,v.name]),'frame',{cls:'pb-swatch',fill:(b,id,label)=>{b.style.background=FRAMES[id].bg;b.title=label;b.setAttribute('aria-label',label);}});
    radioGroup($('pbStickers'),[['hearts','♡ Hearts'],['stars','✦ Stars'],['bows','🎀 Bows'],['sparkle','✨ Sparkle'],['none','None']],'stickers');
    $('pbCountdownSel').addEventListener('change',e=>{S.countdown=+e.target.value;});
    $('pbStamp').addEventListener('change',e=>{S.stamp=e.target.checked;render();});
    $('pbCaption').addEventListener('input',e=>{S.caption=e.target.value;render();});
  }
  function onOption(key){if(key==='layout'&&!S.busy)S.shots.length=Math.min(S.shots.length,count());render();}

  const video=$('pbVideo');
  function setStatus(t){$('pbStatus').textContent=t;}
  function showError(t){const e=$('pbError');e.hidden=!t;e.textContent=t||'';}
  async function startCamera(){
    showError('');
    if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){showError('Camera is not available in this browser or needs HTTPS. You can still upload photos below.');return;}
    stopCamera();
    try{
      S.stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:S.facing},width:{ideal:1280},height:{ideal:960}},audio:false});
    }catch(err){
      const denied=err&&(err.name==='NotAllowedError'||err.name==='SecurityError');
      showError(denied?'Camera permission was blocked. Allow camera access in your browser settings, or upload photos instead.':'Could not start the camera ('+(err&&err.name||'error')+'). Is another app using it? You can upload photos instead.');
      return;
    }
    video.srcObject=S.stream;video.classList.toggle('is-mirrored',S.facing==='user');video.hidden=false;$('pbPlaceholder').hidden=true;
    try{await video.play();}catch(_){/* muted inline playback normally succeeds */}
    // Safari may resolve play() before it exposes a usable frame size.
    if(!video.videoWidth||!video.videoHeight){
      await new Promise(resolve=>{
        let timer;
        const done=()=>{video.removeEventListener('loadedmetadata',done);video.removeEventListener('resize',done);if(timer)clearTimeout(timer);resolve();};
        video.addEventListener('loadedmetadata',done,{once:true});video.addEventListener('resize',done,{once:true});timer=setTimeout(done,5000);
      });
    }
    if(!video.videoWidth||!video.videoHeight){showError('The camera started but did not provide a usable video frame. Try switching cameras or uploading photos.');stopCamera();return;}
    $('pbCamToggle').textContent='Turn camera off';$('pbStart').disabled=false;setStatus('Camera is on');refreshFlip();
  }
  async function refreshFlip(){
    try{const d=(await navigator.mediaDevices.enumerateDevices()).filter(x=>x.kind==='videoinput');$('pbFlip').hidden=d.length<2&&!/Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);}
    catch(_){$('pbFlip').hidden=false;}
  }
  function stopCamera(){
    if(S.stream)S.stream.getTracks().forEach(t=>t.stop());
    S.stream=null;video.srcObject=null;video.hidden=true;$('pbPlaceholder').hidden=false;
    $('pbCamToggle').textContent='Turn camera on';$('pbStart').disabled=true;$('pbFlip').hidden=true;setStatus('Camera is off');
  }
  function grabFrame(){
    const w=video.videoWidth,h=video.videoHeight,c=document.createElement('canvas');c.width=w;c.height=h;
    const x=c.getContext('2d');if(S.facing==='user'){x.translate(w,0);x.scale(-1,1);}x.drawImage(video,0,0,w,h);return c;
  }
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  async function runCountdown(){
    const el=$('pbCountdown');
    for(let n=S.countdown;n>0;n--){if(S.cancel)return false;el.hidden=false;el.textContent=n;el.style.animation='none';void el.offsetWidth;el.style.animation='';await wait(1000);}
    el.hidden=true;return !S.cancel;
  }
  function flash(){const f=$('pbFlash');f.classList.remove('go');void f.offsetWidth;f.classList.add('go');}
  async function session(){
    if(S.busy){S.cancel=true;return;}if(!S.stream)return;
    S.busy=true;S.cancel=false;const btn=$('pbStart');btn.textContent='■ Stop';
    const total=count();if(S.retake<0)S.shots=[];
    const slots=S.retake>=0?[S.retake]:[...Array(total).keys()];
    for(const idx of slots){
      const b=$('pbBadge');b.hidden=false;b.textContent=`Shot ${idx+1} of ${total}`;
      if(!(await runCountdown()))break;
      if(!S.stream||!video.videoWidth||!video.videoHeight)break;
      flash();S.shots[idx]=grabFrame();render();await wait(650);
    }
    $('pbBadge').hidden=true;$('pbCountdown').hidden=true;S.busy=false;S.cancel=false;S.retake=-1;btn.textContent='✦ Start session';render();
  }
  async function onUpload(e){
    const files=[...e.target.files].filter(f=>f.type.startsWith('image/')).slice(0,count());e.target.value='';if(!files.length)return;
    const out=[];
    for(const f of files){
      let bmp=null,url='';
      try{
        try{bmp=await createImageBitmap(f,{imageOrientation:'from-image'});}catch(_){bmp=await createImageBitmap(f);}
        const c=document.createElement('canvas');c.width=bmp.width;c.height=bmp.height;c.getContext('2d').drawImage(bmp,0,0);out.push(c);
      }catch(_){
        // Older Safari may not implement createImageBitmap; fall back to an Image element.
        try{
          url=URL.createObjectURL(f);const img=new Image();
          await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject;img.src=url;});
          const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;c.getContext('2d').drawImage(img,0,0);out.push(c);
        }catch(_){/* skip unreadable image */}
        finally{if(url)URL.revokeObjectURL(url);}
      }finally{if(bmp&&bmp.close)bmp.close();}
    }
    if(!out.length){showError('Those files could not be read as images.');return;}
    showError('');S.shots=out;render();
    if(out.length<count())setStatus(`Loaded ${out.length} of ${count()} photos. Upload more or switch to a smaller layout.`);
  }

  function applyFilter(ctx,w,h,type){
    if(type==='natural')return;
    const img=ctx.getImageData(0,0,w,h),d=img.data,clamp=v=>v<0?0:v>255?255:v;
    for(let i=0;i<d.length;i+=4){
      let r=d[i],g=d[i+1],b=d[i+2];const y=.299*r+.587*g+.114*b;
      switch(type){
        case'mono':r=g=b=clamp((y-128)*1.15+128);break;
        case'rosy':r=clamp(r*1.08+12);g=clamp(g*.97+4);b=clamp(b*1.03+8);break;
        case'vintage':{const r0=r,g0=g,b0=b;r=clamp(.393*r0+.769*g0+.189*b0);g=clamp(.349*r0+.686*g0+.168*b0);b=clamp(.272*r0+.534*g0+.131*b0);r=clamp((r-128)*.92+134);b=clamp(b*.9+8);break;}
        case'dreamy':r=clamp(r*.94+36);g=clamp(g*.92+30);b=clamp(b+46);break;
        case'cool':r=clamp(r*.92);g=clamp(g+4);b=clamp(b*1.1+10);break;
      }
      d[i]=r;d[i+1]=g;d[i+2]=b;
    }
    ctx.putImageData(img,0,0);
  }
  function drawCover(ctx,src,x,y,w,h){
    const sr=src.width/src.height,dr=w/h;let sw=src.width,sh=src.height,sx=0,sy=0;
    if(sr>dr){sw=src.height*dr;sx=(src.width-sw)/2;}else{sh=src.width/dr;sy=(src.height-sh)/2;}
    ctx.drawImage(src,sx,sy,sw,sh,x,y,w,h);
  }
  function compose(){
    const L=LAYOUTS[S.layout],F=FRAMES[S.frame],W=L.pad*2+L.cols*L.cw+(L.cols-1)*L.gap,H=L.pad*2+L.rows*L.ch+(L.rows-1)*L.gap+L.bottom;
    const c=document.createElement('canvas');c.width=W;c.height=H;const ctx=c.getContext('2d');ctx.fillStyle=F.bg;ctx.fillRect(0,0,W,H);
    const total=L.cols*L.rows,tmp=document.createElement('canvas');tmp.width=L.cw;tmp.height=L.ch;
    const tctx=tmp.getContext('2d',{willReadFrequently:true}),set=STICKERS[S.stickers]||[];
    for(let i=0;i<total;i++){
      const col=i%L.cols,row=Math.floor(i/L.cols),x=L.pad+col*(L.cw+L.gap),y=L.pad+row*(L.ch+L.gap);
      if(S.shots[i]){tctx.clearRect(0,0,L.cw,L.ch);drawCover(tctx,S.shots[i],0,0,L.cw,L.ch);applyFilter(tctx,L.cw,L.ch,S.filter);ctx.drawImage(tmp,x,y);}
      else{ctx.fillStyle='rgba(0,0,0,.08)';ctx.fillRect(x,y,L.cw,L.ch);ctx.fillStyle=F.ink;ctx.globalAlpha=.45;ctx.font='600 56px system-ui,sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(String(i+1),x+L.cw/2,y+L.ch/2);ctx.globalAlpha=1;}
      if(set.length&&S.shots[i]){
        const sz=Math.round(Math.min(L.cw,L.ch)*.16);ctx.font=`${sz}px system-ui,"Apple Color Emoji","Segoe UI Emoji",sans-serif`;ctx.textAlign='center';ctx.textBaseline='middle';
        ctx.fillStyle=F.ink==='#222222'?'#ff6b9d':'#fff';ctx.shadowColor='rgba(0,0,0,.35)';ctx.shadowBlur=8;
        const corners=[[x+sz*.8,y+sz*.8],[x+L.cw-sz*.8,y+L.ch-sz*.8],[x+L.cw-sz*.8,y+sz*.8],[x+sz*.8,y+L.ch-sz*.8]];
        const a=corners[i%2===0?0:2],b=corners[i%2===0?1:3];ctx.fillText(set[i%set.length],a[0],a[1]);ctx.fillText(set[(i+1)%set.length],b[0],b[1]);ctx.shadowBlur=0;
      }
    }
    const baseY=H-L.bottom+L.bottom*.5;ctx.fillStyle=F.ink;ctx.textAlign='center';ctx.textBaseline='middle';
    const cap=S.caption.trim()||'lovebooth ♡';ctx.font=`700 ${L.bottom>200?64:52}px Georgia,"Times New Roman",serif`;ctx.fillText(cap,W/2,baseY-(S.stamp?14:0),W-L.pad*2);
    if(S.stamp){const d=new Date(),p=n=>String(n).padStart(2,'0');ctx.font='600 30px ui-monospace,Menlo,Consolas,monospace';ctx.globalAlpha=.75;ctx.fillText(`${d.getFullYear()}.${p(d.getMonth()+1)}.${p(d.getDate())}`,W/2,baseY+38);ctx.globalAlpha=1;}
    return c;
  }
  let raf=0;
  function render(){
    cancelAnimationFrame(raf);raf=requestAnimationFrame(()=>{
      const out=compose(),cv=$('pbCanvas');cv.width=out.width;cv.height=out.height;cv.getContext('2d').drawImage(out,0,0);
      const n=count(),have=S.shots.filter(Boolean).length;$('pbCounter').textContent=`${have} / ${n}`;
      $('pbDownload').disabled=have===0;$('pbReset').disabled=have===0&&!S.busy;
      $('pbShare').hidden=!(navigator.share&&typeof File!=='undefined'&&have>0);
      $('pbResultTitle').innerHTML=have===n?'Stop, you look <em>amazing.</em>':'Your strip appears <em>here.</em>';
      const th=$('pbThumbs');th.innerHTML='';
      for(let i=0;i<n;i++){
        const b=document.createElement('button');b.type='button';b.className='pb-thumb'+(S.shots[i]?' has':'');
        b.setAttribute('aria-label',S.shots[i]?`Retake shot ${i+1}`:`Shot ${i+1} empty`);
        if(S.shots[i])b.style.backgroundImage=`url(${S.shots[i].toDataURL('image/jpeg',.4)})`;else b.textContent=i+1;
        b.disabled=!S.stream||S.busy;b.addEventListener('click',()=>{S.retake=i;session();});th.appendChild(b);
      }
    });
  }
  function blobOf(){return new Promise(r=>$('pbCanvas').toBlob(r,'image/png'));}
  async function download(){
    const blob=await blobOf();if(!blob)return;const a=document.createElement('a');a.href=URL.createObjectURL(blob);
    a.download=`lovebooth-${S.layout}-${Date.now()}.png`;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),4000);
  }
  async function share(){
    const blob=await blobOf();if(!blob)return;const file=new File([blob],'lovebooth.png',{type:'image/png'});
    try{if(navigator.canShare&&navigator.canShare({files:[file]}))await navigator.share({files:[file],title:'My LoveBooth strip'});else await download();}
    catch(_){/* user cancelled or sharing is unavailable */}
  }
  function init(){
    buildControls();
    $('pbCamToggle').addEventListener('click',()=>S.stream?stopCamera():startCamera());
    $('pbFlip').addEventListener('click',()=>{S.facing=S.facing==='user'?'environment':'user';startCamera();});
    $('pbStart').addEventListener('click',()=>{S.retake=-1;session();});
    $('pbUpload').addEventListener('change',onUpload);$('pbDownload').addEventListener('click',download);$('pbShare').addEventListener('click',share);
    $('pbReset').addEventListener('click',()=>{S.cancel=true;S.shots=[];S.retake=-1;render();});
    document.addEventListener('visibilitychange',()=>{if(document.hidden&&S.stream){if(S.busy)S.cancel=true;stopCamera();}});
    window.addEventListener('pagehide',stopCamera);render();
  }
  document.readyState==='loading'?document.addEventListener('DOMContentLoaded',init):init();
})();