import { db, json, verifyWebhook } from '../_shared/server.ts';

// Dodo Payments calls this whenever a subscription changes (started, renewed, cancelled,
// payment failed...). We keep the user's plan in step with it. Deployed without Supabase's
// login check (Dodo has no user token); the webhook signature proves the call is from Dodo.

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const raw = await req.text();
  const delivery = await verifyWebhook(req, raw);
  if (!delivery) return json({ error: 'bad_signature' }, 401);

  // Dodo retries deliveries; handle each one once.
  const { error: dup } = await db().from('webhook_events').insert({ id: delivery.id });
  if (dup) {
    if (dup.code === '23505') return json({ ok: true, duplicate: true });
    console.error(dup);
    return json({ error: 'server' }, 500);
  }

  try {
    const event = JSON.parse(raw);
    if (typeof event.type === 'string' && event.type.startsWith('subscription.')) await applySubscription(event);
    return json({ ok: true });
  } catch (e) {
    console.error('webhook failed', e);
    await db().from('webhook_events').delete().eq('id', delivery.id); // let Dodo retry
    return json({ error: 'server' }, 500);
  }
});

async function applySubscription(event: { type: string; timestamp?: string; data: Record<string, any> }) {
  const d = event.data;
  const customerId: string | undefined = d.customer?.customer_id;
  const email: string | undefined = d.customer?.email;
  const userId: string | undefined = d.metadata?.user_id;

  // Find the Pluck account: the id we attached at checkout, else the Dodo customer, else the email.
  let q = db().from('accounts').select('user_id, last_event_at');
  if (userId) q = q.eq('user_id', userId);
  else if (customerId) q = q.eq('customer_id', customerId);
  else if (email) q = q.ilike('email', email);
  else throw new Error('subscription event without user, customer or email');
  const { data: rows, error } = await q.limit(1);
  if (error) throw error;
  const account = rows?.[0];
  if (!account) {
    console.warn('No Pluck account for subscription', d.subscription_id);
    return; // nothing to update; acknowledge so Dodo stops retrying
  }

  const at = event.timestamp ? new Date(event.timestamp) : new Date();
  if (account.last_event_at && new Date(account.last_event_at) > at) return; // an older event arrived late

  const { error: upd } = await db()
    .from('accounts')
    .update({
      customer_id: customerId ?? undefined,
      subscription_id: d.subscription_id ?? undefined,
      sub_status: d.status ?? statusFromType(event.type),
      product_id: d.product_id ?? undefined,
      period_end: d.next_billing_date ?? undefined,
      last_event_at: at.toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq('user_id', account.user_id);
  if (upd) throw upd;
}

function statusFromType(type: string) {
  const s = type.slice('subscription.'.length);
  return s === 'renewed' || s === 'unpaused' || s === 'plan_changed' || s === 'updated' ? 'active' : s;
}
