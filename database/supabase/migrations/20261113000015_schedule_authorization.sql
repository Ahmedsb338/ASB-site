-- 0015: schedule-specific authorization (owner-approved FINAL matrix).
-- STATUS: PREPARED LOCALLY. NOT APPLIED. NOT PRODUCTION-READY: live definitions of the objects replaced below are UNVERIFIED
-- (no live SQL was authorized; two live-only migrations exist, so repo/live drift is possible). Compare before applying.
--
--   Role (database)        view schedules                upload/replace Excel   edit a cell
--   master  ("HR")         DENIED (entries/history/uploads/roster)   DENIED      DENIED
--   area_manager           stores of its assigned area, read-only    DENIED      DENIED
--   store_manager          own store only                            own store   own store
--   employee               own schedule only                         DENIED      DENIED
--
-- Design:
--  * New schedule-only helpers. app_private.caller_can_access_store() and app.can_access_store()/can_access_employee() are NOT
--    changed, so branch, employee, invitation, attendance and shift permissions are unaffected.
--  * A profile holding an active `master` role gets no schedule access at all, even if it also holds another role or an employee
--    row ("no role may gain permissions because of another role/label").
--  * The attendance engine reads schedule_entries inside SECURITY DEFINER functions and is not affected by RLS changes.
--  * Clients still have SELECT only on schedule tables; there is no client write path.
--
-- Rollback (restores the 0012/0013 behavior; re-opens master/area-manager upload and master viewing):
--   drop policy schedule_select on public.schedule_entries; create policy schedule_select on public.schedule_entries for select to authenticated using (app.can_access_employee(employee_id));
--   drop policy uploads_select on public.schedule_uploads;  create policy uploads_select  on public.schedule_uploads  for select to authenticated using (app.can_access_store(store_id));
--   drop policy history_select on public.schedule_entry_history; create policy history_select on public.schedule_entry_history for select to authenticated using (app.can_access_employee(employee_id));
--   then re-create svc_store_roster / svc_create_schedule_upload / svc_confirm_schedule_upload / svc_cancel_schedule_upload / rpc_list_schedule_uploads
--   from 20261111000013_schedule_upload_engine.sql.

-- ===== canonical schedule-code normalization (single definition; mirrors grid.ts normCode and the mobile client) =====
-- "am", "Pm", "support am", "Support-PM", " annual leave " -> AM, PM, SUPPORT_AM, SUPPORT_PM, ANNUAL_LEAVE. Language never matters: codes are fixed identifiers.
create or replace function app_private.normalize_schedule_code(p_code text) returns text
language sql immutable parallel safe set search_path = '' as $$
  select btrim(upper(regexp_replace(btrim(coalesce(p_code, '')), '[\s\-]+', '_', 'g')), '_')
$$;
revoke all on function app_private.normalize_schedule_code(text) from public, anon, authenticated;

