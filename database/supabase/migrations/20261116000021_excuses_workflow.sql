-- 0021: justification (excuse) approval workflow.
--   Employee excuse      -> Store Manager of the employee's branch approves/rejects, or ESCALATES it to the Area Manager of that branch's area.
--   Store Manager excuse -> Area Manager of the branch's area approves/rejects.
-- STATUS: PREPARED LOCALLY. NOT APPLIED. NOT EXECUTED (no Postgres in the authoring sandbox). REQUIRES YOUR EXPLICIT APPROVAL.
--
-- Exact changes (all additive; existing attendance recording keeps working unchanged):
--  1. public.business_justifications: new nullable columns work_date, submitted_by, escalated (default false), escalated_at, decided_by, decided_at, decision_note;
--     the kind CHECK gains 'absence' (existing values kept); partial unique index prevents duplicate manual excuses for the same employee/day/kind.
--     Rows that attendance already creates automatically (late arrival / early departure with a reason) stay valid and enter the same workflow.
--  2. NEW table public.justification_events: append-only approval history (submitted / approved / rejected / escalated, actor, note, time). RLS on, no client policy: readable only through the RPC below.
--  3. NEW functions: rpc_submit_excuse, rpc_list_excuses, rpc_decide_excuse, rpc_escalate_excuse, rpc_excuse_history (+ private helpers). Every decision is audited (audit_logs) and recorded in justification_events.
-- Authorization is entirely server-side:
--   * submit: only a caller who has an active employee record and the employee or store_manager role (never master or area manager), for themselves only, last 30 days, not future.
--   * list: own excuses; a store manager sees excuses of employees of ONLY their own branch; an area manager sees only escalated excuses and store-manager excuses of branches in ONLY their own area; master sees none here.
--   * decide: nobody can decide their own excuse; store manager decides non-escalated employee excuses of own branch; area manager decides escalated and store-manager excuses of own area.
--   * escalate: only the store manager of the branch, only for a pending, non-escalated employee excuse.
-- Approval records a decision only; it does not recalculate attendance events (business rule: justification is an explanation, not a correction).
-- Rollback: drop the five rpc_* functions and the app_private.excuse_* helpers; drop table public.justification_events; drop index business_justifications_one_manual_idx;
--   alter table public.business_justifications drop column (the 7 added columns) and restore the kind CHECK without 'absence' (first delete any 'absence' rows).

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

-- ===== helpers (caller profile id is passed in; identity comes from app.current_profile_id() in the RPCs) =====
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

-- ===== RPCs =====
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
