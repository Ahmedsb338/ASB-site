-- DRY RUN: applies migrations 0014-0018 inside ONE transaction, tests all four roles on real data, then aborts so NOTHING is committed.
-- Expected: an error whose message lists results; every line must start with PASS.
begin;
create or replace function public.rpc_set_attendance_policy(p_late_after_min integer, p_max_accuracy_m integer, p_checkin_before_min integer, p_checkout_after_min integer) returns void
language plpgsql security definer set search_path = '' as $$
declare v_rows integer;
begin
  if not app.is_master() then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.attendance_policy
     set late_justification_after_min = p_late_after_min,
         max_accuracy_m = p_max_accuracy_m,
         checkin_open_before_min = p_checkin_before_min,
         checkout_open_after_min = p_checkout_after_min,
         updated_at = now()
   where id;
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then raise exception 'attendance policy singleton row missing' using errcode = 'P0002'; end if;
  perform app_private.write_audit('attendance_policy.update', 'attendance_policy', 'singleton', jsonb_build_object('late_after_min', p_late_after_min, 'max_accuracy_m', p_max_accuracy_m, 'checkin_before_min', p_checkin_before_min, 'checkout_after_min', p_checkout_after_min));
end $$;
create or replace function app_private.normalize_schedule_code(p_code text) returns text
language sql immutable parallel safe set search_path = '' as $$
  select btrim(upper(regexp_replace(btrim(coalesce(p_code, '')), '[\s\-]+', '_', 'g')), '_')
