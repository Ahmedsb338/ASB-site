-- 0022: justification review and escalation (Phase 4.2C). STATUS: PREPARED LOCALLY. NOT APPLIED TO SUPABASE.
--
-- Owner-approved reviewer matrix:
--   * Master: read-only access to all justifications. Never approves, rejects or escalates.
--   * Store Manager: reviews ordinary employee justifications in their own store; may escalate
--     eligible pending employee justifications from that store.
--   * Area Manager: reviews Store Manager justifications in an assigned area and employee
--     justifications escalated from a store in an assigned area.
--   * Employee: sees their own justification history only.
--
-- There is deliberately no reviewer path for Area Manager- or Master-originated justifications,
-- and no reviewer path for pending employee justifications at Area Manager level. Those paths are
-- denied rather than invented.
--
-- Legacy approved/rejected rows are preserved. Reviewer/escalation fields are nullable and no
-- constraint requires them for pre-existing terminal rows. Nonempty comments/reasons are enforced
-- by the mutating RPCs, which are the only way clients can change review state.
--
-- Rollback:
--   drop function public.rpc_list_justifications(text,uuid,uuid,integer,integer);
--   drop function public.rpc_review_justification(uuid,text,text);
--   drop function public.rpc_escalate_justification(uuid,text);
--   drop function app_private.justification_store_visible(uuid,uuid);
--   drop function app_private.justification_visible(uuid,uuid,uuid);
--   drop function app_private.justification_can_escalate(uuid,text,uuid,uuid);
--   drop function app_private.justification_review_path(uuid,text,uuid,uuid);
--   drop function app_private.justification_origin(uuid);
--   drop index if exists public.business_justifications_status_idx;
--   drop index if exists public.business_justifications_store_status_idx;
--   drop index if exists public.business_justifications_employee_created_idx;
--   alter table public.business_justifications drop constraint if exists business_justifications_review_comment_chk;
--   alter table public.business_justifications drop constraint if exists business_justifications_escalation_reason_chk;
--   alter table public.business_justifications drop constraint if exists business_justifications_status_check;
--   alter table public.business_justifications add constraint business_justifications_status_check
--     check (status in ('pending','approved','rejected'));
--   alter table public.business_justifications
--     drop column if exists reviewed_by, drop column if exists reviewed_at, drop column if exists review_comment,
--     drop column if exists escalated_by, drop column if exists escalated_at, drop column if exists escalation_reason;

-- ===== 1. Review / escalation metadata =====
alter table public.business_justifications
  add column if not exists reviewed_by uuid references public.profiles(id),
  add column if not exists reviewed_at timestamptz,
  add column if not exists review_comment text,
  add column if not exists escalated_by uuid references public.profiles(id),
  add column if not exists escalated_at timestamptz,
  add column if not exists escalation_reason text;

comment on column public.business_justifications.reviewed_by is 'Reviewer profile for an approved/rejected decision (nullable for legacy rows).';
comment on column public.business_justifications.reviewed_at is 'Server time of the review decision (nullable for legacy rows).';
comment on column public.business_justifications.review_comment is 'Reviewer comment. Required for a newly rejected justification.';
comment on column public.business_justifications.escalated_by is 'Store Manager profile that escalated the justification.';
comment on column public.business_justifications.escalated_at is 'Server time of escalation.';
comment on column public.business_justifications.escalation_reason is 'Store Manager explanation for escalation. Required for a newly escalated justification.';

-- `escalated` is an explicit status. The replacement check is wider than the old one, so existing rows stay valid.
alter table public.business_justifications drop constraint if exists business_justifications_status_check;
alter table public.business_justifications add constraint business_justifications_status_check
  check (status in ('pending','escalated','approved','rejected'));

-- These checks only constrain values that are present. They do not require metadata on legacy rows.
alter table public.business_justifications drop constraint if exists business_justifications_review_comment_chk;
alter table public.business_justifications add constraint business_justifications_review_comment_chk
  check (review_comment is null or char_length(btrim(review_comment)) between 1 and 2000);
alter table public.business_justifications drop constraint if exists business_justifications_escalation_reason_chk;
alter table public.business_justifications add constraint business_justifications_escalation_reason_chk
  check (escalation_reason is null or char_length(btrim(escalation_reason)) between 1 and 2000);

create index if not exists business_justifications_status_idx
  on public.business_justifications(status, created_at desc);
