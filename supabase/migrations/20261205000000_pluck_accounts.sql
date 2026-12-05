-- Pluck accounts: free allowance, monthly usage and subscription state, one row per user.
-- Only the server (service role) reads or writes these tables; users never query them directly.

create table public.accounts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text,
  free_used integer not null default 0,
  month text not null default to_char(now() at time zone 'utc', 'YYYY-MM'),
  month_used integer not null default 0,
  customer_id text,
  subscription_id text,
  sub_status text,           -- Dodo subscription status: active, on_hold, cancelled, failed, expired, ...
  product_id text,
  period_end timestamptz,    -- next billing date; a cancelled plan keeps working until then
  last_event_at timestamptz, -- newest webhook applied, so late or repeated events can't undo newer ones
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index accounts_customer_id_idx on public.accounts (customer_id);
create index accounts_email_idx on public.accounts (lower(email));
alter table public.accounts enable row level security;

-- Webhook deliveries already handled (Dodo retries; each delivery has a unique id).
create table public.webhook_events (
  id text primary key,
  received_at timestamptz not null default now()
);
alter table public.webhook_events enable row level security;

create function public.is_plus(a public.accounts) returns boolean
language sql stable as $$
  select coalesce(a.sub_status = 'active', false)
      or coalesce(a.sub_status = 'cancelled' and a.period_end > now(), false)
$$;

-- Atomically check the allowance and count one placement. Returns the plan and usage after counting.
create function public.reserve_placement(p_user uuid, p_email text, p_free integer, p_monthly integer)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  a accounts;
  m text := to_char(now() at time zone 'utc', 'YYYY-MM');
  plus boolean;
begin
  insert into accounts (user_id, email) values (p_user, p_email) on conflict (user_id) do nothing;
  select * into a from accounts where user_id = p_user for update;
  if a.month <> m then
    a.month := m;
    a.month_used := 0;
  end if;
  plus := is_plus(a);
  if plus and a.month_used >= p_monthly then
    return jsonb_build_object('allowed', false, 'plan', 'plus', 'used', a.month_used, 'limit', p_monthly);
  elsif not plus and a.free_used >= p_free then
    return jsonb_build_object('allowed', false, 'plan', 'free', 'used', a.free_used, 'limit', p_free);
  end if;
  if plus then a.month_used := a.month_used + 1; else a.free_used := a.free_used + 1; end if;
  update accounts
     set month = a.month, month_used = a.month_used, free_used = a.free_used, updated_at = now()
   where user_id = p_user;
  return jsonb_build_object(
    'allowed', true,
    'plan', case when plus then 'plus' else 'free' end,
    'used', case when plus then a.month_used else a.free_used end,
    'limit', case when plus then p_monthly else p_free end);
end $$;

-- Give back a placement that was counted but failed (e.g. the AI provider was down).
create function public.refund_placement(p_user uuid, p_plan text)
returns void
language sql security definer set search_path = public as $$
  update accounts
     set free_used = case when p_plan = 'free' then greatest(free_used - 1, 0) else free_used end,
         month_used = case when p_plan = 'plus' then greatest(month_used - 1, 0) else month_used end,
         updated_at = now()
   where user_id = p_user
$$;

revoke all on function public.reserve_placement(uuid, text, integer, integer) from public, anon, authenticated;
revoke all on function public.refund_placement(uuid, text) from public, anon, authenticated;
revoke all on function public.is_plus(public.accounts) from public, anon, authenticated;
grant execute on function public.reserve_placement(uuid, text, integer, integer) to service_role;
grant execute on function public.refund_placement(uuid, text) to service_role;
grant execute on function public.is_plus(public.accounts) to service_role;
