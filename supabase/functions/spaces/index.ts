// Supabase Edge Function: group creation and password-verified joining.
// Deploy with JWT verification ON and the default SUPABASE_* environment variables.
// It stores only PBKDF2 password hashes; never return hashes or salts to a browser.
import { createClient } from 'npm:@supabase/supabase-js@2';

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json; charset=utf-8',
};
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers });
const encoder = new TextEncoder();
const hex = (bytes: Uint8Array) => [...bytes].map(x => x.toString(16).padStart(2, '0')).join('');
const fromHex = (value: string) => new Uint8Array((value.match(/.{2}/g) || []).map(x => parseInt(x, 16)));
function newCode(): string {
  const numbers = new Uint8Array(8);
  crypto.getRandomValues(numbers);
  return [...numbers].map(n => alphabet[n % alphabet.length]).join('');
}
async function passwordDigest(password: string, salt: Uint8Array): Promise<string> {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({name:'PBKDF2',salt,iterations:220000,hash:'SHA-256'},key,256);
  return hex(new Uint8Array(bits));
}
function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch=0;
  for (let i=0;i<a.length;i++) mismatch |= a.charCodeAt(i)^b.charCodeAt(i);
  return mismatch === 0;
}
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, {headers});
  if (req.method !== 'POST') return json({error:'Method not allowed'},405);
  const authHeader = req.headers.get('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) return json({error:'Sign in required'},401);
  const url = Deno.env.get('SUPABASE_URL');
  const anon = Deno.env.get('SUPABASE_ANON_KEY');
  const adminKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !anon || !adminKey) return json({error:'Server setup incomplete'},503);
  const authClient = createClient(url,anon,{global:{headers:{Authorization:authHeader}},auth:{persistSession:false,autoRefreshToken:false}});
  const {data:{user},error:userError} = await authClient.auth.getUser(authHeader.slice(7));
  if (userError || !user) return json({error:'Invalid session'},401);
  const db = createClient(url,adminKey,{auth:{persistSession:false,autoRefreshToken:false}});
  let body: Record<string,unknown>;
  try { body = await req.json(); } catch {return json({error:'Invalid JSON'},400);}
  const action = body.action;
  const password = typeof body.password === 'string' ? body.password : '';
  if (password.length < 10 || password.length > 120) return json({error:'Use a password with 10–120 characters'},400);
  try {
    if (action === 'create') {
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      const kind = body.kind === 'couple' ? 'couple' : body.kind === 'group' ? 'group' : null;
      if (!kind || !name || name.length > 64) return json({error:'Choose a space name and type'},400);
      // Basic quota limits accidental or automated mass space creation per device identity.
      const {count:ownedCount,error:ownedError}=await db.from('spaces').select('id',{count:'exact',head:true}).eq('created_by',user.id);
      if(ownedError)throw ownedError;
      if((ownedCount||0)>=5)return json({error:'This device has reached its space limit (5).'},429);
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const passwordHash = await passwordDigest(password,salt);
      let created: {id:string,code:string,name:string,kind:string,max_members:number} | null = null;
      for (let attempt = 0; attempt < 4; attempt++) {
        const {data,error} = await db.from('spaces').insert({
          code:newCode(),name,kind,max_members:kind==='couple'?6:12,
          password_salt:hex(salt),password_hash:passwordHash,created_by:user.id
        }).select('id,code,name,kind,max_members').single();
        if (!error) {created=data;break;}
        if (error.code !== '23505') throw error;
      }
      if(!created) return json({error:'Could not generate a space ID. Retry.'},503);
      try {
        const {error:memberError} = await db.from('space_members').insert({space_id:created.id,user_id:user.id});
        if(memberError) throw memberError;
        const {error:settingsError} = await db.from('space_settings').insert({space_id:created.id});
        if(settingsError) throw settingsError;
      } catch (error) {
        await db.from('spaces').delete().eq('id',created.id);
        throw error;
      }
      return json({space:created},201);
    }
    if (action === 'join') {
      const code = typeof body.code === 'string' ? body.code.trim().toUpperCase().replace(/[^A-Z2-9]/g,'') : '';
      if (!/^[A-HJ-NP-Z2-9]{8}$/.test(code)) return json({error:'Enter a valid 8-character space ID'},400);
      const since = new Date(Date.now()-15*60*1000).toISOString();
      const {count,error:attemptError} = await db.from('space_login_attempts').select('id',{count:'exact',head:true}).eq('user_id',user.id).gte('occurred_at',since);
      if (attemptError) throw attemptError;
      if ((count||0)>=8) return json({error:'Too many attempts. Try again in 15 minutes.'},429);
      const {data:space,error:spaceError} = await db.from('spaces').select('id,code,name,kind,max_members,password_hash,password_salt').eq('code',code).maybeSingle();
      if (spaceError) throw spaceError;
      const fakeSalt = new Uint8Array(16);
      const digest = await passwordDigest(password,space ? fromHex(space.password_salt) : fakeSalt);
      const matched = !!space && constantTimeEqual(digest,space.password_hash);
      if (!matched) {
        await db.from('space_login_attempts').insert({user_id:user.id});
        return json({error:'Incorrect space ID or password'},401);
      }
      const {data:existing} = await db.from('space_members').select('user_id').eq('space_id',space.id).eq('user_id',user.id).maybeSingle();
      if (!existing) {
        const {count:memberCount,error:countError} = await db.from('space_members').select('user_id',{count:'exact',head:true}).eq('space_id',space.id);
        if (countError) throw countError;
        if ((memberCount||0)>=space.max_members) return json({error:'That space is full'},409);
        const {error:joinError} = await db.from('space_members').insert({space_id:space.id,user_id:user.id});
        if (joinError) throw joinError;
      }
      return json({space:{id:space.id,code:space.code,name:space.name,kind:space.kind,max_members:space.max_members}});
    }
    return json({error:'Unknown action'},400);
  } catch (error) {
    console.error('LoveBooth spaces error',error);
    return json({error:'Space service unavailable. Check database and Edge Function setup.'},503);
  }
});
