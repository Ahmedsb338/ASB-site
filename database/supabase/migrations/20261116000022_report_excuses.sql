-- 0022: justifications for the Excel/report exports (additive: one NEW read-only function).
-- STATUS: PREPARED LOCALLY. NOT APPLIED. NOT EXECUTED (no Postgres in the authoring sandbox). Depends on 0021 (justification columns).
-- Same scope rules as rpc_attendance_report: master = all, area manager = assigned area only, store manager = own branch only, employee = denied (42501).
-- Minimal fields only (no attendance coordinates, no ids of other people). Range limit 92 days, at most 5000 rows.
-- Rollback: drop function public.rpc_report_excuses(date,date,uuid,uuid,uuid);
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
