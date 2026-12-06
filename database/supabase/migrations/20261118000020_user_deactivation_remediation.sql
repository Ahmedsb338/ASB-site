-- 0020: Phase 3.1 remediation for scoped user deactivation.
-- STATUS: PREPARED LOCALLY. NOT EXECUTED. NO PRODUCTION DATABASE OR EDGE DEPLOYMENT WAS PERFORMED.
--
-- 1. Auth revocation is a transactional outbox row written by svc_deactivate_user in the same
--    transaction that deactivates the profile/revokes roles. A service-role Edge worker claims,
--    verifies (Auth ban + session deletion), completes, or retries/dead-letters the task.
-- 2. Master may deactivate an active non-master profile even when it has no active manageable
--    role (zombie profile). Self and master protection are unchanged.
-- 3. Area-manager deactivation scope ignores inactive employee-store rows. Active role and active
--    manager-assignment associations still constrain scope; this is deliberately more strict for
--    any target that still has an operational association outside the area.
-- 4. The directory is bounded/paginated, no longer returns internal block codes or role metadata,
--    and returns both English and Arabic store names.

create table app_private.auth_revocation_outbox (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null unique references public.profiles(id) on delete restrict,
  auth_user_id uuid not null unique references auth.users(id) on delete restrict,
  operation text not null default 'ban_and_revoke_sessions'
    check (operation = 'ban_and_revoke_sessions'),
  status text not null default 'pending'
    check (status in ('pending','processing','completed','dead')),
  attempts integer not null default 0 check (attempts >= 0),
  max_attempts integer not null default 8 check (max_attempts between 1 and 50),
  requested_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_attempt_at timestamptz,
  next_attempt_at timestamptz not null default now(),
  locked_at timestamptz,
  locked_by text check (locked_by is null or char_length(locked_by) between 1 and 100),
  lease_expires_at timestamptz,
  completed_at timestamptz,
  dead_at timestamptz,
  ban_verified_at timestamptz,
  sessions_verified_at timestamptz,
  last_error_code text check (last_error_code is null or char_length(last_error_code) between 3 and 64),
  last_error_detail text check (last_error_detail is null or char_length(last_error_detail) <= 500),
  check (status <> 'completed' or (completed_at is not null and ban_verified_at is not null and sessions_verified_at is not null)),
  check (status <> 'dead' or dead_at is not null)
);
alter table app_private.auth_revocation_outbox enable row level security;
revoke all on app_private.auth_revocation_outbox from public, anon, authenticated;

create index auth_revocation_outbox_due_idx
  on app_private.auth_revocation_outbox(next_attempt_at, created_at)
  where status = 'pending';
create index auth_revocation_outbox_processing_idx
  on app_private.auth_revocation_outbox(lease_expires_at)
  where status = 'processing';

create trigger trg_auth_revocation_outbox_touch
  before update on app_private.auth_revocation_outbox
  for each row execute function app_private.touch_updated_at();

