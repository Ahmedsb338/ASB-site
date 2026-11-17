-- 0016: Store Manager single-cell schedule editing + authorized monthly schedule view.
-- STATUS: PREPARED LOCALLY. NOT APPLIED. Depends on 0015 (schedule authorization helpers). Live definitions of the touched objects are UNVERIFIED.
--
-- Contents
--  1. schedule_entry_history: additive columns (change_kind, new_shift_id, new_leave_status) so a cell edit records BEFORE (old_*) and AFTER (new_*),
--     plus an append-only trigger (history can never be updated or deleted).
--  2. rpc_set_schedule_cell(): Store Manager (own store only) sets / changes / clears ONE employee's entry for ONE date.
--       - authorization: app_private.caller_manages_store_schedule(caller, store of the employee)  [store is derived from the employee row, never from the client]
--       - unknown employee and foreign-store employee are indistinguishable (both 42501) -> no IDOR probing
--       - code is normalized by app_private.normalize_schedule_code (case/space/hyphen; language-independent) and must be an ACTIVE configured shift or an approved leave status; nothing is ever auto-created
--       - optimistic concurrency: caller passes the value it displayed (p_expected_code); a mismatch returns STALE_ENTRY and changes nothing
--       - attendance protection: any attendance event for that employee/date or linked to the entry blocks the edit (HAS_ATTENDANCE)
--       - past business dates (Africa/Cairo) are rejected (DATE_IN_PAST): editing history after the fact would silently re-score attendance. OWNER DECISION: relax if desired.
--       - serialized per (employee, date) with an advisory lock; unique(employee_id, work_date) is the final duplicate guard
--       - append-only history row + audit event (ids and codes only, no names)
--  3. rpc_schedule_month(): the single authorized READ path for the monthly view (Store Manager own store; Area Manager assigned area; never master/HR).
--
-- Rollback: drop function public.rpc_set_schedule_cell(uuid,date,text,text); drop function public.rpc_schedule_month(uuid,date);
--   drop trigger trg_sched_history_append_only on public.schedule_entry_history; drop function app_private.schedule_history_immutable();
--   alter table public.schedule_entry_history drop column change_kind, drop column new_shift_id, drop column new_leave_status;   (history rows themselves are kept)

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
