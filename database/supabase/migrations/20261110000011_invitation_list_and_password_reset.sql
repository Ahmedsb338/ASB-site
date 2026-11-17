-- 0011: scoped invitation list for the invite screen + password reset (all roles; token emailed to the real address, hash stored).
create or replace function public.rpc_list_invitations()
returns table(invitation_id uuid, kind text, full_name text, email text, staff_id text, store_id uuid, store_name text,
              area_id uuid, area_name text, status text, expires_at timestamptz, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select x.* from (
    select distinct on (i.profile_id)
      i.id, i.kind, p.full_name, p.email::text, e.staff_id::text, i.store_id, s.name,
      coalesce(i.area_id, s.area_id), a.name,
      case when i.accepted_at is not null then 'accepted' when i.revoked_at is not null then 'revoked'
           when i.expires_at <= now() then 'expired' else 'pending' end,
      i.expires_at, i.created_at
    from app_private.invitations i
    join public.profiles p on p.id = i.profile_id
    left join public.employees e on e.profile_id = p.id
    left join public.stores s on s.id = i.store_id
    left join public.areas a on a.id = coalesce(i.area_id, s.area_id)
    where app_private.caller_can_invite(app.current_profile_id(), i.kind, i.area_id, i.store_id)
    order by i.profile_id, i.created_at desc
  ) x order by x.created_at desc limit 200
$$;
revoke all on function public.rpc_list_invitations() from public, anon;
grant execute on function public.rpc_list_invitations() to authenticated;

create table app_private.password_resets (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id),
  auth_user_id uuid not null,
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index pr_one_open on app_private.password_resets(profile_id) where used_at is null;
alter table app_private.password_resets enable row level security;
revoke all on app_private.password_resets from public, anon, authenticated;

create or replace function public.svc_create_password_reset(p_identifier text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_id text := btrim(coalesce(p_identifier, '')); v_profile uuid; v_auth uuid; v_email text; v_name text; v_token text; v_exp timestamptz;
begin
  if v_id = '' then return null; end if;
  if position('@' in v_id) > 0 then
    select p.id, p.auth_user_id, p.email::text, p.full_name into v_profile, v_auth, v_email, v_name
      from public.profiles p where lower(p.email::text) = lower(v_id) and p.status = 'active' and p.auth_user_id is not null limit 1;
  else
    select p.id, p.auth_user_id, p.email::text, p.full_name into v_profile, v_auth, v_email, v_name
      from public.employees e join public.profiles p on p.id = e.profile_id
      where lower(e.staff_id::text) = lower(v_id) and e.status = 'active' and p.status = 'active' and p.auth_user_id is not null limit 1;
    if v_profile is null then
      select p.id, p.auth_user_id, p.email::text, p.full_name into v_profile, v_auth, v_email, v_name
        from app_private.store_login_identities i join public.stores s on s.id = i.store_id join public.profiles p on p.id = i.profile_id
        where lower(s.store_code::text) = lower(v_id) and i.revoked_at is null and s.status = 'active' and p.status = 'active' and p.auth_user_id is not null limit 1;
    end if;
  end if;
  if v_profile is null then return null; end if;
  update app_private.password_resets set used_at = now() where profile_id = v_profile and used_at is null;
  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  v_exp := now() + interval '1 hour';
  insert into app_private.password_resets(profile_id, auth_user_id, token_hash, expires_at)
    values (v_profile, v_auth, encode(extensions.digest(v_token, 'sha256'), 'hex'), v_exp);
  perform app_private.write_audit_as(v_profile, 'password.reset_requested', 'profile', v_profile::text, '{}'::jsonb);
  return jsonb_build_object('token', v_token, 'email', v_email, 'full_name', v_name);
end $$;

create or replace function public.svc_claim_password_reset(p_token text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_auth uuid; v_profile uuid;
begin
  update app_private.password_resets r set used_at = now()
   where r.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex') and r.used_at is null and r.expires_at > now()
     and exists (select 1 from public.profiles p where p.id = r.profile_id and p.status = 'active')
   returning r.auth_user_id, r.profile_id into v_auth, v_profile;
  if v_auth is null then return null; end if;
  perform app_private.write_audit_as(v_profile, 'password.reset_completed', 'profile', v_profile::text, '{}'::jsonb);
  return v_auth;
end $$;

create or replace function public.svc_unclaim_password_reset(p_token text) returns void
language sql security definer set search_path = '' as $$
  update app_private.password_resets set used_at = null
   where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex') and used_at is not null and expires_at > now()
$$;
create or replace function public.svc_revoke_user_sessions(p_auth_user_id uuid) returns void
language sql security definer set search_path = '' as $$ delete from auth.sessions where user_id = p_auth_user_id $$;

revoke all on function public.svc_create_password_reset(text), public.svc_claim_password_reset(text),
  public.svc_unclaim_password_reset(text), public.svc_revoke_user_sessions(uuid) from public, anon, authenticated;
grant execute on function public.svc_create_password_reset(text), public.svc_claim_password_reset(text),
  public.svc_unclaim_password_reset(text), public.svc_revoke_user_sessions(uuid) to service_role;
