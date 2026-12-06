-- DRY RUN, BATCH 2 (migrations 0019-0024): applies all six inside ONE transaction, tests the real role holders, then aborts so NOTHING is committed.
-- UNTESTED HARNESS until it is run. Prerequisite: migrations 0014-0018 are already applied. Every result line must start with PASS.
begin;
create or replace function public.rpc_dashboard_segments()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_caller uuid := app.current_profile_id();
  v_today date := (now() at time zone 'Africa/Cairo')::date;
  v_from7 date := (now() at time zone 'Africa/Cairo')::date - 6;
  v_from30 date := (now() at time zone 'Africa/Cairo')::date - 29;
  v_scope uuid[]; v_show_areas boolean; v_areas jsonb := '[]'::jsonb; v_branches jsonb; v_emps jsonb;
begin
  if v_caller is null then raise exception 'forbidden' using errcode = '42501'; end if;
  select coalesce(array_agg(s.id), '{}') into v_scope from public.stores s where s.status = 'active' and app.can_access_store(s.id);
  if coalesce(cardinality(v_scope), 0) = 0 then raise exception 'forbidden' using errcode = '42501'; end if;
  v_show_areas := app.is_master() or exists (select 1 from public.role_assignments r where r.profile_id = v_caller and r.role = 'area_manager' and r.revoked_at is null);
  select coalesce(jsonb_agg(jsonb_build_object('store_id', q.id, 'store_code', q.store_code, 'name', q.name, 'name_ar', q.name_ar, 'area_id', q.area_id,
           'employees', q.emps, 'check_ins_7d', q.c7, 'late_7d', q.l7, 'late_minutes_7d', q.m7,
           'punctuality_pct', case when q.c7 > 0 then round(100.0 * (q.c7 - q.l7) / q.c7, 1) end, 'today_checked_in', q.tin, 'today_late', q.tlate) order by q.store_code), '[]'::jsonb)
    into v_branches
    from (select st.id, st.store_code::text as store_code, st.name::text as name, st.name_ar::text as name_ar, st.area_id,
                 (select count(*) from public.employees e where e.store_id = st.id and e.status = 'active') as emps,
                 count(ev.id) filter (where ev.business_date >= v_from7) as c7,
                 count(ev.id) filter (where ev.business_date >= v_from7 and ev.late_minutes > 0) as l7,
                 coalesce(sum(ev.late_minutes) filter (where ev.business_date >= v_from7 and ev.late_minutes > 0), 0) as m7,
                 count(distinct ev.employee_id) filter (where ev.business_date = v_today) as tin,
                 count(ev.id) filter (where ev.business_date = v_today and ev.late_minutes > 0) as tlate
            from public.stores st
            left join public.attendance_events ev on ev.store_id = st.id and ev.event_type = 'check_in' and ev.business_date between v_from30 and v_today
           where st.id = any(v_scope)
           group by st.id, st.store_code, st.name, st.name_ar, st.area_id) q;
  if v_show_areas then
    select coalesce(jsonb_agg(jsonb_build_object('area_id', a.id, 'code', a.code::text, 'name', a.name::text, 'name_ar', a.name_ar::text, 'branches', x.nb, 'employees', x.emps,
             'check_ins_7d', x.c7, 'late_7d', x.l7, 'late_minutes_7d', x.m7,
             'punctuality_pct', case when x.c7 > 0 then round(100.0 * (x.c7 - x.l7) / x.c7, 1) end, 'today_checked_in', x.tin) order by a.code), '[]'::jsonb)
      into v_areas
      from public.areas a
      join (select b.area_id, count(*) as nb, sum(b.employees) as emps, sum(b.check_ins_7d) as c7, sum(b.late_7d) as l7, sum(b.late_minutes_7d) as m7, sum(b.today_checked_in) as tin
              from jsonb_to_recordset(v_branches) as b(area_id uuid, employees int, check_ins_7d int, late_7d int, late_minutes_7d int, today_checked_in int)
             group by b.area_id) x on x.area_id = a.id;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('employee_id', q.id, 'staff_id', q.sid, 'name', q.fn, 'store_code', q.sc, 'check_ins_30d', q.c, 'late_30d', q.l, 'late_minutes_30d', q.m,
           'punctuality_pct', case when q.c > 0 then round(100.0 * (q.c - q.l) / q.c, 1) end) order by q.l desc, q.c desc, q.sid), '[]'::jsonb)
    into v_emps
    from (select e.id, e.staff_id::text as sid, p.full_name::text as fn, s.store_code::text as sc,
                 count(a.id) as c, count(a.id) filter (where a.late_minutes > 0) as l,
                 coalesce(sum(a.late_minutes) filter (where a.late_minutes > 0), 0) as m
            from public.employees e
            join public.profiles p on p.id = e.profile_id
            join public.stores s on s.id = e.store_id
            left join public.attendance_events a on a.employee_id = e.id and a.event_type = 'check_in' and a.business_date between v_from30 and v_today
           where e.store_id = any(v_scope) and e.status = 'active'
           group by e.id, e.staff_id, p.full_name, s.store_code
           order by count(a.id) filter (where a.late_minutes > 0) desc, count(a.id) desc, e.staff_id::text
           limit 50) q;
  return jsonb_build_object('generated_at', now(), 'today', v_today, 'range_7d_from', v_from7, 'range_30d_from', v_from30,
    'show_areas', v_show_areas, 'areas', v_areas, 'branches', v_branches, 'employees', v_emps);
