// LoveBooth streak reminders. Deploy as Edge Function "remind" with JWT verification OFF:
//   supabase functions deploy remind --no-verify-jwt
// It answers two callers: browsers asking for the public push key, and the hourly database
// job, which must send the secret stored in lb_push_config.
// Pushes are empty on purpose: nothing about the couple passes through Google, Apple or Mozilla.
import { createClient } from 'npm:@supabase/supabase-js@2.121.0';

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json; charset=utf-8',
};
const respond = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers });
const b64url = (data: ArrayBuffer | Uint8Array | string) => {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data);
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const curve = { name: 'ECDSA', namedCurve: 'P-256' };

/* The push signing key is made once, on first use, and never leaves the database. */
async function loadConfig(db: ReturnType<typeof createClient>) {
  const read = () => db.from('lb_push_config').select('public_key,private_jwk,cron_secret').single();
  let { data, error } = await read();
  if (error) throw error;
  if (!data.public_key) {
    const pair = await crypto.subtle.generateKey(curve, true, ['sign', 'verify']) as CryptoKeyPair;
    const { error: saveError } = await db.from('lb_push_config').update({
      public_key: b64url(await crypto.subtle.exportKey('raw', pair.publicKey)),
      private_jwk: await crypto.subtle.exportKey('jwk', pair.privateKey),
    }).eq('id', true).is('public_key', null); // if two requests race, the first key wins
    if (saveError) throw saveError;
    ({ data, error } = await read());
    if (error) throw error;
  }
  return data as { public_key: string; private_jwk: JsonWebKey; cron_secret: string };
}
async function vapid(origin: string, subject: string, key: CryptoKey, publicKey: string) {
  const body = b64url(JSON.stringify({ typ: 'JWT', alg: 'ES256' })) + '.' +
    b64url(JSON.stringify({ aud: origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject }));
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(body));
  return `vapid t=${body}.${b64url(signature)}, k=${publicKey}`;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers });
  if (req.method !== 'POST') return respond({ error: 'Method not allowed' }, 405);
  const url = Deno.env.get('SUPABASE_URL'), service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !service) return respond({ error: 'Server configuration missing' }, 503);
  const db = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  try {
    const config = await loadConfig(db);
    const secret = req.headers.get('x-cron-secret');
    if (secret === null) return respond({ key: config.public_key });
    if (secret !== config.cron_secret) return respond({ error: 'Not allowed' }, 403);

    const { data: due, error } = await db.rpc('lb_due_reminders');
    if (error) throw error;
    const key = await crypto.subtle.importKey('jwk', config.private_jwk, curve, false, ['sign']);
    let sent = 0;
    await Promise.all((due as { endpoint: string }[]).map(async ({ endpoint }) => {
      try {
        const result = await fetch(endpoint, { method: 'POST', headers: {
          Authorization: await vapid(new URL(endpoint).origin, url, key, config.public_key),
          TTL: '14400', Urgency: 'normal', 'Content-Length': '0',
        } });
        if (result.ok) sent++;
        // The browser threw this subscription away, so forget it too.
        else if (result.status === 404 || result.status === 410) await db.from('lb_push_subs').delete().eq('endpoint', endpoint);
        else console.error('Push refused', result.status);
      } catch (problem) { console.error('Push failed', problem); }
    }));
    return respond({ ok: true, due: due.length, sent });
  } catch (problem) {
    console.error('remind failed', problem);
    return respond({ error: 'Reminder service unavailable' }, 503);
  }
});
