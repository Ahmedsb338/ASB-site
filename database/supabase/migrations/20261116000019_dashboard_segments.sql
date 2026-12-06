-- 0019: dashboard statistics segmented by Areas, Branches and Employees (additive: a NEW function; nothing existing is replaced).
-- STATUS: PREPARED LOCALLY. NOT APPLIED. NOT EXECUTED (no Postgres in the authoring sandbox): syntax and behavior UNVERIFIED until the dry-run in database/deploy/ is approved and run.
-- Scope is resolved server-side with the existing app.can_access_store(): master = all areas/branches, area manager = assigned area and its branches,
-- store manager = own branch only, employee = denied (42501). The Areas segment is returned only to master and area managers.
-- Only attendance facts are used (check-in events: counts, late arrivals, late minutes). No schedule-derived figure, so HR remains schedule-blind.
-- Rollback: drop function public.rpc_dashboard_segments();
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
