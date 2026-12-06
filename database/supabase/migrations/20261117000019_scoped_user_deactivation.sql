create or replace function app_private.deactivation_block_code(p_caller uuid, p_target uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_caller_active boolean;
  v_target_status public.profile_status;
  v_is_master boolean;
  v_is_area_manager boolean;
  v_target_is_master boolean;
  v_target_is_area_manager boolean;
  v_target_manageable boolean;
  v_all_stores_in_scope boolean;
begin
  if p_caller is null or p_target is null then
    return 'not_manageable';
  end if;
  if p_caller = p_target then
    return 'self';
  end if;

  select p.status = 'active' into v_caller_active
  from public.profiles p
  where p.id = p_caller;

  if coalesce(v_caller_active, false) is not true then
    return 'forbidden';
  end if;

  select p.status into v_target_status
  from public.profiles p
  where p.id = p_target;

  if v_target_status is null then
    return 'not_found';
  end if;
  if v_target_status <> 'active' then
    return 'not_active';
  end if;

  select exists (
    select 1
    from public.role_assignments r
    where r.profile_id = p_caller
      and r.role = 'master'
      and r.revoked_at is null
  ) into v_is_master;

  select exists (
    select 1
    from public.role_assignments r
    where r.profile_id = p_caller
      and r.role = 'area_manager'
      and r.revoked_at is null
  ) into v_is_area_manager;

  select exists (
    select 1
    from public.role_assignments r
    where r.profile_id = p_target
      and r.role = 'master'
      and r.revoked_at is null
  ) into v_target_is_master;

  if v_target_is_master then
    return 'protected';
  end if;

  if v_is_master then
    select exists (
      select 1
      from public.role_assignments r
      where r.profile_id = p_target
        and r.revoked_at is null
        and r.role in ('employee', 'store_manager', 'area_manager')
    ) into v_target_manageable;

    if v_target_manageable then
      return null;
    end if;
    return 'not_manageable';
  end if;

  if not v_is_area_manager then
    return 'forbidden';
  end if;

  select exists (
    select 1
    from public.role_assignments r
    where r.profile_id = p_target
      and r.role = 'area_manager'
      and r.revoked_at is null
  ) into v_target_is_area_manager;

  if v_target_is_area_manager then
    return 'out_of_scope';
  end if;

  select exists (
    select 1
    from public.role_assignments r
    where r.profile_id = p_target
      and r.revoked_at is null
      and r.role in ('employee', 'store_manager')
  ) into v_target_manageable;

  if not v_target_manageable then
    return 'not_manageable';
  end if;

  with target_stores as (
    select e.store_id
    from public.employees e
    where e.profile_id = p_target
    union
    select r.store_id
    from public.role_assignments r
    where r.profile_id = p_target
      and r.role = 'store_manager'
      and r.revoked_at is null
      and r.store_id is not null
    union
    select a.store_id
    from public.store_manager_assignments a
    where a.profile_id = p_target
      and a.ends_at is null
  )
  select exists (
    select 1
    from target_stores
  ) and not exists (
    select 1
    from target_stores ts
    left join public.stores s on s.id = ts.store_id
    where s.id is null
      or not exists (
        select 1
        from public.role_assignments cr
        where cr.profile_id = p_caller
          and cr.role = 'area_manager'
          and cr.revoked_at is null
          and cr.area_id = s.area_id
      )
  ) into v_all_stores_in_scope;

  if v_all_stores_in_scope then
    return null;
  end if;
  return 'out_of_scope';
end $$;

create or replace function app_private.caller_can_deactivate(p_caller uuid, p_target uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select app_private.deactivation_block_code(p_caller, p_target) is null
$$;

create or replace function public.svc_deactivate_user(p_caller_auth uuid, p_target_profile uuid, p_reason text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid;
  v_target public.profiles%rowtype;
  v_reason text;
  v_roles jsonb;
  v_stores jsonb;
  v_block_code text;
  v_target_has_master boolean;
  v_master_count integer;
begin
  v_caller := app_private.caller_profile(p_caller_auth);

  if v_caller is null or p_target_profile is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_caller = p_target_profile then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select * into v_target
  from public.profiles p
  where p.id = p_target_profile
  for update;

  if not found then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  v_reason := nullif(btrim(coalesce(p_reason, '')), '');
  if v_reason is not null and char_length(v_reason) > 500 then
    raise exception 'invalid reason' using errcode = '22023';
  end if;

  if v_target.status = 'deactivated' then
    if not exists (
      select 1
      from public.role_assignments r
      where r.profile_id = v_caller
        and r.role = 'master'
        and r.revoked_at is null
    ) and not exists (
      select 1
      from public.audit_logs a
      where a.action = 'user.deactivate'
        and a.entity_type = 'profile'
        and a.entity_id = p_target_profile::text
        and a.actor_profile_id = v_caller
    ) then
      raise exception 'forbidden' using errcode = '42501';
    end if;

    return jsonb_build_object(
      'ok', true,
      'profile_id', p_target_profile,
      'auth_user_id', v_target.auth_user_id,
      'already', true
    );
  end if;

  if v_target.status <> 'active' then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  v_block_code := app_private.deactivation_block_code(v_caller, p_target_profile);
  if v_block_code is not null then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select exists (
    select 1
    from public.role_assignments r
    where r.profile_id = p_target_profile
      and r.role = 'master'
      and r.revoked_at is null
  ) into v_target_has_master;

  if v_target_has_master then
    select count(*)::integer into v_master_count
    from public.role_assignments r
    where r.role = 'master'
      and r.revoked_at is null;

    if v_master_count <= 1 then
      raise exception 'last_master' using errcode = '42501';
    end if;
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'role', r.role::text,
    'area_id', r.area_id,
    'store_id', r.store_id
  ) order by r.role::text), '[]'::jsonb)
  into v_roles
  from public.role_assignments r
  where r.profile_id = p_target_profile
    and r.revoked_at is null;

  select coalesce(jsonb_agg(ts.store_id), '[]'::jsonb)
  into v_stores
  from (
    select distinct u.store_id
    from (
      select e.store_id
      from public.employees e
      where e.profile_id = p_target_profile
      union
      select r.store_id
      from public.role_assignments r
      where r.profile_id = p_target_profile
        and r.role = 'store_manager'
        and r.revoked_at is null
        and r.store_id is not null
      union
      select a.store_id
      from public.store_manager_assignments a
      where a.profile_id = p_target_profile
        and a.ends_at is null
    ) u
  ) ts;

  update public.store_manager_assignments a
  set ends_at = greatest(clock_timestamp(), a.starts_at + interval '1 microsecond'),
      ended_reason = 'deactivated'
  where a.profile_id = p_target_profile
    and a.ends_at is null;

  update public.role_assignments r
  set revoked_at = now()
  where r.profile_id = p_target_profile
    and r.revoked_at is null;

  update public.employees e
  set status = 'inactive'
  where e.profile_id = p_target_profile
    and e.status <> 'inactive';

  update app_private.store_login_identities i
  set revoked_at = now()
  where i.profile_id = p_target_profile
    and i.revoked_at is null;

  update app_private.profile_login_identities i
  set revoked_at = now()
  where i.profile_id = p_target_profile
    and i.revoked_at is null;

  update app_private.invitations i
  set revoked_at = now()
  where i.profile_id = p_target_profile
    and i.accepted_at is null
    and i.revoked_at is null;

  update app_private.passkey_credentials c
  set revoked_at = now()
  where c.profile_id = p_target_profile
    and c.revoked_at is null;

  update public.profiles p
  set status = 'deactivated',
      updated_at = now()
  where p.id = p_target_profile;

  perform app_private.write_audit_as(
    v_caller,
    'user.deactivate',
    'profile',
    p_target_profile::text,
    jsonb_build_object(
      'reason', v_reason,
      'prior_roles', v_roles,
      'prior_store_ids', v_stores
    )
  );

  return jsonb_build_object(
    'ok', true,
    'profile_id', p_target_profile,
    'auth_user_id', v_target.auth_user_id,
    'already', false
  );