$$;
revoke all on function app_private.normalize_schedule_code(text) from public, anon, authenticated;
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
drop policy if exists schedule_select on public.schedule_entries;
create policy schedule_select on public.schedule_entries for select to authenticated using (app.can_view_employee_schedule(employee_id));
drop policy if exists uploads_select on public.schedule_uploads;
create policy uploads_select on public.schedule_uploads for select to authenticated using (app.can_view_store_schedule(store_id));
drop policy if exists history_select on public.schedule_entry_history;
create policy history_select on public.schedule_entry_history for select to authenticated using (
  exists (select 1 from public.employees e where e.id = schedule_entry_history.employee_id and app.can_view_store_schedule(e.store_id)));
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
create or replace function public.rpc_list_schedule_uploads()
returns table(upload_id uuid, store_id uuid, store_name text, file_name text, month date, status text, row_count integer, inserted_count integer, replaced_count integer, uploaded_by_name text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select u.id, u.store_id, s.name, u.file_name, u.month, u.status, u.row_count, u.inserted_count, u.replaced_count, p.full_name, u.created_at
  from public.schedule_uploads u join public.stores s on s.id = u.store_id join public.profiles p on p.id = u.uploaded_by
  where app.can_view_store_schedule(u.store_id) order by u.created_at desc limit 50
$$;
revoke all on function public.svc_store_roster(uuid,uuid), public.svc_create_schedule_upload(uuid,uuid,text,text,date,jsonb),
  public.svc_confirm_schedule_upload(uuid,uuid,boolean), public.svc_cancel_schedule_upload(uuid,uuid) from public, anon, authenticated;
grant execute on function public.svc_store_roster(uuid,uuid), public.svc_create_schedule_upload(uuid,uuid,text,text,date,jsonb),
  public.svc_confirm_schedule_upload(uuid,uuid,boolean), public.svc_cancel_schedule_upload(uuid,uuid) to service_role;
revoke all on function public.rpc_list_schedule_uploads() from public, anon;
grant execute on function public.rpc_list_schedule_uploads() to authenticated;
alter table public.schedule_entry_history
  add column if not exists change_kind text not null default 'upload_replace' check (change_kind in ('upload_replace','cell_edit','cell_clear')),
  add column if not exists new_shift_id uuid,
  add column if not exists new_leave_status text;
create or replace function app_private.schedule_history_immutable() returns trigger language plpgsql set search_path = '' as $$
begin raise exception 'schedule_entry_history is append-only' using errcode = '42501'; end $$;
drop trigger if exists trg_sched_history_append_only on public.schedule_entry_history;
create trigger trg_sched_history_append_only before update or delete on public.schedule_entry_history for each row execute function app_private.schedule_history_immutable();
revoke all on function app_private.schedule_history_immutable() from public, anon, authenticated;
create or replace function public.rpc_set_schedule_cell(p_employee_id uuid, p_work_date date, p_code text, p_expected_code text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_caller uuid := app.current_profile_id();
  emp public.employees%rowtype;
  v_today date := (now() at time zone 'Africa/Cairo')::date;
  v_new text := app_private.normalize_schedule_code(p_code);
  v_exp text := app_private.normalize_schedule_code(p_expected_code);
  v_cur text; se public.schedule_entries%rowtype; sd public.shift_definitions%rowtype; v_entry uuid;
begin
  if v_caller is null then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_employee_id is null or p_work_date is null then raise exception 'invalid request' using errcode = '22023'; end if;
  select * into emp from public.employees e where e.id = p_employee_id;
  if not found or not app_private.caller_manages_store_schedule(v_caller, emp.store_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  if emp.status <> 'active' then return jsonb_build_object('ok', false, 'code', 'EMPLOYEE_INACTIVE'); end if;
  if not exists (select 1 from public.stores s where s.id = emp.store_id and s.status = 'active') then return jsonb_build_object('ok', false, 'code', 'STORE_INACTIVE'); end if;
  if p_work_date < v_today then return jsonb_build_object('ok', false, 'code', 'DATE_IN_PAST'); end if;
  if p_work_date > v_today + 400 then return jsonb_build_object('ok', false, 'code', 'DATE_TOO_FAR'); end if;
  if v_new <> '' and v_new not in ('ANNUAL_LEAVE', 'SICK_LEAVE') then
    select * into sd from public.shift_definitions d where d.code = v_new;
    if not found then return jsonb_build_object('ok', false, 'code', 'UNKNOWN_CODE', 'value', left(v_new, 30)); end if;
    if not sd.active then return jsonb_build_object('ok', false, 'code', 'SHIFT_INACTIVE', 'value', v_new); end if;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_employee_id::text || ':' || p_work_date::text, 0));
  select * into se from public.schedule_entries s where s.employee_id = p_employee_id and s.work_date = p_work_date for update;
  v_entry := case when found then se.id end;
  v_cur := case when v_entry is null then '' else coalesce((select d.code from public.shift_definitions d where d.id = se.shift_id), se.leave_status, '') end;
  if v_cur <> v_exp then return jsonb_build_object('ok', false, 'code', 'STALE_ENTRY', 'current', v_cur); end if;
  if v_cur = v_new then return jsonb_build_object('ok', true, 'changed', false, 'code', v_cur); end if;
  if exists (select 1 from public.attendance_events a where a.employee_id = p_employee_id and (a.business_date = p_work_date or (v_entry is not null and a.schedule_entry_id = v_entry))) then
    return jsonb_build_object('ok', false, 'code', 'HAS_ATTENDANCE');
  end if;
  if v_new = '' then
    insert into public.schedule_entry_history(entry_id, employee_id, work_date, shift_id, leave_status, replaced_by, change_kind)
      values (v_entry, p_employee_id, p_work_date, se.shift_id, se.leave_status, v_caller, 'cell_clear');
    delete from public.schedule_entries where id = v_entry;
  elsif v_entry is null then
    insert into public.schedule_entries(employee_id, work_date, shift_id, leave_status, created_by)
      values (p_employee_id, p_work_date, sd.id, case when v_new in ('ANNUAL_LEAVE','SICK_LEAVE') then v_new end, v_caller) returning id into v_entry;
    insert into public.schedule_entry_history(entry_id, employee_id, work_date, shift_id, leave_status, replaced_by, change_kind, new_shift_id, new_leave_status)
      values (v_entry, p_employee_id, p_work_date, null, null, v_caller, 'cell_edit', sd.id, case when v_new in ('ANNUAL_LEAVE','SICK_LEAVE') then v_new end);
  else
    insert into public.schedule_entry_history(entry_id, employee_id, work_date, shift_id, leave_status, replaced_by, change_kind, new_shift_id, new_leave_status)
      values (v_entry, p_employee_id, p_work_date, se.shift_id, se.leave_status, v_caller, 'cell_edit', sd.id, case when v_new in ('ANNUAL_LEAVE','SICK_LEAVE') then v_new end);
    update public.schedule_entries set shift_id = sd.id, leave_status = case when v_new in ('ANNUAL_LEAVE','SICK_LEAVE') then v_new end, created_by = v_caller where id = v_entry;
  end if;
  perform app_private.write_audit(case when v_new = '' then 'schedule.cell_cleared' else 'schedule.cell_edit' end, 'schedule_entry', v_entry::text,
    jsonb_build_object('store_id', emp.store_id, 'employee_id', p_employee_id, 'work_date', p_work_date, 'from', nullif(v_cur, ''), 'to', nullif(v_new, '')));
  return jsonb_build_object('ok', true, 'changed', true, 'code', v_new, 'entry_id', v_entry);
end $$;
create or replace function public.rpc_schedule_month(p_store_id uuid, p_month date)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_from date; v_to date;
begin
  if p_store_id is null or p_month is null then raise exception 'invalid request' using errcode = '22023'; end if;
  if not app.can_view_store_schedule(p_store_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  v_from := date_trunc('month', p_month)::date; v_to := (v_from + interval '1 month')::date;
  return jsonb_build_object(
    'store', (select jsonb_build_object('id', s.id, 'name', s.name) from public.stores s where s.id = p_store_id),
    'month', v_from,
    'can_manage', app.manages_store_schedule(p_store_id),
    'today', (now() at time zone 'Africa/Cairo')::date,
    'shifts', (select coalesce(jsonb_agg(jsonb_build_object('code', d.code, 'name', d.name, 'start', d.start_time, 'end', d.end_time, 'active', d.active) order by d.code), '[]'::jsonb) from public.shift_definitions d),
    'employees', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'staff_id', e.staff_id::text, 'name', p.full_name) order by e.staff_id::text), '[]'::jsonb)
                  from public.employees e join public.profiles p on p.id = e.profile_id where e.store_id = p_store_id and e.status = 'active'),
    'entries', (select coalesce(jsonb_agg(jsonb_build_object('employee_id', s.employee_id, 'date', s.work_date, 'code', coalesce(d.code, s.leave_status),
                       'has_attendance', exists (select 1 from public.attendance_events a where a.employee_id = s.employee_id and (a.business_date = s.work_date or a.schedule_entry_id = s.id)))), '[]'::jsonb)
                from public.schedule_entries s join public.employees e on e.id = s.employee_id left join public.shift_definitions d on d.id = s.shift_id
                where e.store_id = p_store_id and s.work_date >= v_from and s.work_date < v_to));