-- Enqueue is idempotent by auth_user_id and profile_id. It never resets a completed task and never
-- creates a second, conflicting operation for the same Auth user.
create or replace function app_private.enqueue_auth_revocation(
  p_profile uuid,
  p_auth_user_id uuid,
  p_requested_by uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task app_private.auth_revocation_outbox%rowtype;
begin
  if p_profile is null or p_auth_user_id is null then
    raise exception 'invalid auth revocation request' using errcode = '22023';
  end if;

  insert into app_private.auth_revocation_outbox(profile_id, auth_user_id, requested_by)
  values (p_profile, p_auth_user_id, p_requested_by)
  on conflict (auth_user_id) do nothing;

  select * into v_task
  from app_private.auth_revocation_outbox t
  where t.auth_user_id = p_auth_user_id
  for update;

  if not found then
    raise exception 'auth revocation enqueue failed' using errcode = '23503';
  end if;
  if v_task.profile_id <> p_profile then
    raise exception 'conflicting auth revocation task' using errcode = '23505';
  end if;

  return jsonb_build_object(
    'task_id', v_task.id,
    'status', v_task.status,
    'attempts', v_task.attempts,
    'next_attempt_at', v_task.next_attempt_at,
    'completed_at', v_task.completed_at,
    'last_error_code', v_task.last_error_code
  );
end $$;
revoke all on function app_private.enqueue_auth_revocation(uuid, uuid, uuid) from public, anon, authenticated;

-- Master may deactivate any active non-master target, including a target with no active role.
-- Area managers still require an active manageable role and an all-in-area active association set.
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

  -- Master protection and self-protection are above this branch. A role-less active profile is
  -- still a real account and must be deactivatable by Master, otherwise it becomes a zombie.
  if v_is_master then
    return null;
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
    -- Inactive employee-store rows are historical. Active role assignments and active manager
    -- assignments remain in scope and still prevent an area manager from crossing areas.
    select e.store_id
    from public.employees e
    where e.profile_id = p_target
      and e.status = 'active'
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

-- Deactivation and outbox insertion commit together. If the outbox insert fails, the profile
-- deactivation and all side-effect revocations roll back.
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
  v_task jsonb := '{}'::jsonb;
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

    if v_target.auth_user_id is not null then
      v_task := app_private.enqueue_auth_revocation(p_target_profile, v_target.auth_user_id, v_caller);
    end if;

    return jsonb_build_object(
      'ok', true,
      'profile_id', p_target_profile,
      'auth_user_id', v_target.auth_user_id,
      'already', true,
      'auth_revocation_id', v_task->>'task_id',
      'auth_revocation_status', coalesce(v_task->>'status', 'not_required'),
      'auth_revocation_attempts', coalesce((v_task->>'attempts')::integer, 0)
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
        and e.status = 'active'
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

  if v_target.auth_user_id is not null then
    v_task := app_private.enqueue_auth_revocation(p_target_profile, v_target.auth_user_id, v_caller);
  end if;

  return jsonb_build_object(
    'ok', true,
    'profile_id', p_target_profile,
    'auth_user_id', v_target.auth_user_id,
    'already', false,
    'auth_revocation_id', v_task->>'task_id',
    'auth_revocation_status', coalesce(v_task->>'status', 'not_required'),
    'auth_revocation_attempts', coalesce((v_task->>'attempts')::integer, 0)
  );
end $$;

-- Verifies the session delete by returning the number of sessions that remain. Existing
-- svc_revoke_user_sessions is retained for the password-reset flow.
create or replace function public.svc_revoke_user_sessions_verified(p_auth_user_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from auth.sessions where user_id = p_auth_user_id;
  return (select count(*)::integer from auth.sessions where user_id = p_auth_user_id);
end $$;

create or replace function public.svc_claim_auth_revocation(
  p_task_id uuid,
  p_worker text,
  p_lease_seconds integer default 120
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task app_private.auth_revocation_outbox%rowtype;
  v_now timestamptz := clock_timestamp();
  v_lease integer := least(greatest(coalesce(p_lease_seconds, 120), 30), 600);
begin
  if p_task_id is null then
    raise exception 'invalid task' using errcode = '22023';
  end if;
  if p_worker is null or char_length(btrim(p_worker)) not between 1 and 100 then
    raise exception 'invalid worker' using errcode = '22023';
  end if;

  select * into v_task
  from app_private.auth_revocation_outbox t
  where t.id = p_task_id
  for update;

  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  if v_task.status in ('completed', 'dead') then
    return jsonb_build_object(
      'claimed', false, 'task_id', v_task.id, 'profile_id', v_task.profile_id,
      'auth_user_id', v_task.auth_user_id, 'status', v_task.status,
      'attempts', v_task.attempts, 'max_attempts', v_task.max_attempts,
      'next_attempt_at', v_task.next_attempt_at, 'completed_at', v_task.completed_at,
      'last_error_code', v_task.last_error_code
    );
  end if;

  if v_task.status = 'processing' and v_task.lease_expires_at is not null and v_task.lease_expires_at > v_now then
    return jsonb_build_object(
      'claimed', false, 'task_id', v_task.id, 'profile_id', v_task.profile_id,
      'auth_user_id', v_task.auth_user_id, 'status', v_task.status,
      'attempts', v_task.attempts, 'max_attempts', v_task.max_attempts,
      'next_attempt_at', v_task.next_attempt_at, 'completed_at', v_task.completed_at,
      'last_error_code', v_task.last_error_code
    );
  end if;

  if v_task.status = 'pending' and v_task.next_attempt_at > v_now then
    return jsonb_build_object(
      'claimed', false, 'task_id', v_task.id, 'profile_id', v_task.profile_id,
      'auth_user_id', v_task.auth_user_id, 'status', v_task.status,
      'attempts', v_task.attempts, 'max_attempts', v_task.max_attempts,
      'next_attempt_at', v_task.next_attempt_at, 'completed_at', v_task.completed_at,
      'last_error_code', v_task.last_error_code
    );
  end if;

  if v_task.attempts >= v_task.max_attempts then
    update app_private.auth_revocation_outbox t
    set status = 'dead', dead_at = coalesce(t.dead_at, v_now),
        locked_at = null, locked_by = null, lease_expires_at = null,
        last_error_code = coalesce(t.last_error_code, 'max_attempts')
    where t.id = v_task.id
    returning * into v_task;

    return jsonb_build_object(
      'claimed', false, 'task_id', v_task.id, 'profile_id', v_task.profile_id,
      'auth_user_id', v_task.auth_user_id, 'status', v_task.status,
      'attempts', v_task.attempts, 'max_attempts', v_task.max_attempts,
      'next_attempt_at', v_task.next_attempt_at, 'completed_at', v_task.completed_at,
      'last_error_code', v_task.last_error_code
    );
  end if;

  update app_private.auth_revocation_outbox t
  set status = 'processing',
      attempts = t.attempts + 1,
      last_attempt_at = v_now,
      locked_at = v_now,
      locked_by = btrim(p_worker),
      lease_expires_at = v_now + make_interval(secs => v_lease)
  where t.id = v_task.id
  returning * into v_task;

  return jsonb_build_object(
    'claimed', true, 'task_id', v_task.id, 'profile_id', v_task.profile_id,
    'auth_user_id', v_task.auth_user_id, 'status', v_task.status,
    'attempts', v_task.attempts, 'max_attempts', v_task.max_attempts,
    'next_attempt_at', v_task.next_attempt_at, 'completed_at', v_task.completed_at,
    'lease_expires_at', v_task.lease_expires_at, 'last_error_code', v_task.last_error_code
  );
end $$;

create or replace function public.svc_complete_auth_revocation(
  p_task_id uuid,
  p_worker text,
  p_ban_verified boolean,
  p_sessions_verified boolean
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task app_private.auth_revocation_outbox%rowtype;
  v_now timestamptz := clock_timestamp();
begin
  if p_ban_verified is not true or p_sessions_verified is not true then
    raise exception 'auth verification required' using errcode = '22023';
  end if;
  if p_task_id is null or p_worker is null or char_length(btrim(p_worker)) not between 1 and 100 then
    raise exception 'invalid task or worker' using errcode = '22023';
  end if;

  select * into v_task
  from app_private.auth_revocation_outbox t
  where t.id = p_task_id
  for update;

  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  if v_task.status = 'completed' then
    return jsonb_build_object(
      'ok', true, 'already', true, 'task_id', v_task.id,
      'status', v_task.status, 'attempts', v_task.attempts,
      'completed_at', v_task.completed_at
    );
  end if;

  if v_task.status <> 'processing' or v_task.locked_by is distinct from btrim(p_worker) then
    raise exception 'stale auth revocation task' using errcode = '40001';
  end if;

  update app_private.auth_revocation_outbox t
  set status = 'completed',
      completed_at = v_now,
      ban_verified_at = v_now,
      sessions_verified_at = v_now,
      dead_at = null,
      last_error_code = null,
      last_error_detail = null,
      locked_at = null,
      locked_by = null,
      lease_expires_at = null
  where t.id = v_task.id
  returning * into v_task;

  perform app_private.write_audit(
    'auth.revocation_completed',
    'profile',
    v_task.profile_id::text,
    jsonb_build_object('task_id', v_task.id, 'operation', v_task.operation, 'attempts', v_task.attempts)
  );

  return jsonb_build_object(
    'ok', true, 'already', false, 'task_id', v_task.id,
    'status', v_task.status, 'attempts', v_task.attempts,
    'completed_at', v_task.completed_at
  );
end $$;

create or replace function public.svc_fail_auth_revocation(
  p_task_id uuid,
  p_worker text,
  p_error_code text,
  p_error_detail text default null,
  p_retryable boolean default true
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task app_private.auth_revocation_outbox%rowtype;
  v_now timestamptz := clock_timestamp();
  v_code text;
  v_detail text;
  v_dead boolean;
  v_next timestamptz;
begin
  if p_task_id is null or p_worker is null or char_length(btrim(p_worker)) not between 1 and 100 then
    raise exception 'invalid task or worker' using errcode = '22023';
  end if;

  v_code := lower(btrim(coalesce(p_error_code, '')));
  if v_code !~ '^[a-z0-9_]{3,64}$' then
    v_code := 'auth_revocation_failed';
  end if;
  v_detail := nullif(left(coalesce(p_error_detail, ''), 500), '');

  select * into v_task
  from app_private.auth_revocation_outbox t
  where t.id = p_task_id
  for update;

  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  if v_task.status = 'completed' then
    return jsonb_build_object(
      'ok', true, 'already', true, 'task_id', v_task.id,
      'status', v_task.status, 'attempts', v_task.attempts,
      'completed_at', v_task.completed_at, 'next_attempt_at', v_task.next_attempt_at,
      'dead_at', v_task.dead_at, 'last_error_code', v_task.last_error_code,
      'retryable', false
    );
  end if;

  if v_task.status <> 'processing' or v_task.locked_by is distinct from btrim(p_worker) then
    raise exception 'stale auth revocation task' using errcode = '40001';
  end if;

  v_dead := (not coalesce(p_retryable, true)) or v_task.attempts >= v_task.max_attempts;
  v_next := case
    when v_dead then v_task.next_attempt_at
    else v_now + make_interval(secs => least(3600, 15 * power(2, greatest(v_task.attempts - 1, 0)))::integer)
  end;

  update app_private.auth_revocation_outbox t
  set status = case when v_dead then 'dead' else 'pending' end,
      dead_at = case when v_dead then v_now else null end,
      next_attempt_at = v_next,
      last_error_code = v_code,
      last_error_detail = v_detail,
      locked_at = null,
      locked_by = null,
      lease_expires_at = null
  where t.id = v_task.id
  returning * into v_task;

  perform app_private.write_audit(
    'auth.revocation_failed',
    'profile',
    v_task.profile_id::text,
    jsonb_build_object(
      'task_id', v_task.id,
      'operation', v_task.operation,
      'attempts', v_task.attempts,
      'error_code', v_code,
      'dead', v_dead
    )
  );

  return jsonb_build_object(
    'ok', true, 'already', false, 'task_id', v_task.id,
    'status', v_task.status, 'attempts', v_task.attempts,
    'completed_at', v_task.completed_at, 'next_attempt_at', v_task.next_attempt_at,
    'dead_at', v_task.dead_at, 'last_error_code', v_task.last_error_code,
    'retryable', not v_dead
  );
end $$;

-- Master-only reconciliation: reclaims expired leases, dead-letters exhausted tasks, and claims
-- due tasks for the Edge worker. Processing itself remains service-role-only.
create or replace function public.svc_master_reconcile_auth_revocations(
  p_caller_auth uuid,
  p_worker text,
  p_limit integer default 10
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid;
  v_now timestamptz := clock_timestamp();
  v_limit integer := least(greatest(coalesce(p_limit, 10), 1), 50);
  v_reclaimed integer := 0;
  v_dead integer := 0;
  v_dead_added integer := 0;
  v_claimed integer := 0;
  v_tasks jsonb := '[]'::jsonb;
  v_task app_private.auth_revocation_outbox%rowtype;
  r record;
begin
  v_caller := app_private.caller_profile(p_caller_auth);
  if v_caller is null or not app_private.caller_is_master(v_caller) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_worker is null or char_length(btrim(p_worker)) not between 1 and 100 then
    raise exception 'invalid worker' using errcode = '22023';
  end if;

  with expired as (
    update app_private.auth_revocation_outbox t
    set status = case when t.attempts >= t.max_attempts then 'dead' else 'pending' end,
        dead_at = case when t.attempts >= t.max_attempts then v_now else null end,
        next_attempt_at = case when t.attempts >= t.max_attempts then t.next_attempt_at else v_now end,
        locked_at = null,
        locked_by = null,
        lease_expires_at = null,
        last_error_code = case when t.attempts >= t.max_attempts then coalesce(t.last_error_code, 'max_attempts') else t.last_error_code end
    where t.status = 'processing'
      and t.lease_expires_at < v_now
    returning t.status
  )
  select count(*) filter (where status = 'pending')::integer,
         count(*) filter (where status = 'dead')::integer
  into v_reclaimed, v_dead
  from expired;

  with capped as (
    update app_private.auth_revocation_outbox t
    set status = 'dead', dead_at = coalesce(t.dead_at, v_now),
        last_error_code = coalesce(t.last_error_code, 'max_attempts')
    where t.status = 'pending'
      and t.attempts >= t.max_attempts
    returning 1
  )
  select count(*)::integer into v_dead_added from capped;
  v_dead := v_dead + v_dead_added;

  for r in
    select t.id
    from app_private.auth_revocation_outbox t
    where t.status = 'pending'
      and t.next_attempt_at <= v_now
      and t.attempts < t.max_attempts
    order by t.next_attempt_at, t.created_at
    limit v_limit
    for update skip locked
  loop
    update app_private.auth_revocation_outbox t
    set status = 'processing',
        attempts = t.attempts + 1,
        last_attempt_at = v_now,
        locked_at = v_now,
        locked_by = btrim(p_worker),
        lease_expires_at = v_now + interval '120 seconds'
    where t.id = r.id
    returning * into v_task;

    v_claimed := v_claimed + 1;
    v_tasks := v_tasks || jsonb_build_array(jsonb_build_object(
      'task_id', v_task.id,
      'profile_id', v_task.profile_id,
      'auth_user_id', v_task.auth_user_id,
      'status', v_task.status,
      'attempts', v_task.attempts,
      'max_attempts', v_task.max_attempts,
      'lease_expires_at', v_task.lease_expires_at
    ));
  end loop;

  return jsonb_build_object(
    'ok', true,
    'reclaimed', v_reclaimed,
    'dead', v_dead,
    'claimed', v_claimed,
    'tasks', v_tasks
  );
end $$;

create or replace function public.rpc_auth_revocation_status()
returns table(
  task_id uuid,
  profile_id uuid,
  full_name text,
  status text,
  attempts integer,
  max_attempts integer,
  next_attempt_at timestamptz,
  last_attempt_at timestamptz,
  completed_at timestamptz,
  dead_at timestamptz,
  last_error_code text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not app.is_master() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  return query
  select t.id, t.profile_id, p.full_name::text, t.status, t.attempts, t.max_attempts,
         t.next_attempt_at, t.last_attempt_at, t.completed_at, t.dead_at, t.last_error_code
  from app_private.auth_revocation_outbox t
  join public.profiles p on p.id = t.profile_id
  order by t.created_at desc
  limit 100;
end $$;

drop function if exists public.rpc_employee_directory();

create or replace function public.rpc_employee_directory(
  p_limit integer default 50,
  p_offset integer default 0,
  p_search text default null
)
returns table(
  profile_id uuid,
  employee_id uuid,
  full_name text,
  staff_id text,
  store_id uuid,
  store_code text,
  store_name text,
  store_name_ar text,
  profile_status text,
  employee_status text,
  can_deactivate boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_caller uuid;
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 100);
  v_offset integer := least(greatest(coalesce(p_offset, 0), 0), 100000);
  v_search text := nullif(left(btrim(coalesce(p_search, '')), 100), '');
begin
  v_caller := app.current_profile_id();
  if v_caller is null then
    return;
  end if;

  return query
  with visible as (
    select
      p.id as profile_id,
      e.id as employee_id,
      p.full_name::text as full_name,
      e.staff_id::text as staff_id,
      e.store_id,
      s.store_code::text as store_code,
      s.name::text as store_name,
      s.name_ar::text as store_name_ar,
      p.status::text as profile_status,
      e.status::text as employee_status
    from public.profiles p
    left join public.employees e on e.profile_id = p.id
    left join public.stores s on s.id = e.store_id
    where app.is_master()
       or (e.id is not null and app.can_access_employee(e.id))
  )
  select
    v.profile_id,
    v.employee_id,
    v.full_name,
    v.staff_id,
    v.store_id,
    v.store_code,
    v.store_name,
    v.store_name_ar,
    v.profile_status,
    v.employee_status,
    (app_private.deactivation_block_code(v_caller, v.profile_id) is null) as can_deactivate
  from visible v
  where v_search is null
     or v.full_name ilike '%' || v_search || '%'
     or v.staff_id ilike '%' || v_search || '%'
     or v.store_name ilike '%' || v_search || '%'
     or v.store_name_ar ilike '%' || v_search || '%'
     or v.store_code ilike '%' || v_search || '%'
  order by (v.profile_status = 'active') desc, v.store_name nulls last, v.staff_id nulls last, v.full_name, v.profile_id
  limit v_limit
  offset v_offset;
end $$;

revoke all on function app_private.deactivation_block_code(uuid, uuid) from public, anon, authenticated;
revoke all on function app_private.caller_can_deactivate(uuid, uuid) from public, anon, authenticated;
revoke all on function public.svc_deactivate_user(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.svc_revoke_user_sessions_verified(uuid) from public, anon, authenticated;
revoke all on function public.svc_claim_auth_revocation(uuid, text, integer) from public, anon, authenticated;
revoke all on function public.svc_complete_auth_revocation(uuid, text, boolean, boolean) from public, anon, authenticated;
revoke all on function public.svc_fail_auth_revocation(uuid, text, text, text, boolean) from public, anon, authenticated;
revoke all on function public.svc_master_reconcile_auth_revocations(uuid, text, integer) from public, anon, authenticated;
revoke all on function public.rpc_auth_revocation_status() from public, anon;
revoke all on function public.rpc_employee_directory(integer, integer, text) from public, anon;

grant execute on function public.svc_deactivate_user(uuid, uuid, text) to service_role;
grant execute on function public.svc_revoke_user_sessions_verified(uuid) to service_role;
grant execute on function public.svc_claim_auth_revocation(uuid, text, integer) to service_role;
grant execute on function public.svc_complete_auth_revocation(uuid, text, boolean, boolean) to service_role;
grant execute on function public.svc_fail_auth_revocation(uuid, text, text, text, boolean) to service_role;
grant execute on function public.svc_master_reconcile_auth_revocations(uuid, text, integer) to service_role;
grant execute on function public.rpc_auth_revocation_status() to authenticated;
grant execute on function public.rpc_employee_directory(integer, integer, text) to authenticated;
