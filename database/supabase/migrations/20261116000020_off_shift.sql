-- 0020: OFF = monthly non-working day, distinct from ANNUAL_LEAVE and SICK_LEAVE.
-- STATUS: PREPARED LOCALLY. NOT APPLIED. NOT EXECUTED (no Postgres in the authoring sandbox). REQUIRES YOUR EXPLICIT APPROVAL: it alters two live constraints and replaces
-- four live functions, including the attendance evaluation function app_private.att_evaluate (attendance core).
--
-- Exact changes
--  1. schedule_entries.leave_status and schedule_upload_rows.leave_status CHECK: ('ANNUAL_LEAVE','SICK_LEAVE') -> ('ANNUAL_LEAVE','SICK_LEAVE','OFF').
--     The existing rule "exactly one of shift_id / leave_status" is unchanged: OFF has no shift, so it is stored as a leave_status value.
--  2. app_private.att_evaluate: ONE changed line. A check-in on an entry without a shift now returns code DAY_OFF when the entry is OFF
--     (any other leave still returns ON_APPROVED_LEAVE). OFF has no shift, so it can never produce lateness; check-in is rejected; check-out logic is untouched.
--  3. svc_create_schedule_upload and rpc_set_schedule_cell: accept 'OFF' next to the two leave codes (same case-insensitive normalization as every other code).
--  4. rpc_dashboard_summary: on_leave_today now counts ONLY annual/sick leave; new key off_today counts OFF. Absence ("absent_today") already counts only entries with a shift,
--     so OFF never creates an absence.
-- Before applying: compare live md5(prosrc) of the four functions with the repository (see database/deploy), run the rolled-back dry run, then apply.
-- Rollback: re-apply 0012/0015/0016/0017 function definitions and restore the two CHECK constraints to ('ANNUAL_LEAVE','SICK_LEAVE') (first delete any OFF entries).
do $m$
declare r record;
begin
  for r in select c.conrelid::regclass as tbl, c.conname from pg_constraint c
            where c.contype = 'c' and c.conrelid in ('public.schedule_entries'::regclass, 'public.schedule_upload_rows'::regclass)
              and pg_get_constraintdef(c.oid) like '%ANNUAL_LEAVE%' loop
    execute format('alter table %s drop constraint %I', r.tbl, r.conname);
    execute format('alter table %s add constraint %I check (leave_status in (''ANNUAL_LEAVE'',''SICK_LEAVE'',''OFF''))', r.tbl, r.conname);
  end loop;
end $m$;

create or replace function app_private.att_evaluate(p_emp uuid, p_event_type text, p_now timestamptz) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare pol public.attendance_policy%rowtype; v_today date; se public.schedule_entries%rowtype; sh public.shift_definitions%rowtype;
        v_bd date; v_start timestamptz; v_end timestamptz; v_late int := 0; v_early int := 0;