end $$;
revoke all on function public.rpc_dashboard_segments() from public, anon;
grant execute on function public.rpc_dashboard_segments() to authenticated;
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
alter table public.business_justifications
  add column if not exists work_date date,
  add column if not exists submitted_by uuid references public.profiles(id),
  add column if not exists escalated boolean not null default false,
  add column if not exists escalated_at timestamptz,
  add column if not exists decided_by uuid references public.profiles(id),
  add column if not exists decided_at timestamptz,
  add column if not exists decision_note text;
do $m$
declare r record;
begin
  for r in select c.conname from pg_constraint c where c.conrelid = 'public.business_justifications'::regclass and c.contype = 'c' and pg_get_constraintdef(c.oid) like '%late_arrival%' loop
    execute format('alter table public.business_justifications drop constraint %I', r.conname);
  end loop;
  alter table public.business_justifications add constraint business_justifications_kind_check
    check (kind in ('late_arrival','early_departure','missed_check_in','missed_check_out','absence'));
end $m$;
create unique index if not exists business_justifications_one_manual_idx on public.business_justifications(employee_id, work_date, kind) where attendance_event_id is null and work_date is not null;
create table public.justification_events (
  id uuid primary key default gen_random_uuid(),
  justification_id uuid not null references public.business_justifications(id),
  action text not null check (action in ('submitted','approved','rejected','escalated')),
  actor_profile_id uuid not null references public.profiles(id),
  note text check (note is null or char_length(note) <= 1000),
  created_at timestamptz not null default now()
);
create index justification_events_j_idx on public.justification_events(justification_id, created_at);
alter table public.justification_events enable row level security;
revoke all on public.justification_events from anon, authenticated;
create or replace function app_private.justification_events_immutable() returns trigger language plpgsql set search_path = '' as $$
begin raise exception 'justification_events is append-only' using errcode = '42501'; end $$;
create trigger trg_justification_events_append_only before update or delete on public.justification_events for each row execute function app_private.justification_events_immutable();
revoke all on function app_private.justification_events_immutable() from public, anon, authenticated;
create or replace function app_private.excuse_employee_is_manager(p_employee uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.employees e join public.role_assignments r on r.profile_id = e.profile_id
                 where e.id = p_employee and r.role = 'store_manager' and r.revoked_at is null)
