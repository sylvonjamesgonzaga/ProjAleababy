// LoveBooth beta media service. Deploy as Supabase Edge Function "media".
// Keep JWT verification ON; requires SUPABASE_URL, SUPABASE_ANON_KEY,
// SUPABASE_SERVICE_ROLE_KEY (provided by Supabase inside deployed functions).
// Do not expose service-role credentials in browser files or GitHub.
import { createClient } from 'npm:@supabase/supabase-js@2';

const headers={
  'Access-Control-Allow-Origin':'*',
  'Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods':'POST, OPTIONS',
  'Content-Type':'application/json; charset=utf-8',
};
const respond=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status,headers});
const bucket='lovebooth-spaces';
const MAX_IMAGE=1024*1024; // 1 MiB
const MAX_MOTION=4*1024*1024; // 4 MiB
const maxRequest=6*1024*1024;
const uuidRe=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function isFile(f:FormDataEntryValue|null):f is File{return !!f&&typeof f==='object'&&typeof (f as File).arrayBuffer==='function';}
async function sniff(file:File):Promise<string|null>{
  const a=new Uint8Array(await file.slice(0,16).arrayBuffer());
  if(a.length>=12 && a[0]===0x52&&a[1]===0x49&&a[2]===0x46&&a[3]===0x46&&
    a[8]===0x57&&a[9]===0x45&&a[10]===0x42&&a[11]===0x50 && file.type==='image/webp')return 'webp';
  if(a.length>=3 && a[0]===0xff&&a[1]===0xd8&&a[2]===0xff && file.type==='image/jpeg')return 'jpg';
  if(a.length>=8 && a[0]===137&&a[1]===80&&a[2]===78&&a[3]===71&&
    a[4]===13&&a[5]===10&&a[6]===26&&a[7]===10 && file.type==='image/png')return 'png';
  if(a.length>=4 && a[0]===0x1a&&a[1]===0x45&&a[2]===0xdf&&a[3]===0xa3 &&
    file.type==='video/webm')return 'webm';
  if(a.length>=8 && a[4]===0x66&&a[5]===0x74&&a[6]===0x79&&a[7]===0x70 &&
    file.type==='video/mp4')return 'mp4';
  return null;
}
async function errFromResult(error:unknown,otherwise:string){
  console.error(otherwise,error);
  return respond({error:otherwise},503);
}

