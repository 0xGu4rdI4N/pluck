import { createClient, type SupabaseClient, type User } from 'npm:@supabase/supabase-js@2.49.4';

// Helpers shared by Pluck's server functions (Supabase Edge Functions, Deno).

export const env = (name: string, fallback?: string): string => {
  const v = Deno.env.get(name) ?? fallback;
  if (v === undefined) throw new Error(`Missing server setting ${name}`);
  return v;
};

export const FREE_PLACEMENTS = Number(env('FREE_PLACEMENTS', '50'));
export const MONTHLY_PLACEMENTS = Number(env('MONTHLY_PLACEMENTS', '3000'));

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

export const preflight = (req: Request) => (req.method === 'OPTIONS' ? new Response('ok', { headers: CORS }) : null);

let admin: SupabaseClient | null = null;
/** Full-access database client. Never sent to users; only used inside these functions. */
export function db(): SupabaseClient {
  admin ??= createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return admin;
}

/** The signed-in Pluck user making this request, or null. */
export async function currentUser(req: Request): Promise<User | null> {
  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const { data, error } = await db().auth.getUser(token);
  return error ? null : data.user;
}

// ---------- Dodo Payments ----------

export const dodoBase = () =>
  env('DODO_BASE_URL', env('DODO_MODE', 'test') === 'live' ? 'https://live.dodopayments.com' : 'https://test.dodopayments.com');

export async function dodo(path: string, body?: unknown): Promise<Record<string, unknown>> {
  const res = await fetch(`${dodoBase()}${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env('DODO_API_KEY')}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Dodo ${path} failed (${res.status}): ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : {};
}

/** Standard Webhooks signature check (what Dodo uses): HMAC-SHA256 of "id.timestamp.body". */
export async function verifyWebhook(req: Request, rawBody: string): Promise<{ id: string } | null> {
  const id = req.headers.get('webhook-id');
  const ts = req.headers.get('webhook-timestamp');
  const sigs = req.headers.get('webhook-signature');
  if (!id || !ts || !sigs) return null;
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 5 * 60) return null; // stale or replayed

  const secret = env('DODO_WEBHOOK_SECRET').replace(/^whsec_/, '');
  const key = await crypto.subtle.importKey(
    'raw',
    Uint8Array.from(atob(secret), (c) => c.charCodeAt(0)),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${id}.${ts}.${rawBody}`)));
  const expected = btoa(String.fromCharCode(...mac));
  const ok = sigs.split(' ').some((s) => {
    const [version, sig] = s.split(',');
    return version === 'v1' && sig !== undefined && timingSafeEqual(sig, expected);
  });
  return ok ? { id } : null;
}

function timingSafeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