end $$;

create or replace function public.rpc_employee_directory()
returns table(
  profile_id uuid,
  employee_id uuid,
  full_name text,
  staff_id text,
  store_id uuid,
  store_code text,
  store_name text,
  role text,
  profile_status text,
  employee_status text,
  can_deactivate boolean,
  deactivation_block_code text
)
language sql
stable
security definer
set search_path = ''
as $$
  with caller as (
    select app.current_profile_id() as id
  ),
  visible as (
    select
      p.id as profile_id,
      e.id as employee_id,
      p.full_name::text as full_name,
      e.staff_id::text as staff_id,
      e.store_id,
      s.store_code::text as store_code,
      s.name::text as store_name,
      p.status::text as profile_status,
      e.status::text as employee_status
    from public.profiles p
    left join public.employees e on e.profile_id = p.id
    left join public.stores s on s.id = e.store_id
    cross join caller c
    where c.id is not null
      and (
        app.is_master()
        or (e.id is not null and app.can_access_employee(e.id))
      )
  )
  select
    v.profile_id,
    v.employee_id,
    v.full_name,
    v.staff_id,
    v.store_id,
    v.store_code,
    v.store_name,
    (
      select case
        when bool_or(r.role = 'master') then 'master'
        when bool_or(r.role = 'area_manager') then 'area_manager'
        when bool_or(r.role = 'store_manager') then 'store_manager'
        when bool_or(r.role = 'employee') then 'employee'
      end
      from public.role_assignments r
      where r.profile_id = v.profile_id
        and r.revoked_at is null
    )::text as role,
    v.profile_status,
    v.employee_status,
    (b.block_code is null) as can_deactivate,
    b.block_code as deactivation_block_code
  from visible v
  cross join caller c
  cross join lateral (
    select app_private.deactivation_block_code(c.id, v.profile_id) as block_code
  ) b
  order by (v.profile_status = 'active') desc, v.store_name nulls last, v.staff_id nulls last, v.full_name
$$;

revoke all on function app_private.deactivation_block_code(uuid, uuid) from public, anon, authenticated;
revoke all on function app_private.caller_can_deactivate(uuid, uuid) from public, anon, authenticated;
revoke all on function public.svc_deactivate_user(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.rpc_employee_directory() from public, anon;
grant execute on function public.svc_deactivate_user(uuid, uuid, text) to service_role;
grant execute on function public.rpc_employee_directory() to authenticated;
