import type { AccountInfo, Session } from './types';
import type { RawDecision } from '../supabase/functions/_shared/placement';

// Pluck accounts (Supabase Auth, email + 6-digit code) and the calls to Pluck's own server.
// Works from any extension page or the background worker: plain fetch, session in storage.

const API_URL = (import.meta.env.WXT_PLUCK_API_URL ?? '').replace(/\/$/, '');
const ANON_KEY = import.meta.env.WXT_PLUCK_ANON_KEY ?? '';

/** False in builds made without a server configured: the Pluck AI option is then hidden. */
export const pluckAiAvailable = !!API_URL && !!ANON_KEY;

/** An error with a short message that is safe to show the user. */
export class PluckError extends Error {
  constructor(
    public code: 'signin' | 'limit' | 'network' | 'server' | 'bad_code' | 'payments',
    message: string,
    public detail?: Record<string, unknown>,
  ) {
    super(message);
  }
}

const SESSION_KEY = 'session';
export async function getSession(): Promise<Session | null> {
  return ((await chrome.storage.local.get(SESSION_KEY))[SESSION_KEY] as Session | undefined) ?? null;
}
const saveSession = (s: Session | null) =>
  s ? chrome.storage.local.set({ [SESSION_KEY]: s }) : chrome.storage.local.remove(SESSION_KEY);

async function call(path: string, init: RequestInit & { token?: string } = {}) {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...init,
      headers: {
        apikey: ANON_KEY,
        'Content-Type': 'application/json',
        ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}),
      },
    });
  } catch {
    throw new PluckError('network', 'Can’t reach Pluck. Check your internet connection.');
  }
  const body = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, body: body as Record<string, any> };
}

// ---------- sign-in ----------

export async function sendCode(email: string) {
  const r = await call('/auth/v1/otp', { method: 'POST', body: JSON.stringify({ email, create_user: true }) });
  if (r.status === 429) throw new PluckError('server', 'Too many codes requested. Wait a minute and try again.');
  if (!r.ok) throw new PluckError('server', r.body.msg ?? r.body.message ?? 'Couldn’t send the code. Check the email address.');
}

export async function verifyCode(email: string, code: string): Promise<Session> {
  const r = await call('/auth/v1/verify', { method: 'POST', body: JSON.stringify({ type: 'email', email, token: code }) });
  if (!r.ok || !r.body.access_token) throw new PluckError('bad_code', 'That code didn’t work. Check it, or send a new one.');
  const session = toSession(r.body, email);
  await saveSession(session);
  return session;
}

export const signOut = () => saveSession(null);

function toSession(b: Record<string, any>, email: string): Session {
  return {
    email: b.user?.email ?? email,
    accessToken: b.access_token,
    refreshToken: b.refresh_token,
    expiresAt: Date.now() + (Number(b.expires_in) || 3600) * 1000,
  };
}

// Several callers may refresh at once (side panel and background); share one request.
let refreshing: Promise<Session | null> | null = null;
async function freshSession(): Promise<Session | null> {
  const s = await getSession();
  if (!s) return null;
  if (s.expiresAt - Date.now() > 60_000) return s;
  refreshing ??= (async () => {
    const r = await call('/auth/v1/token?grant_type=refresh_token', {
      method: 'POST',
      body: JSON.stringify({ refresh_token: s.refreshToken }),
    }).catch(() => null);
    if (r?.ok && r.body.access_token) {
      const next = toSession(r.body, s.email);
      await saveSession(next);
      return next;
    }
    if (r && r.status >= 400 && r.status < 500) await saveSession(null); // session revoked or expired
    return null;
  })().finally(() => (refreshing = null));
  return refreshing;
}

async function authed(fn: string, payload: unknown) {
  const s = await freshSession();
  if (!s) throw new PluckError('signin', 'Sign in to use Pluck AI.');
  const r = await call(`/functions/v1/${fn}`, { method: 'POST', token: s.accessToken, body: JSON.stringify(payload) });
  if (r.status === 401) {
    await saveSession(null);
    throw new PluckError('signin', 'Please sign in to Pluck again.');
  }
  return r;
}

// ---------- account and billing ----------

export async function getAccount(): Promise<AccountInfo> {
  const r = await authed('account', { action: 'me' });
  if (!r.ok) throw new PluckError('server', 'Couldn’t load your account. Try again shortly.');
  return r.body as AccountInfo;
}

export async function checkoutUrl(interval: 'month' | 'year'): Promise<string> {
  const r = await authed('account', { action: 'checkout', interval });
  if (!r.ok || !r.body.url) throw new PluckError('payments', 'Payments are unavailable right now. Try again shortly.');
  return r.body.url;
}

export async function portalUrl(): Promise<string> {
  const r = await authed('account', { action: 'portal' });
  if (!r.ok || !r.body.url) throw new PluckError('payments', 'Billing is unavailable right now. Try again shortly.');
  return r.body.url;
}

// ---------- Pluck AI placement ----------

export async function placeWithPluck(outlineText: string, snippet: string): Promise<RawDecision> {
  const r = await authed('place', { outline: outlineText, snippet });
  if (r.status === 402) {
    const plus = r.body.plan === 'plus';
    throw new PluckError(
      'limit',
      plus
        ? 'You’ve reached this month’s fair-use limit for Pluck AI.'
        : `You’ve used your ${r.body.limit} free AI placements. Upgrade or add your own key in settings.`,
      r.body,
    );
  }
  if (!r.ok || !r.body.decision) throw new PluckError('server', 'Pluck AI is unavailable right now.');
  return r.body.decision as RawDecision;
}