Deno.serve(async(req)=>{
  if(req.method==='OPTIONS')return new Response(null,{headers});
  if(req.method!=='POST')return respond({error:'Method not allowed'},405);
  const tokenHeader=req.headers.get('Authorization')||'';
  if(!tokenHeader.startsWith('Bearer '))return respond({error:'Sign in first'},401);
  const url=Deno.env.get('SUPABASE_URL'),anon=Deno.env.get('SUPABASE_ANON_KEY');
  const service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if(!url||!anon||!service)return respond({error:'Server configuration missing'},503);
  const client=createClient(url,anon,{
    auth:{persistSession:false,autoRefreshToken:false},
    global:{headers:{Authorization:tokenHeader}},
  });
  const {data:{user},error:authError}=await client.auth.getUser(tokenHeader.slice(7));
  if(authError||!user)return respond({error:'Invalid session'},401);
  const db=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
  const mime=req.headers.get('content-type')||'';
  if(mime.startsWith('application/json')){
    let body:Record<string,unknown>;
    try{body=await req.json();}catch{return respond({error:'Invalid JSON'},400);}
    if(body.action!=='remove'||typeof body.id!=='string'||!uuidRe.test(body.id))
      return respond({error:'Unknown media action'},400);
    const {data:record,error:fetchError}=await db.from('memories')
      .select('id,space_id,owner_id,photo_path,motion_path').eq('id',body.id).maybeSingle();
    if(fetchError)return await errFromResult(fetchError,'Could not read memory');
    if(!record)return respond({error:'Memory not found'},404);
    if(record.owner_id!==user.id)return respond({error:'Only the uploader can delete this memory'},403);
    const {data:membership,error:memberError}=await db.from('space_members')
      .select('user_id').eq('space_id',record.space_id).eq('user_id',user.id).maybeSingle();
    if(memberError||!membership)return respond({error:'Space membership required'},403);
    const paths=[record.photo_path,record.motion_path].filter(Boolean) as string[];
    const {error:removeError}=await db.storage.from(bucket).remove(paths);
    if(removeError)return await errFromResult(removeError,'Storage cleanup failed; memory was not removed');
    const {error:deleteError}=await db.rpc('lb_delete_media',{p_memory_id:record.id,p_owner_id:user.id});
    if(deleteError)return await errFromResult(deleteError,'Files deleted but database cleanup failed; contact the administrator');
    return respond({ok:true});
  }
  if(!mime.startsWith('multipart/form-data'))
    return respond({error:'Expected image upload form'},415);
  const length=Number(req.headers.get('content-length')||0);
  if(length>maxRequest)return respond({error:'Upload exceeds 6 MB request limit'},413);
  let form:FormData;
  try{form=await req.formData();}catch{return respond({error:'Invalid upload'},400);}
  const photo=form.get('image'),motion=form.get('motion');
  const spaceId=String(form.get('space_id')||'');
  const title=String(form.get('title')||'').trim();
  const kind=String(form.get('kind')||'');
  const day=String(form.get('date')||'');
  if(!uuidRe.test(spaceId)||!['memory','booth'].includes(kind)||title.length<1||title.length>85)
    return respond({error:'Invalid space or photo details'},400);
  if(day && !/^\d{4}-\d{2}-\d{2}$/.test(day))
    return respond({error:'Invalid date'},400);
  if(!isFile(photo)||photo.size===0||photo.size>MAX_IMAGE)
    return respond({error:'Photo must be smaller than 1 MB'},413);
  if(motion!==null && (!isFile(motion)||motion.size===0||motion.size>MAX_MOTION))
    return respond({error:'Live Moment must be smaller than 4 MB'},413);
  const pext=await sniff(photo);
  if(!pext||!['webp','jpg','png'].includes(pext))return respond({error:'Invalid photo format'},415);
  let mext:string|null=null;
  if(isFile(motion)){
    mext=await sniff(motion);
    if(!mext||!['webm','mp4'].includes(mext))return respond({error:'Invalid video format'},415);
  }
  const bytes=photo.size+(isFile(motion)?motion.size:0);
  const uploadId=crypto.randomUUID();
  const root=`${spaceId}/${user.id}/${uploadId}`;
  const photoPath=`${root}.${pext}`;
  const motionPath=mext?`${root}.${mext}`:null;
  const {error:reserveError}=await db.rpc('lb_reserve_media',{
    p_upload_id:uploadId,p_space_id:spaceId,p_owner_id:user.id,p_bytes:bytes,
  });
  if(reserveError){
    const msg=reserveError.message||'Upload reservation failed';
    if(/storage is full/i.test(msg))return respond({error:msg},413);
    if(/not a member/i.test(msg))return respond({error:msg},403);
    return await errFromResult(reserveError,'Storage quota service unavailable. Apply the beta SQL migration first.');
  }
  const uploaded:string[]=[];
  try{
    const {error:photoError}=await db.storage.from(bucket).upload(photoPath,photo,{
      contentType:photo.type,upsert:false,cacheControl:'3600',
    });
    if(photoError)throw photoError;
    uploaded.push(photoPath);
    if(motionPath && isFile(motion)){
      const {error:motionError}=await db.storage.from(bucket).upload(motionPath,motion,{
        contentType:motion.type,upsert:false,cacheControl:'3600',
      });
      if(motionError)throw motionError;
      uploaded.push(motionPath);
    }
    const {data:memoryId,error:commitError}=await db.rpc('lb_commit_media',{
      p_upload_id:uploadId,p_owner_id:user.id,p_kind:kind,p_title:title,
      p_memory_date:day||null,p_photo_path:photoPath,p_motion_path:motionPath,
    });
    if(commitError)throw commitError;
    return respond({ok:true,id:memoryId,stored_bytes:bytes},201);
  }catch(error){
    console.error('LoveBooth upload failed',error);
    // Important: NEVER release a reservation while its files may still be stored.
    let clean=true;
    if(uploaded.length){
      const {error:cleanupError}=await db.storage.from(bucket).remove(uploaded);
      if(cleanupError){clean=false;console.error('Orphaned media needs admin cleanup',cleanupError);}
    }
    if(clean){
      const {error:releaseError}=await db.rpc('lb_release_media',{
        p_upload_id:uploadId,p_owner_id:user.id,
      });
      if(releaseError)console.error('Pending quota reservation needs admin cleanup',releaseError);
    }
    return respond({error:clean?'Could not save photo. Please retry.':'Upload cleanup needs administrator attention.'},503);
  }
});
