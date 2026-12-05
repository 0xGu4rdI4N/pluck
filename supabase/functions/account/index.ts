import { db, dodo, env, FREE_PLACEMENTS, json, MONTHLY_PLACEMENTS, currentUser, preflight } from '../_shared/server.ts';

// Account actions for the signed-in user:
//   { action: "me" }                            -> plan and usage
//   { action: "checkout", interval: "month"|"year" } -> Dodo checkout URL for Pluck Plus
//   { action: "portal" }                        -> Dodo customer-portal URL (cancel, change card, invoices)

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== 'POST') return json({ error: 'method' }, 405);

  const user = await currentUser(req);
  if (!user) return json({ error: 'signin' }, 401);
  const body = await req.json().catch(() => ({}));

  // Make sure the row exists so usage starts at 0.
  await db().from('accounts').upsert({ user_id: user.id, email: user.email }, { onConflict: 'user_id', ignoreDuplicates: true });
  const { data: a, error } = await db().from('accounts').select('*').eq('user_id', user.id).single();
  if (error || !a) return json({ error: 'server' }, 500);

  if (body.action === 'me') {
    // Same rule as public.is_plus in the database.
    const plus =
      a.sub_status === 'active' || (a.sub_status === 'cancelled' && !!a.period_end && new Date(a.period_end) > new Date());
    const month = new Date().toISOString().slice(0, 7);
    return json({
      email: user.email,
      plan: plus ? 'plus' : 'free',
      status: a.sub_status,
      periodEnd: a.period_end,
      freeUsed: a.free_used,
      freeLimit: FREE_PLACEMENTS,
      monthUsed: a.month === month ? a.month_used : 0,
      monthLimit: MONTHLY_PLACEMENTS,
      canManage: !!a.customer_id,
    });
  }

  if (body.action === 'checkout') {
    const product = body.interval === 'year' ? env('DODO_PRODUCT_YEARLY') : env('DODO_PRODUCT_MONTHLY');
    try {
      const session = await dodo('/checkouts', {
        product_cart: [{ product_id: product, quantity: 1 }],
        customer: a.customer_id ? { customer_id: a.customer_id } : { email: user.email },
        metadata: { user_id: user.id },
        return_url: env('CHECKOUT_RETURN_URL'),
      });
      return json({ url: session.checkout_url });
    } catch (e) {
      console.error(e);
      return json({ error: 'payments_unavailable' }, 502);
    }
  }

  if (body.action === 'portal') {
    if (!a.customer_id) return json({ error: 'no_subscription' }, 404);
    try {
      const portal = await dodo(`/customers/${encodeURIComponent(a.customer_id)}/customer-portal/session`);
      return json({ url: portal.link });
    } catch (e) {
      console.error(e);
      return json({ error: 'payments_unavailable' }, 502);
    }
  }

  return json({ error: 'bad_request' }, 400);
});