end $$;
revoke all on function public.rpc_set_schedule_cell(uuid,date,text,text), public.rpc_schedule_month(uuid,date) from public, anon;
grant execute on function public.rpc_set_schedule_cell(uuid,date,text,text), public.rpc_schedule_month(uuid,date) to authenticated;
create or replace function public.rpc_dashboard_summary(p_store_id uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_caller uuid := app.current_profile_id();
  v_today date := (now() at time zone 'Africa/Cairo')::date;
  v_from date := (now() at time zone 'Africa/Cairo')::date - 6;
  v_scope uuid[]; v_sched uuid[];
  v_emp int; v_in int; v_late int; v_late_min int; v_early int; v_open int;
  v_in7 int; v_late7 int; v_trend jsonb; v_rank jsonb; v_sch jsonb;
begin
  if v_caller is null then raise exception 'forbidden' using errcode = '42501'; end if;
  select coalesce(array_agg(s.id), '{}') into v_scope from public.stores s
   where s.status = 'active' and app.can_access_store(s.id) and (p_store_id is null or s.id = p_store_id);
  if coalesce(cardinality(v_scope), 0) = 0 then raise exception 'forbidden' using errcode = '42501'; end if;
  select count(*) into v_emp from public.employees e where e.store_id = any(v_scope) and e.status = 'active';
  select count(distinct a.employee_id), count(*) filter (where a.late_minutes > 0), coalesce(sum(a.late_minutes), 0)
    into v_in, v_late, v_late_min
    from public.attendance_events a where a.store_id = any(v_scope) and a.business_date = v_today and a.event_type = 'check_in';
  select count(*) into v_early from public.attendance_events a
   where a.store_id = any(v_scope) and a.business_date = v_today and a.event_type = 'check_out' and a.early_minutes > 0;
  select count(*) into v_open from public.attendance_events ci
   where ci.store_id = any(v_scope) and ci.business_date = v_today and ci.event_type = 'check_in'
     and not exists (select 1 from public.attendance_events co where co.employee_id = ci.employee_id and co.business_date = ci.business_date and co.event_type = 'check_out');
  select count(*), count(*) filter (where a.late_minutes > 0) into v_in7, v_late7
    from public.attendance_events a where a.store_id = any(v_scope) and a.event_type = 'check_in' and a.business_date between v_from and v_today;
  select coalesce(jsonb_agg(jsonb_build_object('date', d.day, 'check_ins', coalesce(x.c, 0), 'late', coalesce(x.l, 0)) order by d.day), '[]'::jsonb) into v_trend
    from generate_series(v_from, v_today, interval '1 day') as g(ts)
    cross join lateral (select g.ts::date as day) d
    left join (select a.business_date, count(*) c, count(*) filter (where a.late_minutes > 0) l from public.attendance_events a
               where a.store_id = any(v_scope) and a.event_type = 'check_in' and a.business_date between v_from and v_today group by a.business_date) x on x.business_date = d.day;
  select coalesce(jsonb_agg(jsonb_build_object('store_id', r.id, 'store_code', r.store_code, 'name', r.name, 'name_ar', r.name_ar, 'check_ins', r.c, 'late', r.l,
           'punctuality_pct', case when r.c > 0 then round(100.0 * (r.c - r.l) / r.c, 1) end) order by case when r.c > 0 then (r.c - r.l)::numeric / r.c end desc nulls last, r.store_code), '[]'::jsonb) into v_rank
    from (select s.id, s.store_code, s.name, s.name_ar, count(a.id) c, count(a.id) filter (where a.late_minutes > 0) l
          from public.stores s left join public.attendance_events a on a.store_id = s.id and a.event_type = 'check_in' and a.business_date between v_from and v_today
          where s.id = any(v_scope) group by s.id, s.store_code, s.name, s.name_ar) r;
  select coalesce(array_agg(x), '{}') into v_sched from unnest(v_scope) x where app.can_view_store_schedule(x);
  if coalesce(cardinality(v_sched), 0) = 0 then
    v_sch := jsonb_build_object('available', false, 'reason', 'not_authorized');
  else
    select jsonb_build_object('available', true,
      'scheduled_today', count(*) filter (where se.shift_id is not null),
      'on_leave_today', count(*) filter (where se.leave_status is not null),
      'absent_today', count(*) filter (where se.shift_id is not null
          and not exists (select 1 from public.attendance_events a where a.employee_id = se.employee_id and a.business_date = v_today and a.event_type = 'check_in')
          and ((v_today + (case when sd.end_time <= sd.start_time then 1 else 0 end))::timestamp + sd.end_time) at time zone 'Africa/Cairo' < now()))
      into v_sch
      from public.schedule_entries se join public.employees e on e.id = se.employee_id and e.status = 'active'
      left join public.shift_definitions sd on sd.id = se.shift_id
      where e.store_id = any(v_sched) and se.work_date = v_today;
  end if;
  return jsonb_build_object(
    'generated_at', now(), 'today', v_today, 'range_from', v_from, 'range_to', v_today, 'stores_in_scope', cardinality(v_scope),
    'facts', jsonb_build_object('employees_total', v_emp, 'checked_in_today', v_in, 'late_today', v_late, 'late_minutes_today', v_late_min,
                                'early_departures_today', v_early, 'missing_checkout_today', v_open, 'check_ins_7d', v_in7, 'late_7d', v_late7),
    'calculated', jsonb_build_object('punctuality_pct_7d', case when v_in7 > 0 then round(100.0 * (v_in7 - v_late7) / v_in7, 1) end),
    'schedule', v_sch,
    'trend', v_trend, 'branches', v_rank);
end $$;
create or replace function public.rpc_attendance_report(p_from date, p_to date, p_store_id uuid default null, p_area_id uuid default null, p_employee_id uuid default null)
returns table(staff_id text, employee_name text, store_code text, store_name text, area_code text, business_date date,
              check_in_local timestamp, check_out_local timestamp, late_minutes integer, early_minutes integer, status text, shift_code text)
language plpgsql stable security definer set search_path = '' as $$
declare v_caller uuid := app.current_profile_id(); v_scope uuid[];
begin
  if v_caller is null then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 92 then raise exception 'invalid range' using errcode = '22023'; end if;
  select coalesce(array_agg(s.id), '{}') into v_scope from public.stores s
   where app.can_access_store(s.id) and (p_store_id is null or s.id = p_store_id) and (p_area_id is null or s.area_id = p_area_id);
  if coalesce(cardinality(v_scope), 0) = 0 then raise exception 'forbidden' using errcode = '42501'; end if;
  return query
    select e.staff_id::text, p.full_name::text, s.store_code::text, s.name::text, ar.code::text, ci.business_date,
           (ci.server_ts at time zone 'Africa/Cairo'), (co.server_ts at time zone 'Africa/Cairo'), ci.late_minutes::integer, coalesce(co.early_minutes, 0)::integer,
           (case when co.id is null then 'missing_checkout' when ci.late_minutes > 0 then 'late' else 'on_time' end)::text,
           (case when app.can_view_store_schedule(s.id) then sd.code end)::text
      from public.attendance_events ci
      join public.employees e on e.id = ci.employee_id join public.profiles p on p.id = e.profile_id
      join public.stores s on s.id = ci.store_id join public.areas ar on ar.id = s.area_id
      left join public.attendance_events co on co.employee_id = ci.employee_id and co.business_date = ci.business_date and co.event_type = 'check_out'
      left join public.schedule_entries se on se.id = ci.schedule_entry_id left join public.shift_definitions sd on sd.id = se.shift_id
     where ci.event_type = 'check_in' and ci.business_date between p_from and p_to and ci.store_id = any(v_scope)
       and (p_employee_id is null or ci.employee_id = p_employee_id)
     order by ci.business_date, e.staff_id::text
     limit 20000;
end $$;
revoke all on function public.rpc_dashboard_summary(uuid), public.rpc_attendance_report(date,date,uuid,uuid,uuid) from public, anon;
grant execute on function public.rpc_dashboard_summary(uuid), public.rpc_attendance_report(date,date,uuid,uuid,uuid) to authenticated;
create or replace function public.rpc_update_my_profile(p_display_name text, p_phone text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := app.current_profile_id(); v_name text := nullif(btrim(p_display_name), ''); v_phone text := nullif(btrim(p_phone), '');
begin
  if v_me is null then raise exception 'forbidden' using errcode = '42501'; end if;
  if v_name is not null and char_length(v_name) > 100 then raise exception 'invalid display name' using errcode = '22023'; end if;
  if v_phone is not null and v_phone !~ '^\+?[0-9]{7,15}$' then raise exception 'invalid phone' using errcode = '22023'; end if;
  update public.profiles set display_name = v_name, phone = v_phone, updated_at = now() where id = v_me;
  perform app_private.write_audit('profile.update', 'profile', v_me::text, jsonb_build_object('fields', jsonb_build_array('display_name', 'phone')));
end $$;
revoke all on function public.rpc_update_my_profile(text, text) from public, anon;
grant execute on function public.rpc_update_my_profile(text, text) to authenticated;
create function public.zz_log(t text) returns void language plpgsql as $f$ begin perform set_config('t.res', coalesce(current_setting('t.res',true),'')||t||E'\n', true); end $f$;
create function public.zz_rec(lbl text, v text, expected text) returns void language plpgsql as $f$ begin perform public.zz_log(case when v is not distinct from expected then 'PASS ' else 'FAIL ' end||lbl||' ['||coalesce(v,'null')||']'); end $f$;
create function public.zz_ok(lbl text, v text, ok boolean) returns void language plpgsql as $f$ begin perform public.zz_log(case when ok then 'PASS ' else 'FAIL ' end||lbl||' ['||coalesce(v,'null')||']'); end $f$;
create function public.zz_err(lbl text, q text, st text) returns void language plpgsql as $f$ begin execute q; perform public.zz_log('FAIL '||lbl||' [no error]');
exception when others then perform public.zz_log(case when sqlstate=st then 'PASS ' else 'FAIL ' end||lbl||' ['||sqlstate||' '||sqlerrm||']'); end $f$;
create function public.zz_as(who text) returns void language plpgsql as $f$ begin reset role; if who<>'postgres' then perform set_config('request.jwt.claims', json_build_object('sub', current_setting('t.'||who||'_uid'), 'role','authenticated')::text, true); set local role authenticated; end if; end $f$;
select set_config('t.master_uid', (select p.auth_user_id::text from public.role_assignments r join public.profiles p on p.id=r.profile_id where r.role='master' and r.revoked_at is null limit 1), true), set_config('t.am_uid', (select p.auth_user_id::text from public.role_assignments r join public.profiles p on p.id=r.profile_id where r.role='area_manager' and r.revoked_at is null limit 1), true), set_config('t.sm_uid', (select p.auth_user_id::text from public.role_assignments r join public.profiles p on p.id=r.profile_id where r.role='store_manager' and r.revoked_at is null limit 1), true), set_config('t.emp_uid', (select p.auth_user_id::text from public.role_assignments r join public.profiles p on p.id=r.profile_id where r.role='employee' and r.revoked_at is null limit 1), true);
select set_config('t.store', (select r.store_id::text from public.role_assignments r where r.role='store_manager' and r.revoked_at is null limit 1), true);
select set_config('t.emp_id', (select e.id::text from public.employees e join public.profiles p on p.id=e.profile_id where p.auth_user_id=current_setting('t.emp_uid')::uuid limit 1), true), set_config('t.sm_emp_id', (select e.id::text from public.employees e join public.profiles p on p.id=e.profile_id where p.auth_user_id=current_setting('t.sm_uid')::uuid limit 1), true);
select set_config('t.emp_staff', (select staff_id::text from public.employees where id=current_setting('t.emp_id')::uuid), true), set_config('t.shift_am', (select id::text from public.shift_definitions where code='AM' and active limit 1), true);
select public.zz_ok('identities resolved (4 users, store, 2 employee rows, AM shift)', null, current_setting('t.master_uid') is not null and current_setting('t.am_uid') is not null and current_setting('t.sm_uid') is not null and current_setting('t.emp_uid') is not null and current_setting('t.store') is not null and current_setting('t.emp_id') is not null and current_setting('t.sm_emp_id') is not null and current_setting('t.shift_am') is not null);
select public.zz_rec('normalize_schedule_code', app_private.normalize_schedule_code(' support-am ')||'/'||app_private.normalize_schedule_code('Annual Leave')||'/'||app_private.normalize_schedule_code('pm'), 'SUPPORT_AM/ANNUAL_LEAVE/PM');
insert into public.schedule_entries(employee_id, work_date, shift_id) values (current_setting('t.emp_id')::uuid, ((now() at time zone 'Africa/Cairo')::date + 1), current_setting('t.shift_am')::uuid), (current_setting('t.sm_emp_id')::uuid, ((now() at time zone 'Africa/Cairo')::date + 1), current_setting('t.shift_am')::uuid);
select set_config('t.exp_am', (select count(*) from public.schedule_entries se join public.employees e on e.id=se.employee_id join public.stores s on s.id=e.store_id join public.role_assignments r on r.area_id=s.area_id and r.role='area_manager' and r.revoked_at is null)::text, true), set_config('t.exp_sm', (select count(*) from public.schedule_entries se join public.employees e on e.id=se.employee_id where e.store_id=current_setting('t.store')::uuid)::text, true), set_config('t.audit0', (select count(*) from public.audit_logs)::text, true), set_config('t.pol', (select row_to_json(p)::text from public.attendance_policy p), true), set_config('t.roles0', (select string_agg(role::text, ',' order by role::text) from public.role_assignments where revoked_at is null)::text, true);
select public.zz_as('master');
select public.zz_rec('0014 master saves policy with CURRENT values (no net change)', (select public.rpc_set_attendance_policy((current_setting('t.pol')::json->>'late_justification_after_min')::int,(current_setting('t.pol')::json->>'max_accuracy_m')::int,(current_setting('t.pol')::json->>'checkin_open_before_min')::int,(current_setting('t.pol')::json->>'checkout_open_after_min')::int))::text, '');
select public.zz_err('0014 invalid value rejected by CHECK', $q$select public.rpc_set_attendance_policy(-1, 50, 60, 240)$q$, '23514');
select public.zz_as('am'); select public.zz_err('0014 am cannot update policy', $q$select public.rpc_set_attendance_policy(15, 50, 60, 240)$q$, '42501');
select public.zz_as('sm'); select public.zz_err('0014 sm cannot update policy', $q$select public.rpc_set_attendance_policy(15, 50, 60, 240)$q$, '42501');
select public.zz_as('emp'); select public.zz_err('0014 emp cannot update policy', $q$select public.rpc_set_attendance_policy(15, 50, 60, 240)$q$, '42501');
select public.zz_as('master'); select public.zz_rec('0015 master reads 0 schedule entries',(select count(*) from public.schedule_entries)::text,'0'); select public.zz_rec('0015 master reads 0 upload records',(select count(*) from public.schedule_uploads)::text,'0'); select public.zz_rec('0015 master reads 0 history rows',(select count(*) from public.schedule_entry_history)::text,'0');
select public.zz_as('am'); select public.zz_rec('0015 area manager reads own-area entries only',(select count(*) from public.schedule_entries)::text,current_setting('t.exp_am'));
select public.zz_as('sm'); select public.zz_rec('0015 store manager reads own-store entries only',(select count(*) from public.schedule_entries)::text,current_setting('t.exp_sm'));
select public.zz_as('emp'); select public.zz_rec('0015 employee reads own schedule only',(select count(*) from public.schedule_entries)::text,'1'); select public.zz_rec('0015 employee reads no history',(select count(*) from public.schedule_entry_history)::text,'0');
select public.zz_err('0015 employee has no direct write path', $q$insert into public.schedule_entries(employee_id, work_date, shift_id) values (current_setting('t.emp_id')::uuid, current_date + 40, current_setting('t.shift_am')::uuid)$q$, '42501');
select public.zz_as('postgres');
select public.zz_err('0015 svc_store_roster denied for master', $q$select public.svc_store_roster(current_setting('t.master_uid')::uuid, current_setting('t.store')::uuid)$q$, '42501');
select public.zz_err('0015 svc_store_roster denied for am', $q$select public.svc_store_roster(current_setting('t.am_uid')::uuid, current_setting('t.store')::uuid)$q$, '42501');
select public.zz_err('0015 svc_store_roster denied for emp', $q$select public.svc_store_roster(current_setting('t.emp_uid')::uuid, current_setting('t.store')::uuid)$q$, '42501');
select public.zz_ok('0015 svc_store_roster allowed for own-store manager', null, jsonb_array_length(public.svc_store_roster(current_setting('t.sm_uid')::uuid, current_setting('t.store')::uuid)->'employees') >= 1);
select public.zz_err('0015 upload denied for master', $q$select public.svc_create_schedule_upload(current_setting('t.master_uid')::uuid, current_setting('t.store')::uuid, 'x.xlsx', repeat('a',64), date_trunc('month', ((now() at time zone 'Africa/Cairo')::date + 2))::date, jsonb_build_array(jsonb_build_object('staff_id', lower(current_setting('t.emp_staff')), 'work_date', ((now() at time zone 'Africa/Cairo')::date + 2), 'code', ' am ')))$q$, '42501');
select public.zz_err('0015 upload denied for am', $q$select public.svc_create_schedule_upload(current_setting('t.am_uid')::uuid, current_setting('t.store')::uuid, 'x.xlsx', repeat('a',64), date_trunc('month', ((now() at time zone 'Africa/Cairo')::date + 2))::date, jsonb_build_array(jsonb_build_object('staff_id', lower(current_setting('t.emp_staff')), 'work_date', ((now() at time zone 'Africa/Cairo')::date + 2), 'code', ' am ')))$q$, '42501');
select public.zz_rec('0015 upload allowed for store manager (lower-case staff id, " am " code)', (public.svc_create_schedule_upload(current_setting('t.sm_uid')::uuid, current_setting('t.store')::uuid, 'x.xlsx', repeat('b',64), date_trunc('month', ((now() at time zone 'Africa/Cairo')::date + 2))::date, jsonb_build_array(jsonb_build_object('staff_id', lower(current_setting('t.emp_staff')), 'work_date', ((now() at time zone 'Africa/Cairo')::date + 2), 'code', ' am ')))->>'row_count'), '1');
select set_config('t.upl', (select id::text from public.schedule_uploads order by created_at desc limit 1), true);
select public.zz_err('0015 confirm denied for master', $q$select public.svc_confirm_schedule_upload(current_setting('t.master_uid')::uuid, current_setting('t.upl')::uuid, false)$q$, '42501'); select public.zz_err('0015 cancel denied for master', $q$select public.svc_cancel_schedule_upload(current_setting('t.master_uid')::uuid, current_setting('t.upl')::uuid)$q$, '42501');
select public.zz_err('0015 confirm denied for am', $q$select public.svc_confirm_schedule_upload(current_setting('t.am_uid')::uuid, current_setting('t.upl')::uuid, false)$q$, '42501'); select public.zz_err('0015 cancel denied for am', $q$select public.svc_cancel_schedule_upload(current_setting('t.am_uid')::uuid, current_setting('t.upl')::uuid)$q$, '42501');
select public.zz_rec('0015 confirm allowed for store manager', (public.svc_confirm_schedule_upload(current_setting('t.sm_uid')::uuid, current_setting('t.upl')::uuid, false)->>'ok'), 'true');
select public.zz_as('master'); select public.zz_rec('0015 master: upload list empty',(select count(*) from public.rpc_list_schedule_uploads())::text,'0');
select public.zz_as('sm'); select public.zz_ok('0015 store manager sees own upload', null, (select count(*) from public.rpc_list_schedule_uploads()) >= 1);
select public.zz_as('master'); select public.zz_err('0016 master cannot edit a cell', $q$select public.rpc_set_schedule_cell(current_setting('t.emp_id')::uuid, ((now() at time zone 'Africa/Cairo')::date + 1) + 1, 'am', '')$q$, '42501');
select public.zz_as('am'); select public.zz_err('0016 am cannot edit a cell', $q$select public.rpc_set_schedule_cell(current_setting('t.emp_id')::uuid, ((now() at time zone 'Africa/Cairo')::date + 1) + 1, 'am', '')$q$, '42501');
select public.zz_as('emp'); select public.zz_err('0016 emp cannot edit a cell', $q$select public.rpc_set_schedule_cell(current_setting('t.emp_id')::uuid, ((now() at time zone 'Africa/Cairo')::date + 1) + 1, 'am', '')$q$, '42501');
select public.zz_as('master'); select public.zz_err('0016 master denied month view', $q$select public.rpc_schedule_month(current_setting('t.store')::uuid, ((now() at time zone 'Africa/Cairo')::date + 1))$q$, '42501');
select public.zz_as('am'); select public.zz_rec('0016 area manager month view is read-only', (public.rpc_schedule_month(current_setting('t.store')::uuid, ((now() at time zone 'Africa/Cairo')::date + 1))->>'can_manage'), 'false');
select public.zz_as('sm'); select public.zz_rec('0016 store manager month view can_manage', (public.rpc_schedule_month(current_setting('t.store')::uuid, ((now() at time zone 'Africa/Cairo')::date + 1))->>'can_manage'), 'true');
select public.zz_rec('0016 create cell (lower-case code)', (public.rpc_set_schedule_cell(current_setting('t.emp_id')::uuid, ((now() at time zone 'Africa/Cairo')::date + 1) + 3, 'am', '')->>'code'), 'AM');
select public.zz_rec('0016 stale value rejected', (public.rpc_set_schedule_cell(current_setting('t.emp_id')::uuid, ((now() at time zone 'Africa/Cairo')::date + 1) + 3, 'annual leave', '')->>'code'), 'STALE_ENTRY');
select public.zz_rec('0016 mixed-case leave accepted', (public.rpc_set_schedule_cell(current_setting('t.emp_id')::uuid, ((now() at time zone 'Africa/Cairo')::date + 1) + 3, 'Annual Leave', 'am')->>'code'), 'ANNUAL_LEAVE');
select public.zz_rec('0016 unknown code rejected', (public.rpc_set_schedule_cell(current_setting('t.emp_id')::uuid, ((now() at time zone 'Africa/Cairo')::date + 1) + 3, 'xx', 'annual_leave')->>'code'), 'UNKNOWN_CODE');
select public.zz_rec('0016 past date rejected', (public.rpc_set_schedule_cell(current_setting('t.emp_id')::uuid, (now() at time zone 'Africa/Cairo')::date - 1, 'am', '')->>'code'), 'DATE_IN_PAST');
select public.zz_rec('0016 clear cell', (public.rpc_set_schedule_cell(current_setting('t.emp_id')::uuid, ((now() at time zone 'Africa/Cairo')::date + 1) + 3, '', 'ANNUAL_LEAVE')->>'ok'), 'true');
select public.zz_as('postgres'); select public.zz_rec('0016 history kept (create, change, clear)',(select count(*) from public.schedule_entry_history where change_kind in ('cell_edit','cell_clear'))::text,'3'); select public.zz_err('0016 history is append-only', $q$delete from public.schedule_entry_history$q$, '42501');
select public.zz_as('emp'); select public.zz_err('0017 employee denied dashboard', $q$select public.rpc_dashboard_summary()$q$, '42501'); select public.zz_err('0017 employee denied report', $q$select * from public.rpc_attendance_report(current_date - 3, current_date)$q$, '42501');
select public.zz_as('master'); select public.zz_rec('0017 master: schedule-derived metrics unavailable', (public.rpc_dashboard_summary()->'schedule'->>'available'), 'false'); select public.zz_ok('0017 master report runs', null, (select count(*) from public.rpc_attendance_report(current_date - 6, current_date)) >= 0); select public.zz_err('0017 range over 92 days rejected', $q$select * from public.rpc_attendance_report(current_date - 200, current_date)$q$, '22023');
select public.zz_as('sm'); select public.zz_rec('0017 store manager: schedule metrics available', (public.rpc_dashboard_summary()->'schedule'->>'available'), 'true');
select public.zz_as('am'); select public.zz_ok('0017 area manager dashboard runs', null, (public.rpc_dashboard_summary()->>'stores_in_scope')::int >= 1);
select public.zz_as('emp'); select public.zz_rec('0018 employee updates own display name and phone', (public.rpc_update_my_profile('Dry Run', '+201000000000'))::text, ''); select public.zz_err('0018 invalid phone rejected', $q$select public.rpc_update_my_profile('x', 'abc')$q$, '22023');
select public.zz_as('postgres'); select public.zz_rec('0018 only display_name and phone changed', (select display_name||'|'||phone from public.profiles p where p.auth_user_id=current_setting('t.emp_uid')::uuid), 'Dry Run|+201000000000'); select public.zz_rec('0018 role assignments untouched', (select string_agg(role::text, ',' order by role::text) from public.role_assignments where revoked_at is null), current_setting('t.roles0'));
select public.zz_as('master'); select public.zz_ok('area create: master creates area ZZ-DRYRUN', (public.rpc_create_area('ZZ-DRYRUN','Dry run area','منطقة تجريبية', null))::text, true);
select public.zz_as('am'); select public.zz_err('area create: area manager denied', $q$select public.rpc_create_area('ZZ-DRYRUN2','x',null,null)$q$, '42501');
select public.zz_as('sm'); select public.zz_err('branch create: store manager denied', $q$select public.rpc_create_store('ZZ-S','x',30.0,31.0,100,(select id from public.areas limit 1), null)$q$, '42501');
select public.zz_as('postgres'); select public.zz_ok('audit trail written inside the transaction', null, (select count(*) from public.audit_logs) > current_setting('t.audit0')::int);
do $z$ begin raise exception E'DRY RUN RESULTS (transaction aborted on purpose; nothing is committed)\n%', current_setting('t.res'); end $z$;
rollback;