$$;
create or replace function app_private.excuse_can_view(p_caller uuid, p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_caller is not null and exists (
    select 1 from public.business_justifications j join public.employees e on e.id = j.employee_id join public.stores s on s.id = j.store_id
    where j.id = p_id and (
      e.profile_id = p_caller
      or (exists (select 1 from public.role_assignments r where r.profile_id = p_caller and r.role = 'store_manager' and r.revoked_at is null and r.store_id = j.store_id)
          and not app_private.excuse_employee_is_manager(j.employee_id))
      or (exists (select 1 from public.role_assignments r where r.profile_id = p_caller and r.role = 'area_manager' and r.revoked_at is null and r.area_id = s.area_id)
          and (j.escalated or app_private.excuse_employee_is_manager(j.employee_id)))))
$$;
create or replace function app_private.excuse_can_decide(p_caller uuid, p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_caller is not null and exists (
    select 1 from public.business_justifications j join public.employees e on e.id = j.employee_id join public.stores s on s.id = j.store_id
    where j.id = p_id and j.status = 'pending' and e.profile_id <> p_caller and (
      ((j.escalated or app_private.excuse_employee_is_manager(j.employee_id))
         and exists (select 1 from public.role_assignments r where r.profile_id = p_caller and r.role = 'area_manager' and r.revoked_at is null and r.area_id = s.area_id))
      or (not j.escalated and not app_private.excuse_employee_is_manager(j.employee_id)
         and exists (select 1 from public.role_assignments r where r.profile_id = p_caller and r.role = 'store_manager' and r.revoked_at is null and r.store_id = j.store_id))))
$$;
create or replace function app_private.excuse_can_escalate(p_caller uuid, p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_caller is not null and exists (
    select 1 from public.business_justifications j join public.employees e on e.id = j.employee_id
    where j.id = p_id and j.status = 'pending' and not j.escalated and e.profile_id <> p_caller
      and not app_private.excuse_employee_is_manager(j.employee_id)
      and exists (select 1 from public.role_assignments r where r.profile_id = p_caller and r.role = 'store_manager' and r.revoked_at is null and r.store_id = j.store_id))
$$;
revoke all on function app_private.excuse_employee_is_manager(uuid), app_private.excuse_can_view(uuid,uuid), app_private.excuse_can_decide(uuid,uuid), app_private.excuse_can_escalate(uuid,uuid) from public, anon, authenticated;
create or replace function public.rpc_submit_excuse(p_kind text, p_work_date date, p_reason text, p_event_id uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := app.current_profile_id(); emp public.employees%rowtype; ev public.attendance_events%rowtype; v_today date := (now() at time zone 'Africa/Cairo')::date; v_date date := p_work_date; v_id uuid; v_reason text := btrim(coalesce(p_reason, ''));
begin
  if v_me is null then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into emp from public.employees e where e.profile_id = v_me and e.status = 'active';
  if not found or not exists (select 1 from public.role_assignments r where r.profile_id = v_me and r.role in ('employee','store_manager') and r.revoked_at is null) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('absence','late_arrival','early_departure','missed_check_in','missed_check_out') then raise exception 'invalid kind' using errcode = '22023'; end if;
  if char_length(v_reason) < 3 or char_length(v_reason) > 1000 then raise exception 'invalid reason' using errcode = '22023'; end if;
  if p_event_id is not null then
    select * into ev from public.attendance_events a where a.id = p_event_id and a.employee_id = emp.id;
    if not found then raise exception 'forbidden' using errcode = '42501'; end if;
    v_date := ev.business_date;
  end if;
  if v_date is null or v_date > v_today or v_date < v_today - 30 then raise exception 'invalid date' using errcode = '22023'; end if;
  insert into public.business_justifications(employee_id, store_id, attendance_event_id, kind, reason, work_date, submitted_by)
    values (emp.id, emp.store_id, p_event_id, p_kind, v_reason, v_date, v_me) returning id into v_id;
  insert into public.justification_events(justification_id, action, actor_profile_id, note) values (v_id, 'submitted', v_me, null);
  perform app_private.write_audit('excuse.submit', 'justification', v_id::text, jsonb_build_object('kind', p_kind, 'work_date', v_date, 'store_id', emp.store_id));
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;
create or replace function public.rpc_list_excuses(p_status text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_me uuid := app.current_profile_id(); v_out jsonb;
begin
  if v_me is null then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_status is not null and p_status not in ('pending','approved','rejected') then raise exception 'invalid status' using errcode = '22023'; end if;
  select coalesce(jsonb_agg(q.x order by q.created desc), '[]'::jsonb) into v_out from (
    select j.created_at as created, jsonb_build_object(
      'id', j.id, 'kind', j.kind, 'status', j.status, 'reason', j.reason, 'escalated', j.escalated, 'created_at', j.created_at,
      'work_date', coalesce(j.work_date, (select a.business_date from public.attendance_events a where a.id = j.attendance_event_id), j.created_at::date),
      'staff_id', e.staff_id::text, 'employee_name', p.full_name::text, 'store_code', s.store_code::text,
      'is_mine', e.profile_id = v_me, 'employee_is_manager', app_private.excuse_employee_is_manager(j.employee_id),
      'decided_at', j.decided_at, 'decision_note', j.decision_note,
      'can_decide', app_private.excuse_can_decide(v_me, j.id), 'can_escalate', app_private.excuse_can_escalate(v_me, j.id)) as x
    from public.business_justifications j
    join public.employees e on e.id = j.employee_id join public.profiles p on p.id = e.profile_id join public.stores s on s.id = j.store_id
    where (p_status is null or j.status = p_status) and app_private.excuse_can_view(v_me, j.id)
    order by j.created_at desc limit 200) q;
  return v_out;
end $$;
create or replace function public.rpc_decide_excuse(p_id uuid, p_decision text, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := app.current_profile_id(); v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if v_me is null then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_decision is null or p_decision not in ('approved','rejected') then raise exception 'invalid decision' using errcode = '22023'; end if;
  if v_note is not null and char_length(v_note) > 1000 then raise exception 'invalid note' using errcode = '22023'; end if;
  perform 1 from public.business_justifications j where j.id = p_id for update;
  if not found or not app_private.excuse_can_decide(v_me, p_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.business_justifications set status = p_decision, decided_by = v_me, decided_at = now(), decision_note = v_note where id = p_id;
  insert into public.justification_events(justification_id, action, actor_profile_id, note) values (p_id, p_decision, v_me, v_note);
  perform app_private.write_audit('excuse.' || case p_decision when 'approved' then 'approve' else 'reject' end, 'justification', p_id::text, jsonb_build_object('decision', p_decision));
  return jsonb_build_object('ok', true);
end $$;
create or replace function public.rpc_escalate_excuse(p_id uuid, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := app.current_profile_id(); v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if v_me is null then raise exception 'forbidden' using errcode = '42501'; end if;
  if v_note is not null and char_length(v_note) > 1000 then raise exception 'invalid note' using errcode = '22023'; end if;
  perform 1 from public.business_justifications j where j.id = p_id for update;
  if not found or not app_private.excuse_can_escalate(v_me, p_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.business_justifications set escalated = true, escalated_at = now() where id = p_id;
  insert into public.justification_events(justification_id, action, actor_profile_id, note) values (p_id, 'escalated', v_me, v_note);
  perform app_private.write_audit('excuse.escalate', 'justification', p_id::text, '{}'::jsonb);
  return jsonb_build_object('ok', true);
end $$;
create or replace function public.rpc_excuse_history(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_me uuid := app.current_profile_id();
begin
  if v_me is null or not app_private.excuse_can_view(v_me, p_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('action', ev.action, 'actor', p.full_name::text, 'note', ev.note, 'at', ev.created_at) order by ev.created_at), '[]'::jsonb)
            from public.justification_events ev join public.profiles p on p.id = ev.actor_profile_id where ev.justification_id = p_id);
end $$;
revoke all on function public.rpc_submit_excuse(text,date,text,uuid), public.rpc_list_excuses(text), public.rpc_decide_excuse(uuid,text,text), public.rpc_escalate_excuse(uuid,text), public.rpc_excuse_history(uuid) from public, anon;
grant execute on function public.rpc_submit_excuse(text,date,text,uuid), public.rpc_list_excuses(text), public.rpc_decide_excuse(uuid,text,text), public.rpc_escalate_excuse(uuid,text), public.rpc_excuse_history(uuid) to authenticated;
create or replace function public.rpc_report_excuses(p_from date, p_to date, p_store_id uuid default null, p_area_id uuid default null, p_employee_id uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_caller uuid := app.current_profile_id(); v_scope uuid[];
begin
  if v_caller is null then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 92 then raise exception 'invalid range' using errcode = '22023'; end if;
  select coalesce(array_agg(s.id), '{}') into v_scope from public.stores s
   where app.can_access_store(s.id) and (p_store_id is null or s.id = p_store_id) and (p_area_id is null or s.area_id = p_area_id);
  if coalesce(cardinality(v_scope), 0) = 0 then raise exception 'forbidden' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('staff_id', q.sid, 'employee_name', q.fn, 'store_code', q.sc, 'kind', q.kind, 'work_date', q.d, 'reason', q.reason,
                  'status', q.status, 'escalated', q.escalated, 'decided_at', q.decided_at, 'decision_note', q.note) order by q.d, q.sid), '[]'::jsonb)
            from (select e.staff_id::text as sid, p.full_name::text as fn, s.store_code::text as sc, j.kind, w.d, j.reason, j.status, j.escalated, j.decided_at, j.decision_note as note
                    from public.business_justifications j
                    join public.employees e on e.id = j.employee_id
                    join public.profiles p on p.id = e.profile_id
                    join public.stores s on s.id = j.store_id
                    cross join lateral (select coalesce(j.work_date, (select a.business_date from public.attendance_events a where a.id = j.attendance_event_id), j.created_at::date) as d) w
                   where j.store_id = any(v_scope) and w.d between p_from and p_to and (p_employee_id is null or j.employee_id = p_employee_id)
                   order by w.d, e.staff_id::text limit 5000) q);
end $$;
revoke all on function public.rpc_report_excuses(date,date,uuid,uuid,uuid) from public, anon;
grant execute on function public.rpc_report_excuses(date,date,uuid,uuid,uuid) to authenticated;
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
create or replace function public.svc_get_passkey_for_login(p_credential_id text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('profile_id', c.profile_id, 'auth_user_id', p.auth_user_id, 'credential_id', c.credential_id, 'public_key', c.public_key, 'counter', c.counter, 'transports', c.transports)
  from app_private.passkey_credentials c join public.profiles p on p.id = c.profile_id
  where c.credential_id = p_credential_id and c.revoked_at is null and p.status = 'active' and p.auth_user_id is not null
    and exists (select 1 from public.role_assignments r where r.profile_id = p.id and r.revoked_at is null)
$$;
revoke all on function public.svc_create_login_challenge(text), public.svc_get_login_challenge(uuid), public.svc_consume_login_challenge(uuid), public.svc_get_passkey_for_login(text) from public, anon, authenticated;
grant execute on function public.svc_create_login_challenge(text), public.svc_get_login_challenge(uuid), public.svc_consume_login_challenge(uuid), public.svc_get_passkey_for_login(text) to service_role;
create or replace function public.rpc_set_user_status(p_profile_id uuid, p_action text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := app.current_profile_id(); tgt public.profiles%rowtype; v_store uuid; v_area uuid;
begin
  if v_me is null then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_action is null or p_action not in ('suspend','reactivate','remove') then raise exception 'invalid action' using errcode = '22023'; end if;
  if p_profile_id is null or p_profile_id = v_me then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into tgt from public.profiles p where p.id = p_profile_id for update;
  if not found then raise exception 'forbidden' using errcode = '42501'; end if;
  if exists (select 1 from public.role_assignments r where r.profile_id = tgt.id and r.role = 'master' and r.revoked_at is null) then raise exception 'forbidden' using errcode = '42501'; end if;
  if not app.is_master() then
    if exists (select 1 from public.role_assignments r where r.profile_id = tgt.id and r.role = 'area_manager' and r.revoked_at is null) then raise exception 'forbidden' using errcode = '42501'; end if;
    select e.store_id into v_store from public.employees e where e.profile_id = tgt.id limit 1;
    if v_store is null then select r.store_id into v_store from public.role_assignments r where r.profile_id = tgt.id and r.store_id is not null limit 1; end if;
    select s.area_id into v_area from public.stores s where s.id = v_store;
    if v_store is null or v_area is null or not exists (select 1 from public.role_assignments r where r.profile_id = v_me and r.role = 'area_manager' and r.revoked_at is null and r.area_id = v_area) then
      raise exception 'forbidden' using errcode = '42501';
    end if;
  end if;
  if p_action = 'suspend' then
    if tgt.status <> 'active' then return jsonb_build_object('ok', false, 'code', 'INVALID_STATE'); end if;
    update public.profiles set status = 'suspended', updated_at = now() where id = tgt.id;
  elsif p_action = 'reactivate' then
    if tgt.status <> 'suspended' then return jsonb_build_object('ok', false, 'code', 'INVALID_STATE'); end if;
    update public.profiles set status = 'active', updated_at = now() where id = tgt.id;
  else
    if tgt.status = 'deactivated' then return jsonb_build_object('ok', false, 'code', 'INVALID_STATE'); end if;
    update public.profiles set status = 'deactivated', updated_at = now() where id = tgt.id;
    update public.role_assignments set revoked_at = now() where profile_id = tgt.id and revoked_at is null;
    update public.employees set status = 'inactive' where profile_id = tgt.id;
  end if;
  perform app_private.write_audit('user.' || p_action, 'profile', tgt.id::text, jsonb_build_object('from', tgt.status));
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.rpc_set_user_status(uuid, text) from public, anon;
grant execute on function public.rpc_set_user_status(uuid, text) to authenticated;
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
select set_config('t.master_profile', (select p.id::text from public.profiles p where p.auth_user_id=current_setting('t.master_uid')::uuid), true), set_config('t.am_profile', (select p.id::text from public.profiles p where p.auth_user_id=current_setting('t.am_uid')::uuid), true), set_config('t.sm_profile', (select p.id::text from public.profiles p where p.auth_user_id=current_setting('t.sm_uid')::uuid), true), set_config('t.emp_profile', (select p.id::text from public.profiles p where p.auth_user_id=current_setting('t.emp_uid')::uuid), true);
select public.zz_ok('identities resolved', null, current_setting('t.master_uid') is not null and current_setting('t.am_uid') is not null and current_setting('t.sm_uid') is not null and current_setting('t.emp_uid') is not null and current_setting('t.store') is not null and current_setting('t.emp_id') is not null and current_setting('t.sm_emp_id') is not null and current_setting('t.shift_am') is not null);
select set_config('t.audit0', (select count(*) from public.audit_logs)::text, true), set_config('t.roles0', (select string_agg(role::text, ',' order by role::text) from public.role_assignments where revoked_at is null)::text, true);
select public.zz_as('master'); select public.zz_rec('0019 master sees the areas segment', (public.rpc_dashboard_segments()->>'show_areas'), 'true');
select public.zz_as('am'); select public.zz_rec('0019 area manager sees the areas segment (own area only)', (public.rpc_dashboard_segments()->>'show_areas'), 'true'); select public.zz_ok('0019 area manager areas are limited to the assigned area', null, jsonb_array_length(public.rpc_dashboard_segments()->'areas') = 1);
select public.zz_as('sm'); select public.zz_rec('0019 store manager gets no areas segment', (public.rpc_dashboard_segments()->>'show_areas'), 'false'); select public.zz_rec('0019 store manager sees exactly their own branch', jsonb_array_length(public.rpc_dashboard_segments()->'branches')::text, '1');
select public.zz_as('emp'); select public.zz_err('0019 employee denied the segmented dashboard', $q$select public.rpc_dashboard_segments()$q$, '42501');
select public.zz_as('postgres'); delete from public.schedule_entries where employee_id = current_setting('t.emp_id')::uuid and work_date = ((now() at time zone 'Africa/Cairo')::date); insert into public.schedule_entries(employee_id, work_date, leave_status) values (current_setting('t.emp_id')::uuid, ((now() at time zone 'Africa/Cairo')::date), 'OFF');
select public.zz_rec('0020 check-in is blocked on an OFF day with code DAY_OFF', (public.svc_attendance_precheck(current_setting('t.emp_profile')::uuid, 'check_in')->>'code'), 'DAY_OFF');
select public.zz_as('sm'); select public.zz_rec('0020 dashboard counts OFF separately from leave', (public.rpc_dashboard_summary()->'schedule'->>'off_today'), '1'); select public.zz_rec('0020 OFF is not counted as annual/sick leave', (public.rpc_dashboard_summary()->'schedule'->>'on_leave_today'), '0');
select public.zz_rec('0020 store manager sets OFF with any letter case', (public.rpc_set_schedule_cell(current_setting('t.emp_id')::uuid, ((now() at time zone 'Africa/Cairo')::date + 2), 'oFf', '')->>'code'), 'OFF');
select public.zz_as('postgres'); select public.zz_rec('0020 upload accepts OFF (case-insensitive) as a non-working entry', (public.svc_create_schedule_upload(current_setting('t.sm_uid')::uuid, current_setting('t.store')::uuid, 'o.xlsx', repeat('c',64), date_trunc('month', ((now() at time zone 'Africa/Cairo')::date + 3))::date, jsonb_build_array(jsonb_build_object('staff_id', lower(current_setting('t.emp_staff')), 'work_date', ((now() at time zone 'Africa/Cairo')::date + 3), 'code', ' Off ')))->>'row_count'), '1');
select public.zz_as('emp'); select set_config('t.ex1', (public.rpc_submit_excuse('absence', ((now() at time zone 'Africa/Cairo')::date - 1), 'Sick child', null)->>'id'), true);
select public.zz_err('0021 duplicate excuse for the same day and type rejected', $q$select public.rpc_submit_excuse('absence', ((now() at time zone 'Africa/Cairo')::date - 1), 'again', null)$q$, '23505');
select public.zz_err('0021 employee cannot decide their own excuse', $q$select public.rpc_decide_excuse(current_setting('t.ex1')::uuid, 'approved', null)$q$, '42501');
select public.zz_as('am'); select public.zz_rec('0021 area manager does not see a non-escalated employee excuse', jsonb_array_length(public.rpc_list_excuses())::text, '0'); select public.zz_err('0021 area manager cannot decide before escalation', $q$select public.rpc_decide_excuse(current_setting('t.ex1')::uuid, 'approved', null)$q$, '42501');
select public.zz_as('master'); select public.zz_rec('0021 HR sees no excuses in the approval list', jsonb_array_length(public.rpc_list_excuses())::text, '0'); select public.zz_err('0021 HR cannot submit an excuse', $q$select public.rpc_submit_excuse('absence', current_date, 'reason here', null)$q$, '42501');
select public.zz_as('sm'); select public.zz_rec('0021 store manager sees the branch excuse and may decide it', (public.rpc_list_excuses()->0->>'can_decide'), 'true'); select public.zz_rec('0021 store manager can escalate it', (public.rpc_escalate_excuse(current_setting('t.ex1')::uuid, 'needs area view')->>'ok'), 'true'); select public.zz_err('0021 after escalation the store manager can no longer decide', $q$select public.rpc_decide_excuse(current_setting('t.ex1')::uuid, 'approved', null)$q$, '42501');
select public.zz_as('am'); select public.zz_rec('0021 area manager sees the escalated excuse', jsonb_array_length(public.rpc_list_excuses())::text, '1'); select public.zz_rec('0021 area manager approves it', (public.rpc_decide_excuse(current_setting('t.ex1')::uuid, 'approved', 'ok')->>'ok'), 'true'); select public.zz_rec('0021 approval history has submitted, escalated, approved', jsonb_array_length(public.rpc_excuse_history(current_setting('t.ex1')::uuid))::text, '3');
select public.zz_as('sm'); select set_config('t.ex2', (public.rpc_submit_excuse('late_arrival', (now() at time zone 'Africa/Cairo')::date, 'Traffic accident', null)->>'id'), true); select public.zz_err('0021 store manager cannot decide their own excuse', $q$select public.rpc_decide_excuse(current_setting('t.ex2')::uuid, 'approved', null)$q$, '42501');
select public.zz_as('am'); select public.zz_rec('0021 area manager decides a store manager excuse', (public.rpc_decide_excuse(current_setting('t.ex2')::uuid, 'rejected', 'no proof')->>'ok'), 'true');
select public.zz_as('master'); select public.zz_ok('0022 HR report includes the justifications in scope', null, jsonb_array_length(public.rpc_report_excuses(current_date - 5, current_date)) >= 2);
select public.zz_as('emp'); select public.zz_err('0022 employee denied the excuse report', $q$select public.rpc_report_excuses(current_date - 5, current_date)$q$, '42501');
select public.zz_as('postgres'); select set_config('t.lc', public.svc_create_login_challenge('0123456789abcdefghijklmnop')::text, true); select public.zz_rec('0023 challenge can be read once', public.svc_get_login_challenge(current_setting('t.lc')::uuid), '0123456789abcdefghijklmnop'); select public.zz_rec('0023 challenge is consumed once', public.svc_consume_login_challenge(current_setting('t.lc')::uuid)::text, 'true'); select public.zz_rec('0023 a second consume (replay) fails', public.svc_consume_login_challenge(current_setting('t.lc')::uuid)::text, 'false'); select public.zz_rec('0023 a consumed challenge cannot be read', public.svc_get_login_challenge(current_setting('t.lc')::uuid), null);
select public.zz_rec('0023 unknown credential gives no identity', public.svc_get_passkey_for_login('does-not-exist')::text, null); select public.zz_err('0023 short challenge rejected', $q$select public.svc_create_login_challenge('short')$q$, '22023');
select public.zz_as('emp'); select public.zz_err('0023 clients cannot call the login helpers', $q$select public.svc_create_login_challenge('0123456789abcdefghijklmnop')$q$, '42501');
select public.zz_as('sm'); select public.zz_err('0024 store manager cannot suspend users', $q$select public.rpc_set_user_status(current_setting('t.emp_profile')::uuid, 'suspend')$q$, '42501');
select public.zz_as('am'); select public.zz_err('0024 area manager cannot act on HR', $q$select public.rpc_set_user_status(current_setting('t.master_profile')::uuid, 'suspend')$q$, '42501'); select public.zz_err('0024 area manager cannot act on themselves', $q$select public.rpc_set_user_status(current_setting('t.am_profile')::uuid, 'suspend')$q$, '42501');
select public.zz_rec('0024 area manager suspends an employee of their area', (public.rpc_set_user_status(current_setting('t.emp_profile')::uuid, 'suspend')->>'ok'), 'true');
select public.zz_as('emp'); select public.zz_rec('0024 a suspended user has no active identity', app.current_profile_id()::text, null); select public.zz_err('0024 a suspended user is cut off from RPCs', $q$select public.rpc_dashboard_segments()$q$, '42501');
select public.zz_as('am'); select public.zz_rec('0024 invalid state is reported, not forced', (public.rpc_set_user_status(current_setting('t.emp_profile')::uuid, 'suspend')->>'code'), 'INVALID_STATE'); select public.zz_rec('0024 reactivate works', (public.rpc_set_user_status(current_setting('t.emp_profile')::uuid, 'reactivate')->>'ok'), 'true');
select public.zz_as('master'); select public.zz_err('0024 HR cannot act on the HR account', $q$select public.rpc_set_user_status(current_setting('t.master_profile')::uuid, 'remove')$q$, '42501');
select public.zz_as('am'); select public.zz_rec('0024 remove revokes access', (public.rpc_set_user_status(current_setting('t.emp_profile')::uuid, 'remove')->>'ok'), 'true');
select public.zz_as('postgres'); select public.zz_rec('0024 removed user keeps history but has no active role and an inactive employee record', (select count(*) from public.role_assignments where profile_id=current_setting('t.emp_profile')::uuid and revoked_at is null)::text||'/'||(select status::text from public.employees where id=current_setting('t.emp_id')::uuid)||'/'||(select status::text from public.profiles where id=current_setting('t.emp_profile')::uuid), '0/inactive/deactivated');
select public.zz_ok('audit trail written inside the transaction', null, (select count(*) from public.audit_logs) > current_setting('t.audit0')::int);
do $z$ begin raise exception E'DRY RUN RESULTS BATCH 2 (transaction aborted on purpose; nothing is committed)\n%', current_setting('t.res'); end $z$;
rollback;
