-- 0010: Staff ID login. Employees sign in by Staff ID; store managers by Store ID or personal Staff ID.
-- Store IDs and Staff IDs share one login namespace (collisions rejected). Area managers keep email login.
create table app_private.profile_login_identities (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id),
  auth_user_id uuid not null unique references auth.users(id) on delete restrict,
  synthetic_email text not null unique,
  created_at timestamptz not null default now(), revoked_at timestamptz);
create unique index pli_one_active on app_private.profile_login_identities(profile_id) where revoked_at is null;
alter table app_private.profile_login_identities enable row level security;
revoke all on app_private.profile_login_identities from public, anon, authenticated;

create or replace function app_private.enforce_login_namespace() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'stores' then
    if exists (select 1 from public.employees e where lower(e.staff_id::text) = lower(new.store_code::text)) then
      raise exception 'store_code collides with an existing staff_id' using errcode = '23505'; end if;
  else
    if exists (select 1 from public.stores s where lower(s.store_code::text) = lower(new.staff_id::text)) then
      raise exception 'staff_id collides with an existing store_code' using errcode = '23505'; end if;
  end if;
  return new;
end $$;
revoke all on function app_private.enforce_login_namespace() from public, anon, authenticated;
create trigger trg_stores_login_ns before insert or update of store_code on public.stores for each row execute function app_private.enforce_login_namespace();
create trigger trg_employees_login_ns before insert or update of staff_id on public.employees for each row execute function app_private.enforce_login_namespace();

create or replace function public.svc_resolve_login(p_login_id text) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select pli.synthetic_email from public.employees e
       join public.profiles p on p.id = e.profile_id
       join app_private.profile_login_identities pli on pli.profile_id = p.id and pli.revoked_at is null
      where lower(e.staff_id::text) = lower(btrim(p_login_id)) and e.status = 'active' and p.status = 'active'),
    (select i.synthetic_email from app_private.store_login_identities i
       join public.stores s on s.id = i.store_id join public.profiles p on p.id = i.profile_id
      where lower(s.store_code::text) = lower(btrim(p_login_id)) and i.revoked_at is null and s.status = 'active' and p.status = 'active'))
$$;
revoke all on function public.svc_resolve_login(text) from public, anon, authenticated;
grant execute on function public.svc_resolve_login(text) to service_role;

-- svc_complete_invitation redefined (supersedes 0009): employees and managers require an internal login identity,
-- recorded in profile_login_identities; replacement revokes the old manager's identity.
create or replace function public.svc_complete_invitation(p_token text, p_auth_user_id uuid, p_synthetic_email text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare inv app_private.invitations%rowtype; v_old_profile uuid; v_old_auth uuid; v_emp uuid; v_switch timestamptz;
begin
  select * into inv from app_private.invitations i
   where i.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
     and i.accepted_at is null and i.revoked_at is null and i.expires_at > now() for update;
  if not found then return jsonb_build_object('ok', false); end if;
  if inv.kind <> 'area_manager' and p_synthetic_email is null then raise exception 'synthetic identity required' using errcode = '22023'; end if;
  update public.profiles set auth_user_id = p_auth_user_id, status = 'active' where id = inv.profile_id and status = 'invited';
  if not found then return jsonb_build_object('ok', false); end if;
  update app_private.invitations set accepted_at = now() where id = inv.id;

  if inv.kind = 'area_manager' then
    insert into public.role_assignments(profile_id, role, area_id) values (inv.profile_id, 'area_manager', inv.area_id);
  elsif inv.kind = 'employee' then
    insert into public.role_assignments(profile_id, role) values (inv.profile_id, 'employee');
    insert into app_private.profile_login_identities(profile_id, auth_user_id, synthetic_email) values (inv.profile_id, p_auth_user_id, p_synthetic_email);
  else
    select ra.profile_id into v_old_profile from public.role_assignments ra
     where ra.role = 'store_manager' and ra.store_id = inv.store_id and ra.revoked_at is null for update;
    select greatest(clock_timestamp(), a.starts_at + interval '1 microsecond') into v_switch
      from public.store_manager_assignments a where a.store_id = inv.store_id and a.ends_at is null;
    v_switch := coalesce(v_switch, clock_timestamp());
    if v_old_profile is not null then
      update public.role_assignments set revoked_at = now() where role = 'store_manager' and store_id = inv.store_id and revoked_at is null;
      update public.store_manager_assignments set ends_at = v_switch, ended_reason = 'replaced' where store_id = inv.store_id and ends_at is null;
      update app_private.store_login_identities set revoked_at = now() where store_id = inv.store_id and revoked_at is null returning auth_user_id into v_old_auth;
      update app_private.profile_login_identities set revoked_at = now() where profile_id = v_old_profile and revoked_at is null;
      update public.profiles set status = 'deactivated' where id = v_old_profile;
      update public.employees set status = 'inactive' where profile_id = v_old_profile;
    end if;
    select e.id into v_emp from public.employees e where e.profile_id = inv.profile_id;
    insert into public.role_assignments(profile_id, role, store_id) values (inv.profile_id, 'store_manager', inv.store_id);
    insert into public.store_manager_assignments(store_id, profile_id, employee_id, starts_at) values (inv.store_id, inv.profile_id, v_emp, v_switch);
    insert into app_private.store_login_identities(store_id, profile_id, auth_user_id, synthetic_email) values (inv.store_id, inv.profile_id, p_auth_user_id, p_synthetic_email);
    insert into app_private.profile_login_identities(profile_id, auth_user_id, synthetic_email) values (inv.profile_id, p_auth_user_id, p_synthetic_email);
  end if;
  perform app_private.write_audit_as(inv.profile_id, 'invitation.accept', 'profile', inv.profile_id::text,
    jsonb_build_object('kind', inv.kind, 'store_id', inv.store_id, 'area_id', inv.area_id, 'replaced_profile_id', v_old_profile));
  return jsonb_build_object('ok', true, 'kind', inv.kind, 'replaced_auth_user_id', v_old_auth);
end $$;
revoke all on function public.svc_complete_invitation(text,uuid,text) from public, anon, authenticated;
grant execute on function public.svc_complete_invitation(text,uuid,text) to service_role;
