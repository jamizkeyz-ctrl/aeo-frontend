-- =====================================================================
-- Secure entitlements — PulseFlow AEO
-- Applied to production 1 Dec 2026 via the Supabase SQL Editor.
--
-- This file records what was actually run, tailored to the real schema.
-- public.profiles has 8 columns and none of them are user-editable:
--   id, email, tier, audits_limit, audits_used,
--   paystack_customer_code, paystack_subscription_code, updated_at
--
-- The only writes to profiles anywhere in the codebase are the two in
-- the Paystack webhook, both through the service-role client. So client
-- UPDATE is revoked outright rather than narrowed.
--
-- Before: `authenticated has UPDATE on 8 column(s)` plus a permissive
-- "Users can update own profile" policy — any signed-in user could set
-- their own tier to 'agency' from the browser console.
-- After:  the same statement returns 42501 permission denied.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. Entitlements become server-only
-- ---------------------------------------------------------------------

revoke update on public.profiles from anon, authenticated;

-- Second layer. If UPDATE is ever re-granted — by hand, by a Supabase UI
-- action, or by following the HINT Postgres prints with the 42501 error —
-- this still refuses client-side changes to the paid columns.
create or replace function public.guard_entitlement_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- 'anon' and 'authenticated' are the roles PostgREST assumes for browser
  -- requests. Everything else (service_role, postgres, the SQL Editor)
  -- passes through, so server code and manual admin fixes still work.
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;

  if new.tier is distinct from old.tier
     or new.audits_limit is distinct from old.audits_limit
     or new.audits_used is distinct from old.audits_used
     or new.paystack_customer_code is distinct from old.paystack_customer_code
     or new.paystack_subscription_code is distinct from old.paystack_subscription_code then
    raise exception 'Entitlement columns are server-managed';
  end if;

  return new;
end;
$$;

drop trigger if exists guard_entitlements on public.profiles;
create trigger guard_entitlements
  before update on public.profiles
  for each row execute function public.guard_entitlement_columns();

-- Note: the existing "Users can update own profile" policy is now inert,
-- because the underlying grant is gone. Left in place deliberately — it is
-- harmless, and dropping it is harder to reverse than re-revoking a grant.


-- ---------------------------------------------------------------------
-- 2. A payment provisions exactly once
-- ---------------------------------------------------------------------
-- Paystack retries webhooks on timeout. Replaying charge.success used to
-- re-run the update and reset audits_used to 0, granting free credits.

create table if not exists public.processed_payments (
  reference    text primary key,
  amount       bigint,
  tier         text,
  processed_at timestamptz not null default now()
);

alter table public.processed_payments enable row level security;
-- No policies: service role only.


-- ---------------------------------------------------------------------
-- 3. Consume an audit credit atomically
-- ---------------------------------------------------------------------
-- The old check ran in React and nothing ever incremented audits_used, so
-- the free tier was unlimited in practice. One UPDATE ... RETURNING also
-- removes the read-then-write race: two concurrent audits cannot both
-- spend the last credit.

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
-- Required: revoking from PUBLIC also strips service_role's implicit
-- EXECUTE, so it has to be granted back explicitly or /api/audit breaks.
grant execute on function public.consume_audit_credit(uuid) to service_role;


-- ---------------------------------------------------------------------
-- 4. Cap anonymous audits per IP per day
-- ---------------------------------------------------------------------
-- Visitors can still try the product without an account; this stops that
-- being an uncapped bill on the OpenAI and Tavily accounts. The limit is
-- passed in from ANON_AUDITS_PER_DAY on the Vercel side.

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
grant execute on function public.consume_anon_audit_credit(text, integer) to service_role;


-- ---------------------------------------------------------------------
-- Verification (run after applying)
-- ---------------------------------------------------------------------
-- Expect no rows — the client must hold no UPDATE grant:
--   select grantee, count(*) from information_schema.column_privileges
--   where table_schema='public' and table_name='profiles'
--     and grantee in ('anon','authenticated') and privilege_type='UPDATE'
--   group by grantee;
--
-- Expect 42501 permission denied — the exploit, as a signed-in user would
-- run it. begin/rollback makes it a dry run:
--   begin;
--     set local role authenticated;
--     set local request.jwt.claims = '{"sub":"<user-id>","role":"authenticated"}';
--     update public.profiles set tier = 'agency', audits_limit = 99999
--      where id = (current_setting('request.jwt.claims')::json->>'sub')::uuid;
--   rollback;
--
-- Expect true — the legitimate server path still works:
--   begin;
--     select public.consume_audit_credit('<user-id>');
--   rollback;


-- ---------------------------------------------------------------------
-- Housekeeping, not yet applied
-- ---------------------------------------------------------------------
-- tier is character varying with no constraint, so any string is a valid
-- tier. Worth adding once you are sure no stray values exist:
--
--   select distinct tier from public.profiles;          -- check first
--   alter table public.profiles
--     add constraint profiles_tier_check
--     check (tier in ('free', 'pro', 'agency'));
--
-- Trim the anonymous counter periodically:
--   delete from public.anon_audit_usage where usage_day < current_date - 7;
