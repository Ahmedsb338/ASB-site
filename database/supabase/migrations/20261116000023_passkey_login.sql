-- 0023: optional passkey LOGIN (sign in with an already-registered passkey, no password).
-- STATUS: PREPARED LOCALLY. NOT APPLIED. NOT EXECUTED (no Postgres in the authoring sandbox). REQUIRES YOUR EXPLICIT APPROVAL together with the new Edge Function `passkey-login`.
-- Additive only: a new challenge table and four service-role-only functions. Existing passkey tables, attendance passkey flow and password login are untouched.
-- Security model: the server (Edge Function) verifies the WebAuthn assertion (signature, origin, RP ID, user verification REQUIRED, signature counter) against the stored public key,
--   challenges are random, single-use and expire after 2 minutes, a credential must be un-revoked and its profile active with an active role, and only then is a session created server-side.
--   The client can never choose who it becomes: the user is derived from the stored credential.
-- Rollback: drop the four functions and the table app_private.passkey_login_challenges.
create table app_private.passkey_login_challenges (
  id uuid primary key default gen_random_uuid(),
  challenge text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz
);
create index passkey_login_challenges_expires_idx on app_private.passkey_login_challenges(expires_at);
alter table app_private.passkey_login_challenges enable row level security;
revoke all on app_private.passkey_login_challenges from public, anon, authenticated;

create or replace function public.svc_create_login_challenge(p_challenge text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  if p_challenge is null or char_length(p_challenge) < 16 or char_length(p_challenge) > 512 then raise exception 'invalid challenge' using errcode = '22023'; end if;
  delete from app_private.passkey_login_challenges where expires_at < now() - interval '1 day';
  insert into app_private.passkey_login_challenges(challenge, expires_at) values (p_challenge, now() + interval '2 minutes') returning id into v;
  return v;
end $$;

create or replace function public.svc_get_login_challenge(p_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select c.challenge from app_private.passkey_login_challenges c where c.id = p_id and c.used_at is null and c.expires_at > now()
$$;

create or replace function public.svc_consume_login_challenge(p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  update app_private.passkey_login_challenges set used_at = now() where id = p_id and used_at is null and expires_at > now();
  get diagnostics n = row_count; return n = 1;
end $$;

-- Returns the credential and its owner ONLY if the credential is not revoked, the profile is active and has an active role. Otherwise NULL (callers answer a generic failure).
create or replace function public.svc_get_passkey_for_login(p_credential_id text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('profile_id', c.profile_id, 'auth_user_id', p.auth_user_id, 'credential_id', c.credential_id, 'public_key', c.public_key, 'counter', c.counter, 'transports', c.transports)
  from app_private.passkey_credentials c join public.profiles p on p.id = c.profile_id
  where c.credential_id = p_credential_id and c.revoked_at is null and p.status = 'active' and p.auth_user_id is not null
    and exists (select 1 from public.role_assignments r where r.profile_id = p.id and r.revoked_at is null)
$$;
revoke all on function public.svc_create_login_challenge(text), public.svc_get_login_challenge(uuid), public.svc_consume_login_challenge(uuid), public.svc_get_passkey_for_login(text) from public, anon, authenticated;
grant execute on function public.svc_create_login_challenge(text), public.svc_get_login_challenge(uuid), public.svc_consume_login_challenge(uuid), public.svc_get_passkey_for_login(text) to service_role;
