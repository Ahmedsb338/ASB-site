-- 0009: invitation lifecycle (area manager / store manager / employee), manager replacement at acceptance.
-- Tokens: 32 random bytes, only the SHA-256 hash is stored; 72h expiry; single use; one open invitation per profile,
-- one open store-manager invitation per store. All functions are service_role-only; authorization is decided inside the DB.
alter table public.profiles add column manager_code extensions.citext unique
  check (manager_code is null or manager_code::text ~ '^[A-Za-z0-9_-]{2,32}$');

create table app_private.invitations (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('area_manager','store_manager','employee')),
  profile_id uuid not null references public.profiles(id),
  area_id uuid references public.areas(id),
  store_id uuid references public.stores(id),
  token_hash text not null unique,
  expires_at timestamptz not null,
  accepted_at timestamptz, revoked_at timestamptz,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  check ((kind = 'area_manager' and area_id is not null and store_id is null)
      or (kind <> 'area_manager' and store_id is not null and area_id is null))
);
create unique index invitations_one_open_per_profile on app_private.invitations(profile_id) where accepted_at is null and revoked_at is null;
create unique index invitations_one_open_store_manager on app_private.invitations(store_id) where kind = 'store_manager' and accepted_at is null and revoked_at is null;
alter table app_private.invitations enable row level security;
revoke all on app_private.invitations from public, anon, authenticated;

