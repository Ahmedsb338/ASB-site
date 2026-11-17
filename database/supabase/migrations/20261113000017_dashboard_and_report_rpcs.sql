-- 0017: role-scoped dashboard summary and attendance report RPCs (real data only).
-- STATUS: PREPARED LOCALLY. NOT APPLIED. NOT EXECUTED anywhere (no Postgres available in the authoring sandbox): syntax and behavior are UNVERIFIED
-- until the pgTAP tests/005 run against a LOCAL stack. Depends on 0015 (app.can_view_store_schedule).
--
-- Scope: every figure is computed from attendance_events / employees / stores / (for non-HR roles only) schedule_entries.
--  * Scope is resolved server-side with the existing app.can_access_store() (master = all, area manager = own area, store manager = own store).
--    Employees (and anyone without a scope) are denied with 42501. A store_id the caller cannot access is also 42501.
--  * Schedule-derived figures (scheduled / absent / on-leave) are computed ONLY for stores where app.can_view_store_schedule() is true.
--    For master (HR) they are NOT computed and are reported as unavailable (owner decision pending on HR schedule-derived metrics).
--  * Business date and "shift ended" use Africa/Cairo.
--  * No names or personal data in the dashboard. The report returns the minimum fields below.
--
-- Rollback: drop function public.rpc_dashboard_summary(uuid); drop function public.rpc_attendance_report(date,date,uuid,uuid,uuid);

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