-- ===== private helpers (take the caller's profile id; used by service-role RPCs and wrapped for RLS) =====
create or replace function app_private.caller_is_master(p_caller uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.role_assignments r where r.profile_id = p_caller and r.role = 'master' and r.revoked_at is null)
$$;

create or replace function app_private.caller_manages_store_schedule(p_caller uuid, p_store uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_caller is not null and not app_private.caller_is_master(p_caller)
     and exists (select 1 from public.role_assignments r
                 where r.profile_id = p_caller and r.role = 'store_manager' and r.store_id = p_store and r.revoked_at is null)
$$;

create or replace function app_private.caller_can_view_store_schedule(p_caller uuid, p_store uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_caller is not null and not app_private.caller_is_master(p_caller)
     and (app_private.caller_manages_store_schedule(p_caller, p_store)
          or exists (select 1 from public.role_assignments r join public.stores s on s.area_id = r.area_id
                     where r.profile_id = p_caller and r.role = 'area_manager' and r.revoked_at is null and s.id = p_store))
$$;

create or replace function app_private.caller_can_view_employee_schedule(p_caller uuid, p_employee uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_caller is not null and not app_private.caller_is_master(p_caller)
     and exists (select 1 from public.employees e
                 where e.id = p_employee
                   and (e.profile_id = p_caller or app_private.caller_can_view_store_schedule(p_caller, e.store_id)))
$$;

-- ===== app-level wrappers for RLS and authenticated RPCs (identity = auth.uid() via app.current_profile_id()) =====
create or replace function app.can_view_store_schedule(p_store_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app_private.caller_can_view_store_schedule(app.current_profile_id(), p_store_id)
$$;
create or replace function app.manages_store_schedule(p_store_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app_private.caller_manages_store_schedule(app.current_profile_id(), p_store_id)
$$;
create or replace function app.can_view_employee_schedule(p_employee_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app_private.caller_can_view_employee_schedule(app.current_profile_id(), p_employee_id)
$$;

revoke all on function app_private.caller_is_master(uuid), app_private.caller_manages_store_schedule(uuid,uuid),
  app_private.caller_can_view_store_schedule(uuid,uuid), app_private.caller_can_view_employee_schedule(uuid,uuid) from public, anon, authenticated;
revoke all on function app.can_view_store_schedule(uuid), app.manages_store_schedule(uuid), app.can_view_employee_schedule(uuid) from public, anon;
grant execute on function app.can_view_store_schedule(uuid), app.manages_store_schedule(uuid), app.can_view_employee_schedule(uuid) to authenticated;

-- ===== RLS: read paths =====
drop policy if exists schedule_select on public.schedule_entries;
create policy schedule_select on public.schedule_entries for select to authenticated using (app.can_view_employee_schedule(employee_id));

drop policy if exists uploads_select on public.schedule_uploads;
create policy uploads_select on public.schedule_uploads for select to authenticated using (app.can_view_store_schedule(store_id));

-- History is management information (previous versions of a manager-edited schedule): store manager / area manager only.
drop policy if exists history_select on public.schedule_entry_history;
create policy history_select on public.schedule_entry_history for select to authenticated using (
  exists (select 1 from public.employees e where e.id = schedule_entry_history.employee_id and app.can_view_store_schedule(e.store_id)));

-- ===== service-role RPCs used by the schedule-import Edge Function: Store Manager of that store only =====
create or replace function public.svc_store_roster(p_caller_auth uuid, p_store_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_caller uuid := app_private.caller_profile(p_caller_auth);
begin
  if v_caller is null or not app_private.caller_manages_store_schedule(v_caller, p_store_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  return jsonb_build_object(
    'employees', (select coalesce(jsonb_agg(e.staff_id::text), '[]'::jsonb) from public.employees e where e.store_id = p_store_id and e.status = 'active'),
    'shifts', (select coalesce(jsonb_agg(jsonb_build_object('code', d.code, 'active', d.active)), '[]'::jsonb) from public.shift_definitions d));
end $$;

create or replace function public.svc_create_schedule_upload(p_caller_auth uuid, p_store_id uuid, p_file_name text, p_file_sha256 text, p_month date, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_caller uuid := app_private.caller_profile(p_caller_auth); v_upload uuid; v_n int; v_total int; v_ident int; v_att int;
begin
  if v_caller is null or not app_private.caller_manages_store_schedule(v_caller, p_store_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  if not exists (select 1 from public.stores s where s.id = p_store_id and s.status = 'active') then raise exception 'invalid store' using errcode = '22023'; end if;
  if p_month is null or p_month <> date_trunc('month', p_month)::date then raise exception 'invalid month' using errcode = '22023'; end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 or jsonb_array_length(p_rows) > 10000 then raise exception 'invalid rows' using errcode = '22023'; end if;
  insert into public.schedule_uploads(store_id, uploaded_by, file_name, file_sha256, month, row_count)
    values (p_store_id, v_caller, left(p_file_name, 200), p_file_sha256, p_month, jsonb_array_length(p_rows)) returning id into v_upload;
  insert into public.schedule_upload_rows(upload_id, employee_id, work_date, shift_id, leave_status)
  select v_upload, e.id, (r->>'work_date')::date, sd.id, case when app_private.normalize_schedule_code(r->>'code') in ('ANNUAL_LEAVE','SICK_LEAVE') then app_private.normalize_schedule_code(r->>'code') end
  from jsonb_array_elements(p_rows) r
  join public.employees e on lower(e.staff_id::text) = lower(r->>'staff_id') and e.store_id = p_store_id and e.status = 'active'
  left join public.shift_definitions sd on sd.code = app_private.normalize_schedule_code(r->>'code') and sd.active
  where (sd.id is not null or app_private.normalize_schedule_code(r->>'code') in ('ANNUAL_LEAVE','SICK_LEAVE'))
    and (r->>'work_date')::date >= p_month and (r->>'work_date')::date < (p_month + interval '1 month')::date;
  get diagnostics v_n = row_count;
  if v_n <> jsonb_array_length(p_rows) then raise exception 'rows could not be resolved' using errcode = '22023'; end if;
  select count(*), count(*) filter (where se.shift_id is not distinct from r.shift_id and se.leave_status is not distinct from r.leave_status),
         count(*) filter (where (se.shift_id is distinct from r.shift_id or se.leave_status is distinct from r.leave_status)
                           and exists (select 1 from public.attendance_events a where a.schedule_entry_id = se.id))
    into v_total, v_ident, v_att
  from public.schedule_upload_rows r join public.schedule_entries se on se.employee_id = r.employee_id and se.work_date = r.work_date where r.upload_id = v_upload;
  update public.schedule_uploads set conflict_count = v_total - v_ident where id = v_upload;
  perform app_private.write_audit_as(v_caller, 'schedule.upload_preview', 'schedule_upload', v_upload::text,
    jsonb_build_object('store_id', p_store_id, 'month', p_month, 'rows', v_n, 'changed_conflicts', v_total - v_ident));
  return jsonb_build_object('upload_id', v_upload, 'row_count', v_n, 'conflicts', jsonb_build_object('existing', v_total, 'identical', v_ident, 'changed', v_total - v_ident, 'with_attendance', v_att));
end $$;

create or replace function public.svc_confirm_schedule_upload(p_caller_auth uuid, p_upload_id uuid, p_replace boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_caller uuid := app_private.caller_profile(p_caller_auth); up public.schedule_uploads%rowtype; v_changed int; v_att int; v_inserted int; v_replaced int; v_unchanged int;
begin
  if v_caller is null then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into up from public.schedule_uploads u where u.id = p_upload_id for update;
  if not found or not app_private.caller_manages_store_schedule(v_caller, up.store_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  if up.status <> 'preview' then raise exception 'UPLOAD_NOT_PENDING'; end if;
  if up.created_at < now() - interval '1 hour' then
    update public.schedule_uploads set status = 'expired' where id = up.id;
    return jsonb_build_object('ok', false, 'code', 'UPLOAD_EXPIRED');
  end if;
  select count(*) filter (where se.shift_id is distinct from r.shift_id or se.leave_status is distinct from r.leave_status),
         count(*) filter (where (se.shift_id is distinct from r.shift_id or se.leave_status is distinct from r.leave_status)
                           and exists (select 1 from public.attendance_events a where a.schedule_entry_id = se.id)),
         count(*) filter (where se.shift_id is not distinct from r.shift_id and se.leave_status is not distinct from r.leave_status)
    into v_changed, v_att, v_unchanged
  from public.schedule_upload_rows r join public.schedule_entries se on se.employee_id = r.employee_id and se.work_date = r.work_date where r.upload_id = up.id;
  if v_att > 0 then return jsonb_build_object('ok', false, 'code', 'CONFLICT_HAS_ATTENDANCE', 'count', v_att); end if;
  if v_changed > 0 and not coalesce(p_replace, false) then return jsonb_build_object('ok', false, 'code', 'CONFLICTS_REQUIRE_REPLACE', 'count', v_changed); end if;
  insert into public.schedule_entry_history(entry_id, employee_id, work_date, shift_id, leave_status, replaced_by_upload, replaced_by)
  select se.id, se.employee_id, se.work_date, se.shift_id, se.leave_status, up.id, v_caller
  from public.schedule_upload_rows r join public.schedule_entries se on se.employee_id = r.employee_id and se.work_date = r.work_date
  where r.upload_id = up.id and (se.shift_id is distinct from r.shift_id or se.leave_status is distinct from r.leave_status);
  update public.schedule_entries se set shift_id = r.shift_id, leave_status = r.leave_status, created_by = v_caller
  from public.schedule_upload_rows r
  where r.upload_id = up.id and se.employee_id = r.employee_id and se.work_date = r.work_date
    and (se.shift_id is distinct from r.shift_id or se.leave_status is distinct from r.leave_status);
  get diagnostics v_replaced = row_count;
  insert into public.schedule_entries(employee_id, work_date, shift_id, leave_status, created_by)
  select r.employee_id, r.work_date, r.shift_id, r.leave_status, v_caller from public.schedule_upload_rows r
  where r.upload_id = up.id and not exists (select 1 from public.schedule_entries se where se.employee_id = r.employee_id and se.work_date = r.work_date);
  get diagnostics v_inserted = row_count;
  update public.schedule_uploads set status = 'confirmed', confirmed_at = now(), inserted_count = v_inserted, replaced_count = v_replaced, unchanged_count = v_unchanged where id = up.id;
  perform app_private.write_audit_as(v_caller, 'schedule.upload_confirmed', 'schedule_upload', up.id::text,
    jsonb_build_object('store_id', up.store_id, 'month', up.month, 'inserted', v_inserted, 'replaced', v_replaced, 'unchanged', v_unchanged));
  return jsonb_build_object('ok', true, 'inserted', v_inserted, 'replaced', v_replaced, 'unchanged', v_unchanged);
end $$;

create or replace function public.svc_cancel_schedule_upload(p_caller_auth uuid, p_upload_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_caller uuid := app_private.caller_profile(p_caller_auth); up public.schedule_uploads%rowtype;
begin
  if v_caller is null then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into up from public.schedule_uploads u where u.id = p_upload_id for update;
  if not found or not app_private.caller_manages_store_schedule(v_caller, up.store_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  if up.status = 'preview' then
    update public.schedule_uploads set status = 'cancelled' where id = up.id;
    delete from public.schedule_upload_rows where upload_id = up.id;
    perform app_private.write_audit_as(v_caller, 'schedule.upload_cancelled', 'schedule_upload', up.id::text, '{}'::jsonb);
  end if;
end $$;

-- Upload records: store manager (own store) and area manager (assigned area, read-only); never master.
create or replace function public.rpc_list_schedule_uploads()
returns table(upload_id uuid, store_id uuid, store_name text, file_name text, month date, status text, row_count integer, inserted_count integer, replaced_count integer, uploaded_by_name text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select u.id, u.store_id, s.name, u.file_name, u.month, u.status, u.row_count, u.inserted_count, u.replaced_count, p.full_name, u.created_at
  from public.schedule_uploads u join public.stores s on s.id = u.store_id join public.profiles p on p.id = u.uploaded_by
  where app.can_view_store_schedule(u.store_id) order by u.created_at desc limit 50
$$;

-- ACL: create or replace keeps existing grants; restated explicitly so this file is self-describing and idempotent.
revoke all on function public.svc_store_roster(uuid,uuid), public.svc_create_schedule_upload(uuid,uuid,text,text,date,jsonb),
  public.svc_confirm_schedule_upload(uuid,uuid,boolean), public.svc_cancel_schedule_upload(uuid,uuid) from public, anon, authenticated;
grant execute on function public.svc_store_roster(uuid,uuid), public.svc_create_schedule_upload(uuid,uuid,text,text,date,jsonb),
  public.svc_confirm_schedule_upload(uuid,uuid,boolean), public.svc_cancel_schedule_upload(uuid,uuid) to service_role;
revoke all on function public.rpc_list_schedule_uploads() from public, anon;
grant execute on function public.rpc_list_schedule_uploads() to authenticated;