create or replace function app_private.write_audit_as(p_actor uuid, p_action text, p_entity_type text, p_entity_id text, p_details jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.audit_logs(actor_profile_id, actor_auth_uid, action, entity_type, entity_id, details)
  values (p_actor, (select p.auth_user_id from public.profiles p where p.id = p_actor), p_action, p_entity_type, p_entity_id, coalesce(p_details,'{}'::jsonb)) $$;

create or replace function app_private.caller_profile(p_auth uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select p.id from public.profiles p where p.auth_user_id = p_auth and p.status = 'active' limit 1 $$;

create or replace function app_private.caller_can_invite(p_caller uuid, p_kind text, p_area uuid, p_store uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when exists (select 1 from public.role_assignments r where r.profile_id = p_caller and r.role = 'master' and r.revoked_at is null) then true
    when p_kind = 'area_manager' then false
    when p_kind = 'store_manager' then exists (select 1 from public.role_assignments r join public.stores s on s.area_id = r.area_id
        where r.profile_id = p_caller and r.role = 'area_manager' and r.revoked_at is null and s.id = p_store)
    when p_kind = 'employee' then
        exists (select 1 from public.role_assignments r join public.stores s on s.area_id = r.area_id
          where r.profile_id = p_caller and r.role = 'area_manager' and r.revoked_at is null and s.id = p_store)
        or exists (select 1 from public.role_assignments r where r.profile_id = p_caller and r.role = 'store_manager'
          and r.store_id = p_store and r.revoked_at is null)
    else false end $$;

create or replace function public.svc_create_invitation(p_caller_auth uuid, p_kind text, p_data jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_caller uuid; v_area uuid; v_store uuid; v_profile uuid; v_token text; v_inv uuid; v_exp timestamptz;
        v_name text; v_email text; v_staff text;
begin
  v_caller := app_private.caller_profile(p_caller_auth);
  if v_caller is null then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_kind not in ('area_manager','store_manager','employee') then raise exception 'invalid kind' using errcode = '22023'; end if;
  v_name  := btrim(p_data->>'full_name');
  v_email := lower(btrim(p_data->>'email'));
  v_area  := nullif(p_data->>'area_id','')::uuid;
  v_store := nullif(p_data->>'store_id','')::uuid;
  if v_email is null or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then raise exception 'invalid email' using errcode = '22023'; end if;
  if p_kind = 'area_manager' then v_store := null; else v_area := null; end if;
  if not app_private.caller_can_invite(v_caller, p_kind, v_area, v_store) then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_kind = 'area_manager' then
    if not exists (select 1 from public.areas a where a.id = v_area and a.status = 'active') then raise exception 'invalid area' using errcode = '22023'; end if;
  else
    if not exists (select 1 from public.stores s where s.id = v_store and s.status = 'active') then raise exception 'invalid store' using errcode = '22023'; end if;
    v_staff := btrim(p_data->>'staff_id');
    if v_staff is null or v_staff = '' then raise exception 'staff_id required' using errcode = '22023'; end if;
  end if;
  insert into public.profiles(full_name, display_name, email, phone, language, status, manager_code)
  values (v_name, nullif(btrim(p_data->>'display_name'),''), v_email, nullif(btrim(p_data->>'phone'),''),
          coalesce(nullif(p_data->>'language',''),'ar'), 'invited',
          case when p_kind = 'area_manager' then nullif(btrim(p_data->>'manager_code'),'') end)
  returning id into v_profile;
  if p_kind <> 'area_manager' then
    insert into public.employees(profile_id, staff_id, store_id) values (v_profile, v_staff, v_store);
  end if;
  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  v_exp := now() + interval '72 hours';
  insert into app_private.invitations(kind, profile_id, area_id, store_id, token_hash, expires_at, created_by)
  values (p_kind, v_profile, v_area, v_store, encode(extensions.digest(v_token, 'sha256'), 'hex'), v_exp, v_caller)
  returning id into v_inv;
  perform app_private.write_audit_as(v_caller, 'invitation.create', 'profile', v_profile::text,
    jsonb_build_object('kind', p_kind, 'area_id', v_area, 'store_id', v_store, 'invitation_id', v_inv));
  return jsonb_build_object('invitation_id', v_inv, 'token', v_token, 'email', v_email, 'full_name', v_name, 'kind', p_kind, 'expires_at', v_exp);
end $$;

create or replace function public.svc_reissue_invitation(p_caller_auth uuid, p_invitation_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_caller uuid; inv app_private.invitations%rowtype; v_token text; v_new uuid; v_exp timestamptz; v_email text; v_name text;
begin
  v_caller := app_private.caller_profile(p_caller_auth);
  if v_caller is null then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into inv from app_private.invitations i where i.id = p_invitation_id and i.accepted_at is null for update;
  if not found then raise exception 'invitation not found' using errcode = '22023'; end if;
  if not app_private.caller_can_invite(v_caller, inv.kind, inv.area_id, inv.store_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  update app_private.invitations set revoked_at = coalesce(revoked_at, now()) where id = inv.id;
  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  v_exp := now() + interval '72 hours';
  insert into app_private.invitations(kind, profile_id, area_id, store_id, token_hash, expires_at, created_by)
  values (inv.kind, inv.profile_id, inv.area_id, inv.store_id, encode(extensions.digest(v_token,'sha256'),'hex'), v_exp, v_caller)
  returning id into v_new;
  select p.email::text, p.full_name into v_email, v_name from public.profiles p where p.id = inv.profile_id;
  perform app_private.write_audit_as(v_caller, 'invitation.reissue', 'profile', inv.profile_id::text, jsonb_build_object('old', inv.id, 'new', v_new));
  return jsonb_build_object('invitation_id', v_new, 'token', v_token, 'email', v_email, 'full_name', v_name, 'kind', inv.kind, 'expires_at', v_exp);
end $$;

create or replace function public.svc_revoke_invitation(p_caller_auth uuid, p_invitation_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_caller uuid; inv app_private.invitations%rowtype;
begin
  v_caller := app_private.caller_profile(p_caller_auth);
  if v_caller is null then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into inv from app_private.invitations i where i.id = p_invitation_id and i.accepted_at is null and i.revoked_at is null for update;
  if not found then raise exception 'invitation not found' using errcode = '22023'; end if;
  if not app_private.caller_can_invite(v_caller, inv.kind, inv.area_id, inv.store_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  update app_private.invitations set revoked_at = now() where id = inv.id;
  update public.profiles set status = 'deactivated' where id = inv.profile_id and auth_user_id is null;
  update public.employees set status = 'inactive' where profile_id = inv.profile_id;
  perform app_private.write_audit_as(v_caller, 'invitation.revoke', 'profile', inv.profile_id::text, jsonb_build_object('invitation_id', inv.id));
end $$;

create or replace function public.svc_peek_invitation(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('kind', i.kind, 'profile_id', i.profile_id, 'store_id', i.store_id, 'email', p.email::text)
  from app_private.invitations i join public.profiles p on p.id = i.profile_id
  where i.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
    and i.accepted_at is null and i.revoked_at is null and i.expires_at > now() and p.status = 'invited' $$;

create or replace function public.svc_complete_invitation(p_token text, p_auth_user_id uuid, p_synthetic_email text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare inv app_private.invitations%rowtype; v_old_profile uuid; v_old_auth uuid; v_emp uuid; v_switch timestamptz;
begin
  select * into inv from app_private.invitations i
   where i.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
     and i.accepted_at is null and i.revoked_at is null and i.expires_at > now() for update;
  if not found then return jsonb_build_object('ok', false); end if;
  update public.profiles set auth_user_id = p_auth_user_id, status = 'active' where id = inv.profile_id and status = 'invited';
  if not found then return jsonb_build_object('ok', false); end if;
  update app_private.invitations set accepted_at = now() where id = inv.id;
  if inv.kind = 'area_manager' then
    insert into public.role_assignments(profile_id, role, area_id) values (inv.profile_id, 'area_manager', inv.area_id);
  elsif inv.kind = 'employee' then
    insert into public.role_assignments(profile_id, role) values (inv.profile_id, 'employee');
  else
    if p_synthetic_email is null then raise exception 'synthetic identity required' using errcode = '22023'; end if;
    select ra.profile_id into v_old_profile from public.role_assignments ra
     where ra.role = 'store_manager' and ra.store_id = inv.store_id and ra.revoked_at is null for update;
    select greatest(clock_timestamp(), a.starts_at + interval '1 microsecond') into v_switch
      from public.store_manager_assignments a where a.store_id = inv.store_id and a.ends_at is null;
    v_switch := coalesce(v_switch, clock_timestamp());
    if v_old_profile is not null then
      update public.role_assignments set revoked_at = now() where role = 'store_manager' and store_id = inv.store_id and revoked_at is null;
      update public.store_manager_assignments set ends_at = v_switch, ended_reason = 'replaced' where store_id = inv.store_id and ends_at is null;
      update app_private.store_login_identities set revoked_at = now() where store_id = inv.store_id and revoked_at is null returning auth_user_id into v_old_auth;
      update public.profiles set status = 'deactivated' where id = v_old_profile;
      update public.employees set status = 'inactive' where profile_id = v_old_profile;
    end if;
    select e.id into v_emp from public.employees e where e.profile_id = inv.profile_id;
    insert into public.role_assignments(profile_id, role, store_id) values (inv.profile_id, 'store_manager', inv.store_id);
    insert into public.store_manager_assignments(store_id, profile_id, employee_id, starts_at) values (inv.store_id, inv.profile_id, v_emp, v_switch);
    insert into app_private.store_login_identities(store_id, profile_id, auth_user_id, synthetic_email)
      values (inv.store_id, inv.profile_id, p_auth_user_id, p_synthetic_email);
  end if;
  perform app_private.write_audit_as(inv.profile_id, 'invitation.accept', 'profile', inv.profile_id::text,
    jsonb_build_object('kind', inv.kind, 'store_id', inv.store_id, 'area_id', inv.area_id, 'replaced_profile_id', v_old_profile));
  return jsonb_build_object('ok', true, 'kind', inv.kind, 'replaced_auth_user_id', v_old_auth);
end $$;

revoke all on function app_private.write_audit_as(uuid,text,text,text,jsonb), app_private.caller_profile(uuid), app_private.caller_can_invite(uuid,text,uuid,uuid) from public, anon, authenticated;
revoke all on function public.svc_create_invitation(uuid,text,jsonb), public.svc_reissue_invitation(uuid,uuid), public.svc_revoke_invitation(uuid,uuid),
  public.svc_peek_invitation(text), public.svc_complete_invitation(text,uuid,text) from public, anon, authenticated;
grant execute on function public.svc_create_invitation(uuid,text,jsonb), public.svc_reissue_invitation(uuid,uuid), public.svc_revoke_invitation(uuid,uuid),
  public.svc_peek_invitation(text), public.svc_complete_invitation(text,uuid,text) to service_role;
