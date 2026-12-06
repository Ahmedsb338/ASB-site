-- 0029: Secure PIN (server-side verified step-up credential).
-- STATUS: PREPARED LOCALLY. NOT APPLIED. NOT EXECUTED (no Postgres in the authoring sandbox). REQUIRES YOUR EXPLICIT APPROVAL.
-- Depends on: 0001 (pgcrypto in schema "extensions"), 0003/0009 (app_private.write_audit_as), 0008 (svc_rate_limit_hit used by the Edge Function).
-- Design
--  * The PIN is NOT a login method and creates no login identity. Supabase Auth stays the credential authority. The PIN is a second, server-verified factor for an ALREADY signed-in user
--    (used by the pin-api Edge Function for "change PIN" and available as a verify step-up).
--  * Only a bcrypt hash (pgcrypto crypt/gen_salt('bf', 10)) is stored, in a private table no client role can read. The client never sends or receives a hash.
--  * Lockout is enforced in the database: 5 consecutive failures lock verification for 15 minutes (counter resets on success). Locked attempts do not change the counter.
--  * PIN policy: exactly 6 digits, not all the same digit, not a straight ascending or descending run. (The project defined no PIN format: OWNER TO CONFIRM.)
--  * All functions are service_role only (called by the pin-api Edge Function after it authenticates the caller's JWT and maps it to the caller's own profile id), so a user can never
--    address another user's PIN: the profile id is derived server-side, never taken from the request.
--  * Single-company schema (no company_id): isolation is per profile. There is no cross-tenant dimension to test beyond cross-profile.
-- Rollback: drop the functions and table app_private.user_pins.