create index if not exists business_justifications_store_status_idx
  on public.business_justifications(store_id, status, created_at desc);
create index if not exists business_justifications_employee_created_idx
  on public.business_justifications(employee_id, created_at desc);

-- ===== 2. Server-derived origin and reviewer scope =====
-- The subject's origin is derived from active role assignments, never from client input.
-- Highest active role wins so a dual-role profile is never treated as an ordinary employee.
create or replace function app_private.justification_origin(p_profile uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case
    when exists (select 1 from public.role_assignments r
                 where r.profile_id = p_profile and r.role = 'master' and r.revoked_at is null) then 'master'
    when exists (select 1 from public.role_assignments r
                 where r.profile_id = p_profile and r.role = 'area_manager' and r.revoked_at is null) then 'area_manager'
    when exists (select 1 from public.role_assignments r
                 where r.profile_id = p_profile and r.role = 'store_manager' and r.revoked_at is null) then 'store_manager'
    when exists (select 1 from public.role_assignments r
                 where r.profile_id = p_profile and r.role = 'employee' and r.revoked_at is null) then 'employee'
    else 'unassigned'
  end
$$;
revoke all on function app_private.justification_origin(uuid) from public, anon, authenticated;

-- Returns the reviewer path that may decide this row, or null (default deny).
-- Master is always null even if that profile also holds another role: Master is read-only.
create or replace function app_private.justification_review_path(
  p_caller uuid, p_status text, p_employee_id uuid, p_store_id uuid
) returns text language sql stable security definer set search_path = '' as $$
  select case
    when p_caller is null then null
    when exists (select 1 from public.role_assignments r
                 where r.profile_id = p_caller and r.role = 'master' and r.revoked_at is null) then null
    when not exists (select 1 from public.employees e where e.id = p_employee_id and e.store_id = p_store_id) then null
    when exists (select 1 from public.employees e where e.id = p_employee_id and e.profile_id = p_caller) then null
    when p_status = 'pending'
      and app_private.justification_origin((select e.profile_id from public.employees e where e.id = p_employee_id)) = 'employee'
      and exists (select 1 from public.role_assignments r
                  where r.profile_id = p_caller and r.role = 'store_manager'
                    and r.store_id = p_store_id and r.revoked_at is null) then 'store_manager'
    when p_status = 'pending'
      and app_private.justification_origin((select e.profile_id from public.employees e where e.id = p_employee_id)) = 'store_manager'
      and exists (select 1 from public.role_assignments r join public.stores s on s.area_id = r.area_id
                  where r.profile_id = p_caller and r.role = 'area_manager' and r.revoked_at is null
                    and s.id = p_store_id) then 'area_manager'
    when p_status = 'escalated'
      and app_private.justification_origin((select e.profile_id from public.employees e where e.id = p_employee_id)) = 'employee'
      and exists (select 1 from public.role_assignments r join public.stores s on s.area_id = r.area_id
                  where r.profile_id = p_caller and r.role = 'area_manager' and r.revoked_at is null
                    and s.id = p_store_id) then 'area_manager'
    else null
  end
$$;
revoke all on function app_private.justification_review_path(uuid,text,uuid,uuid) from public, anon, authenticated;

-- Escalation is exclusively a Store Manager action on a pending ordinary employee justification
-- in the Store Manager's own store. Master and Area Manager can never escalate.
create or replace function app_private.justification_can_escalate(
  p_caller uuid, p_status text, p_employee_id uuid, p_store_id uuid
) returns boolean language sql stable security definer set search_path = '' as $$
  select p_caller is not null
    and p_status = 'pending'
    and not exists (select 1 from public.role_assignments r
                    where r.profile_id = p_caller and r.role = 'master' and r.revoked_at is null)
    and not exists (select 1 from public.employees e where e.id = p_employee_id and e.profile_id = p_caller)
    and exists (select 1 from public.employees e where e.id = p_employee_id and e.store_id = p_store_id)
    and app_private.justification_origin((select e.profile_id from public.employees e where e.id = p_employee_id)) = 'employee'
    and exists (select 1 from public.role_assignments r
                where r.profile_id = p_caller and r.role = 'store_manager'
                  and r.store_id = p_store_id and r.revoked_at is null)
$$;
revoke all on function app_private.justification_can_escalate(uuid,text,uuid,uuid) from public, anon, authenticated;

-- Read scope used by the listing RPC. Own history is always visible; role scopes add the
-- Master (all), Area Manager (assigned area) and Store Manager (assigned store) views.
create or replace function app_private.justification_visible(p_caller uuid, p_employee_id uuid, p_store_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_caller is not null and (
    exists (select 1 from public.employees e where e.id = p_employee_id and e.profile_id = p_caller)
    or exists (select 1 from public.role_assignments r
               where r.profile_id = p_caller and r.role = 'master' and r.revoked_at is null)
    or exists (select 1 from public.role_assignments r
               where r.profile_id = p_caller and r.role = 'store_manager'
                 and r.store_id = p_store_id and r.revoked_at is null)
    or exists (select 1 from public.role_assignments r join public.stores s on s.area_id = r.area_id
               where r.profile_id = p_caller and r.role = 'area_manager' and r.revoked_at is null
                 and s.id = p_store_id)
  )
$$;
revoke all on function app_private.justification_visible(uuid,uuid,uuid) from public, anon, authenticated;

create or replace function app_private.justification_store_visible(p_caller uuid, p_store_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_caller is not null and (
    exists (select 1 from public.role_assignments r
            where r.profile_id = p_caller and r.role = 'master' and r.revoked_at is null)
    or exists (select 1 from public.role_assignments r
               where r.profile_id = p_caller and r.role = 'store_manager'
                 and r.store_id = p_store_id and r.revoked_at is null)
    or exists (select 1 from public.role_assignments r join public.stores s on s.area_id = r.area_id
               where r.profile_id = p_caller and r.role = 'area_manager' and r.revoked_at is null
                 and s.id = p_store_id)
    or exists (select 1 from public.employees e
               where e.profile_id = p_caller and e.store_id = p_store_id)
  )
$$;
revoke all on function app_private.justification_store_visible(uuid,uuid) from public, anon, authenticated;

-- ===== 3. Listing RPC (server decides visibility and capabilities) =====
create or replace function public.rpc_list_justifications(
  p_status text default null,
  p_store_id uuid default null,
  p_employee_id uuid default null,
  p_limit integer default 50,
  p_offset integer default 0
) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_caller uuid := app.current_profile_id();
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 200);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_store uuid;
  v_rows jsonb;
  v_total integer;
begin
  if v_caller is null then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_status is not null and p_status not in ('pending','escalated','approved','rejected') then
    raise exception 'invalid status' using errcode = '22023';
  end if;
  if p_store_id is not null and not app_private.justification_store_visible(v_caller, p_store_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_employee_id is not null then
    select e.store_id into v_store from public.employees e where e.id = p_employee_id;
    if v_store is null or not app_private.justification_visible(v_caller, p_employee_id, v_store) then
      raise exception 'forbidden' using errcode = '42501';
    end if;
  end if;

  select coalesce(jsonb_agg(q.row order by q.created_at desc, q.id), '[]'::jsonb), coalesce(max(q.total), 0)
    into v_rows, v_total
  from (
    select j.created_at, j.id, count(*) over()::integer as total,
      jsonb_build_object(
        'id', j.id,
        'employee_id', j.employee_id,
        'employee_name', ep.full_name,
        'staff_id', e.staff_id::text,
        'store_id', j.store_id,
        'store_name', s.name,
        'store_name_ar', s.name_ar,
        'area_id', s.area_id,
        'kind', j.kind,
        'reason', j.reason,
        'status', j.status,
        'created_at', j.created_at,
        'origin_role', app_private.justification_origin(e.profile_id),
        'reviewed_by', j.reviewed_by,
        'reviewer_name', rp.full_name,
        'reviewed_at', j.reviewed_at,
        'review_comment', j.review_comment,
        'escalated_by', j.escalated_by,
        'escalator_name', xp.full_name,
        'escalated_at', j.escalated_at,
        'escalation_reason', j.escalation_reason,
        'can_review', app_private.justification_review_path(v_caller, j.status, j.employee_id, j.store_id) is not null,
        'can_escalate', app_private.justification_can_escalate(v_caller, j.status, j.employee_id, j.store_id)
      ) as row
    from public.business_justifications j
    join public.employees e on e.id = j.employee_id
    join public.profiles ep on ep.id = e.profile_id
    join public.stores s on s.id = j.store_id
    left join public.profiles rp on rp.id = j.reviewed_by
    left join public.profiles xp on xp.id = j.escalated_by
    where app_private.justification_visible(v_caller, j.employee_id, j.store_id)
      and (p_status is null or j.status = p_status)
      and (p_store_id is null or j.store_id = p_store_id)
      and (p_employee_id is null or j.employee_id = p_employee_id)
    order by j.created_at desc, j.id
    offset v_offset limit v_limit
  ) q;

  return jsonb_build_object('rows', v_rows, 'total', v_total, 'limit', v_limit, 'offset', v_offset);
end $$;

-- ===== 4. Decision RPC =====
create or replace function public.rpc_review_justification(p_id uuid, p_decision text, p_comment text default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_caller uuid := app.current_profile_id();
  j public.business_justifications%rowtype;
  v_comment text;
  v_path text;
begin
  if v_caller is null then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_id is null then raise exception 'invalid request' using errcode = '22023'; end if;
  if p_decision is null or p_decision not in ('approved','rejected') then
    raise exception 'invalid decision' using errcode = '22023';
  end if;
  v_comment := nullif(btrim(coalesce(p_comment, '')), '');
  if p_decision = 'rejected' and v_comment is null then
    raise exception 'rejection comment required' using errcode = '22023';
  end if;
  if v_comment is not null and char_length(v_comment) > 2000 then
    raise exception 'comment too long' using errcode = '22023';
  end if;

  select * into j from public.business_justifications b where b.id = p_id for update;
  if not found then raise exception 'forbidden' using errcode = '42501'; end if;

  v_path := app_private.justification_review_path(v_caller, j.status, j.employee_id, j.store_id);
  if v_path is null then raise exception 'forbidden' using errcode = '42501'; end if;

  update public.business_justifications
     set status = p_decision,
         reviewed_by = v_caller,
         reviewed_at = now(),
         review_comment = v_comment
   where id = j.id;

  perform app_private.write_audit_as(v_caller, 'justification.' || p_decision, 'business_justification', j.id::text,
    jsonb_build_object(
      'employee_id', j.employee_id,
      'store_id', j.store_id,
      'from_status', j.status,
      'to_status', p_decision,
      'reviewer_path', v_path,
      'comment', v_comment
    ));

  return jsonb_build_object(
    'ok', true,
    'id', j.id,
    'status', p_decision,
    'reviewed_by', v_caller,
    'reviewed_at', now(),
    'review_comment', v_comment
  );
end $$;

-- ===== 5. Escalation RPC =====
create or replace function public.rpc_escalate_justification(p_id uuid, p_explanation text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_caller uuid := app.current_profile_id();
  j public.business_justifications%rowtype;
  v_note text;
begin
  if v_caller is null then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_id is null then raise exception 'invalid request' using errcode = '22023'; end if;
  v_note := nullif(btrim(coalesce(p_explanation, '')), '');
  if v_note is null then raise exception 'escalation explanation required' using errcode = '22023'; end if;
  if char_length(v_note) > 2000 then raise exception 'explanation too long' using errcode = '22023'; end if;

  select * into j from public.business_justifications b where b.id = p_id for update;
  if not found then raise exception 'forbidden' using errcode = '42501'; end if;

  if not app_private.justification_can_escalate(v_caller, j.status, j.employee_id, j.store_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  update public.business_justifications
     set status = 'escalated',
         escalated_by = v_caller,
         escalated_at = now(),
         escalation_reason = v_note
   where id = j.id;

  perform app_private.write_audit_as(v_caller, 'justification.escalated', 'business_justification', j.id::text,
    jsonb_build_object(
      'employee_id', j.employee_id,
      'store_id', j.store_id,
      'from_status', j.status,
      'to_status', 'escalated',
      'reviewer_path', 'store_manager',
      'explanation', v_note
    ));

  return jsonb_build_object(
    'ok', true,
    'id', j.id,
    'status', 'escalated',
    'escalated_by', v_caller,
    'escalated_at', now(),
    'escalation_reason', v_note
  );
end $$;

-- ===== 6. ACL: clients read only; review state is changed exclusively through the RPCs =====
revoke all on public.business_justifications from public, anon, authenticated;
grant select on public.business_justifications to authenticated;

revoke all on function public.rpc_list_justifications(text,uuid,uuid,integer,integer),
  public.rpc_review_justification(uuid,text,text),
  public.rpc_escalate_justification(uuid,text) from public, anon;
grant execute on function public.rpc_list_justifications(text,uuid,uuid,integer,integer),
  public.rpc_review_justification(uuid,text,text),
  public.rpc_escalate_justification(uuid,text) to authenticated;
