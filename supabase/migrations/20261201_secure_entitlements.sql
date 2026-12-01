-- =====================================================================
-- Secure entitlements
-- Run in the Supabase SQL editor. Safe to re-run.
--
-- Closes the two holes that let a signed-in user grant themselves a paid
-- plan, and adds the server-side counters the /api/audit route needs.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. Stop the browser writing its own entitlements
-- ---------------------------------------------------------------------
-- PricingModal.tsx used to update profiles.tier from the client with the
-- anon key. Anyone could run the same statement in DevTools. Columns that
-- decide what a user has paid for are now writable only by the service
-- role, which exists solely on the server.

-- Look at what you have before changing it:
--   select policyname, cmd, roles, qual, with_check
--   from pg_policies where tablename = 'profiles';

revoke update on public.profiles from authenticated, anon;

-- Give back only the columns a user legitimately edits. Adjust this list to
-- match your table; anything omitted becomes read-only to the client.
grant update (full_name, avatar_url, updated_at)
  on public.profiles to authenticated;

-- Belt and braces: even if a permissive UPDATE policy is added later, this
-- trigger refuses client-side changes to the paid columns.
create or replace function public.guard_entitlement_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.role() = 'service_role' then
    return new;
  end if;

  if new.tier is distinct from old.tier
     or new.audits_limit is distinct from old.audits_limit
     or new.audits_used is distinct from old.audits_used then
    raise exception 'Entitlement columns are server-managed';
  end if;

  return new;
end;
$$;

drop trigger if exists guard_entitlements on public.profiles;
create trigger guard_entitlements
  before update on public.profiles
  for each row execute function public.guard_entitlement_columns();


-- ---------------------------------------------------------------------
-- 2. Make a payment provision exactly once
-- ---------------------------------------------------------------------
-- Paystack retries webhooks. Replaying charge.success used to re-run the
-- update and reset audits_used to 0, which handed out free credits.

create table if not exists public.processed_payments (
  reference    text primary key,
  amount       bigint,
  tier         text,
  processed_at timestamptz not null default now()
);

alter table public.processed_payments enable row level security;
-- No policies: service role only. The browser has no business here.


-- ---------------------------------------------------------------------
-- 3. Consume an audit credit atomically
-- ---------------------------------------------------------------------
-- The old check ran in React and nothing ever incremented audits_used, so
-- the free tier was unlimited. Doing it as one UPDATE ... RETURNING also
-- removes the read-then-write race: two concurrent audits cannot both spend
-- the last credit.

create or replace function public.consume_audit_credit(p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_updated uuid;
begin
  update public.profiles
     set audits_used = coalesce(audits_used, 0) + 1,
         updated_at  = now()
   where id = p_user_id
     and (
       coalesce(tier, 'free') <> 'free'
       or coalesce(audits_used, 0) < coalesce(audits_limit, 3)
     )
  returning id into v_updated;

  return v_updated is not null;
end;
$$;

revoke all on function public.consume_audit_credit(uuid) from public, anon, authenticated;


-- ---------------------------------------------------------------------
-- 4. Cap anonymous audits per IP per day
-- ---------------------------------------------------------------------
-- Visitors can still try the product without an account; this stops that
-- being an uncapped bill on the OpenAI and Tavily accounts.

create table if not exists public.anon_audit_usage (
  ip        text not null,
  usage_day date not null default current_date,
  used      integer not null default 0,
  primary key (ip, usage_day)
);

alter table public.anon_audit_usage enable row level security;
-- No policies: service role only.

create or replace function public.consume_anon_audit_credit(
  p_ip          text,
  p_daily_limit integer
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_used integer;
begin
  insert into public.anon_audit_usage (ip, usage_day, used)
       values (p_ip, current_date, 1)
  on conflict (ip, usage_day) do update
          set used = public.anon_audit_usage.used + 1
        where public.anon_audit_usage.used < p_daily_limit
    returning used into v_used;

  return v_used is not null;
end;
$$;

revoke all on function public.consume_anon_audit_credit(text, integer) from public, anon, authenticated;

-- Housekeeping: drop rows older than a week.
-- delete from public.anon_audit_usage where usage_day < current_date - 7;