begin
  select * into pol from public.attendance_policy limit 1;
  v_today := (p_now at time zone 'Africa/Cairo')::date;
  if p_event_type = 'check_out' then
    select s.* into se from public.attendance_events ae join public.schedule_entries s on s.id = ae.schedule_entry_id
     where ae.employee_id = p_emp and ae.event_type = 'check_in'
       and not exists (select 1 from public.attendance_events o where o.employee_id = p_emp and o.event_type = 'check_out' and o.business_date = ae.business_date)
     order by ae.business_date desc limit 1;
    if not found then
      if exists (select 1 from public.attendance_events o where o.employee_id = p_emp and o.event_type = 'check_out' and o.business_date >= v_today - 1)
        then return jsonb_build_object('code', 'ALREADY_CHECKED_OUT'); end if;
      return jsonb_build_object('code', 'NO_CHECK_IN');
    end if;
    v_bd := se.work_date;
  else
    select s.* into se from public.schedule_entries s where s.employee_id = p_emp and s.work_date = v_today;
    if found then v_bd := v_today;
    else
      select s.* into se from public.schedule_entries s join public.shift_definitions d on d.id = s.shift_id
       where s.employee_id = p_emp and s.work_date = v_today - 1 and d.end_time <= d.start_time;
      if not found then return jsonb_build_object('code', 'NO_SCHEDULE'); end if;
      v_bd := v_today - 1;
    end if;
    if se.shift_id is null then return jsonb_build_object('code', case when se.leave_status = 'OFF' then 'DAY_OFF' else 'ON_APPROVED_LEAVE' end); end if;
    if exists (select 1 from public.attendance_events o where o.employee_id = p_emp and o.event_type = 'check_in' and o.business_date = v_bd)
      then return jsonb_build_object('code', 'ALREADY_CHECKED_IN'); end if;
  end if;
  select * into sh from public.shift_definitions where id = se.shift_id;
  v_start := ((v_bd + sh.start_time)::timestamp) at time zone 'Africa/Cairo';
  v_end   := (((v_bd + case when sh.end_time <= sh.start_time then 1 else 0 end) + sh.end_time)::timestamp) at time zone 'Africa/Cairo';
  if p_event_type = 'check_in' then
    if p_now < v_start - make_interval(mins => pol.checkin_open_before_min) then return jsonb_build_object('code', 'TOO_EARLY'); end if;
    if p_now > v_end then return jsonb_build_object('code', 'SHIFT_ENDED'); end if;
    v_late := greatest(0, floor(extract(epoch from (p_now - v_start)) / 60))::int;
  else
    if p_now > v_end + make_interval(mins => pol.checkout_open_after_min) then return jsonb_build_object('code', 'CHECKOUT_WINDOW_CLOSED'); end if;
    v_early := greatest(0, ceil(extract(epoch from (v_end - p_now)) / 60))::int;
  end if;
  return jsonb_build_object('code', null, 'business_date', v_bd, 'schedule_entry_id', se.id, 'late_minutes', v_late, 'early_minutes', v_early,
    'requires_justification', (p_event_type = 'check_in' and v_late > pol.late_justification_after_min),
    'shift_start', v_start, 'shift_end', v_end);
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
  select v_upload, e.id, (r->>'work_date')::date, sd.id, case when app_private.normalize_schedule_code(r->>'code') in ('ANNUAL_LEAVE','SICK_LEAVE','OFF') then app_private.normalize_schedule_code(r->>'code') end
  from jsonb_array_elements(p_rows) r
  join public.employees e on lower(e.staff_id::text) = lower(r->>'staff_id') and e.store_id = p_store_id and e.status = 'active'
  left join public.shift_definitions sd on sd.code = app_private.normalize_schedule_code(r->>'code') and sd.active
  where (sd.id is not null or app_private.normalize_schedule_code(r->>'code') in ('ANNUAL_LEAVE','SICK_LEAVE','OFF'))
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
  if v_new <> '' and v_new not in ('ANNUAL_LEAVE', 'SICK_LEAVE', 'OFF') then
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
      values (p_employee_id, p_work_date, sd.id, case when v_new in ('ANNUAL_LEAVE','SICK_LEAVE','OFF') then v_new end, v_caller) returning id into v_entry;
    insert into public.schedule_entry_history(entry_id, employee_id, work_date, shift_id, leave_status, replaced_by, change_kind, new_shift_id, new_leave_status)
      values (v_entry, p_employee_id, p_work_date, null, null, v_caller, 'cell_edit', sd.id, case when v_new in ('ANNUAL_LEAVE','SICK_LEAVE','OFF') then v_new end);
  else
    insert into public.schedule_entry_history(entry_id, employee_id, work_date, shift_id, leave_status, replaced_by, change_kind, new_shift_id, new_leave_status)
      values (v_entry, p_employee_id, p_work_date, se.shift_id, se.leave_status, v_caller, 'cell_edit', sd.id, case when v_new in ('ANNUAL_LEAVE','SICK_LEAVE','OFF') then v_new end);
    update public.schedule_entries set shift_id = sd.id, leave_status = case when v_new in ('ANNUAL_LEAVE','SICK_LEAVE','OFF') then v_new end, created_by = v_caller where id = v_entry;
  end if;
  perform app_private.write_audit(case when v_new = '' then 'schedule.cell_cleared' else 'schedule.cell_edit' end, 'schedule_entry', v_entry::text,
    jsonb_build_object('store_id', emp.store_id, 'employee_id', p_employee_id, 'work_date', p_work_date, 'from', nullif(v_cur, ''), 'to', nullif(v_new, '')));
  return jsonb_build_object('ok', true, 'changed', true, 'code', v_new, 'entry_id', v_entry);
end $$;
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
      'on_leave_today', count(*) filter (where se.leave_status in ('ANNUAL_LEAVE','SICK_LEAVE')),
      'off_today', count(*) filter (where se.leave_status = 'OFF'),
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