create table app_private.user_pins (
  profile_id uuid primary key references public.profiles(id),
  pin_hash text not null,
  failed_attempts integer not null default 0 check (failed_attempts >= 0),
  locked_until timestamptz,
  set_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table app_private.user_pins enable row level security;
revoke all on app_private.user_pins from public, anon, authenticated;

create or replace function app_private.pin_format_ok(p text) returns boolean
language plpgsql immutable set search_path = '' as $$
declare i int; asc_run boolean := true; desc_run boolean := true; d int; prev int;
begin
  if p is null or p !~ '^[0-9]{6}$' then return false; end if;
  if p ~ '^(.)\1{5}$' then return false; end if;
  for i in 2..6 loop
    d := substr(p, i, 1)::int; prev := substr(p, i - 1, 1)::int;
    if d <> (prev + 1) % 10 then asc_run := false; end if;
    if d <> (prev + 9) % 10 then desc_run := false; end if;
  end loop;
  return not (asc_run or desc_run);
end $$;

-- Returns 'OK' | 'INVALID' | 'LOCKED' | 'NO_PIN'. Updates the failed-attempt counter / lock atomically (row lock).
create or replace function app_private.pin_check(p_profile uuid, p_pin text) returns text
language plpgsql security definer set search_path = '' as $$
declare r app_private.user_pins%rowtype;
begin
  select * into r from app_private.user_pins where profile_id = p_profile for update;
  if not found then return 'NO_PIN'; end if;
  if r.locked_until is not null and r.locked_until > now() then return 'LOCKED'; end if;
  if p_pin is not null and extensions.crypt(p_pin, r.pin_hash) = r.pin_hash then
    update app_private.user_pins set failed_attempts = 0, locked_until = null where profile_id = p_profile;
    return 'OK';
  end if;
  if r.failed_attempts + 1 >= 5 then
    update app_private.user_pins set failed_attempts = 0, locked_until = now() + interval '15 minutes' where profile_id = p_profile;
    perform app_private.write_audit_as(p_profile, 'pin.locked', 'profile', p_profile::text, '{}'::jsonb);
    return 'LOCKED';
  end if;
  update app_private.user_pins set failed_attempts = r.failed_attempts + 1 where profile_id = p_profile;
  return 'INVALID';
end $$;

create or replace function public.svc_pin_status(p_profile uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('has_pin', exists (select 1 from app_private.user_pins where profile_id = p_profile),
    'locked_until', (select case when locked_until > now() then locked_until end from app_private.user_pins where profile_id = p_profile)) $$;

-- First-time setup (the Edge Function requires a fresh password re-authentication before calling this).
create or replace function public.svc_pin_set(p_profile uuid, p_pin text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.profiles p where p.id = p_profile and p.status = 'active') then return jsonb_build_object('ok', false, 'code', 'FORBIDDEN'); end if;
  if not app_private.pin_format_ok(p_pin) then return jsonb_build_object('ok', false, 'code', 'PIN_WEAK'); end if;
  if exists (select 1 from app_private.user_pins where profile_id = p_profile) then return jsonb_build_object('ok', false, 'code', 'PIN_EXISTS'); end if;
  insert into app_private.user_pins(profile_id, pin_hash) values (p_profile, extensions.crypt(p_pin, extensions.gen_salt('bf', 10)));
  perform app_private.write_audit_as(p_profile, 'pin.set', 'profile', p_profile::text, '{}'::jsonb);
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.svc_pin_verify(p_profile uuid, p_pin text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c text;
begin
  c := app_private.pin_check(p_profile, p_pin);
  return jsonb_build_object('ok', c = 'OK', 'code', case when c = 'OK' then null else c end,
    'locked_until', (select case when locked_until > now() then locked_until end from app_private.user_pins where profile_id = p_profile));
end $$;

-- Change: requires the CURRENT PIN (subject to the same lockout).
create or replace function public.svc_pin_change(p_profile uuid, p_current text, p_new text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c text;
begin
  c := app_private.pin_check(p_profile, p_current);
  if c <> 'OK' then return jsonb_build_object('ok', false, 'code', c); end if;
  if not app_private.pin_format_ok(p_new) then return jsonb_build_object('ok', false, 'code', 'PIN_WEAK'); end if;
  if p_new = p_current then return jsonb_build_object('ok', false, 'code', 'PIN_SAME'); end if;
  update app_private.user_pins set pin_hash = extensions.crypt(p_new, extensions.gen_salt('bf', 10)), updated_at = now() where profile_id = p_profile;
  perform app_private.write_audit_as(p_profile, 'pin.changed', 'profile', p_profile::text, '{}'::jsonb);
  return jsonb_build_object('ok', true);
end $$;

-- Forgotten PIN: replaces the PIN and clears any lock. The Edge Function calls this ONLY after the caller re-authenticated with the account password (server-verified through Supabase Auth).
create or replace function public.svc_pin_reset(p_profile uuid, p_new text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.profiles p where p.id = p_profile and p.status = 'active') then return jsonb_build_object('ok', false, 'code', 'FORBIDDEN'); end if;
  if not app_private.pin_format_ok(p_new) then return jsonb_build_object('ok', false, 'code', 'PIN_WEAK'); end if;
  insert into app_private.user_pins(profile_id, pin_hash) values (p_profile, extensions.crypt(p_new, extensions.gen_salt('bf', 10)))
  on conflict (profile_id) do update set pin_hash = excluded.pin_hash, failed_attempts = 0, locked_until = null, updated_at = now();
  perform app_private.write_audit_as(p_profile, 'pin.reset', 'profile', p_profile::text, '{}'::jsonb);
  return jsonb_build_object('ok', true);
end $$;

revoke all on function app_private.pin_format_ok(text), app_private.pin_check(uuid, text) from public, anon, authenticated;
revoke all on function public.svc_pin_status(uuid), public.svc_pin_set(uuid, text), public.svc_pin_verify(uuid, text), public.svc_pin_change(uuid, text, text), public.svc_pin_reset(uuid, text) from public, anon, authenticated;
grant execute on function public.svc_pin_status(uuid), public.svc_pin_set(uuid, text), public.svc_pin_verify(uuid, text), public.svc_pin_change(uuid, text, text), public.svc_pin_reset(uuid, text) to service_role;
