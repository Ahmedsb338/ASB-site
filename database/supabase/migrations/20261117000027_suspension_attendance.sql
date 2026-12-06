-- 0027: Branch suspension and attendance.
-- STATUS: PREPARED LOCALLY. NOT APPLIED. NOT EXECUTED (no Postgres in the authoring sandbox). REQUIRES YOUR EXPLICIT APPROVAL.
-- Depends on: 0012 (attendance engine; this file re-creates svc_record_attendance and svc_attendance_precheck from the 0012 definitions) and 0025 (rpc_suspend_store).
-- Exact changes
--  1. svc_record_attendance: identical to 0012 except the store lookup. A branch with status <> 'active' rejects check_in with STORE_INACTIVE (audited via att_reject as before);
--     check_out is no longer rejected for a suspended branch, so an open session can be completed. Nothing else in the function is changed.
--  2. svc_attendance_precheck: for check_in only, returns STORE_INACTIVE when the employee's branch is not active (so no challenge/passkey prompt is started for a check-in that will be rejected).
--     check_out precheck is unchanged (it never looked at store status).
--  Historical attendance_events are never modified; rpc_attendance_report / rpc_report_excuses never filtered on store status.
-- Same signatures: existing grants and callers (attendance-api Edge Function) are unaffected.
-- Rollback: re-create both functions from 0012.

create or replace function public.svc_record_attendance(p_profile_id uuid, p_event_type text, p_lat numeric, p_lng numeric, p_accuracy_m numeric,
  p_idempotency_key text, p_credential_id text, p_challenge_id uuid, p_justification text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare pol public.attendance_policy%rowtype; emp public.employees%rowtype; st public.stores%rowtype; ex public.attendance_events%rowtype;
        ch app_private.passkey_challenges%rowtype; ev jsonb; v_now timestamptz := clock_timestamp(); v_dist numeric; v_event uuid; v_just boolean;
begin
  if p_event_type not in ('check_in','check_out') then return jsonb_build_object('status','rejected','code','INVALID_EVENT'); end if;
  select * into emp from public.employees e where e.profile_id = p_profile_id and e.status = 'active';
  if not found then return jsonb_build_object('status','rejected','code','NO_EMPLOYEE'); end if;
  perform pg_advisory_xact_lock(hashtext('att:' || emp.id::text));
  -- 0027: a suspended branch rejects NEW check-ins only. A check-out is evaluated normally (att_evaluate returns NO_CHECK_IN unless the employee has an open session),
  -- so an employee who was already checked in when the branch was suspended can still complete the session. GPS / geofence / shift / window rules still apply to the check-out.
  select * into st from public.stores s where s.id = emp.store_id;
  if not found or (st.status <> 'active' and p_event_type = 'check_in') then return app_private.att_reject(p_profile_id, emp.id, p_event_type, 'STORE_INACTIVE'); end if;
  if p_idempotency_key is null or char_length(p_idempotency_key) < 8 then return app_private.att_reject(p_profile_id, emp.id, p_event_type, 'INVALID_REQUEST'); end if;

  select * into ex from public.attendance_events a where a.employee_id = emp.id and a.idempotency_key = p_idempotency_key;
  if found then return jsonb_build_object('status','duplicate','event_id',ex.id,'event_type',ex.event_type,'server_ts',ex.server_ts); end if;

  select * into ch from app_private.passkey_challenges c where c.id = p_challenge_id;
  if not found or ch.profile_id <> p_profile_id or ch.purpose <> p_event_type or ch.used_at is null or ch.used_at < v_now - interval '120 seconds'
     or exists (select 1 from public.attendance_events a where a.challenge_id = p_challenge_id)
     or not exists (select 1 from app_private.passkey_credentials c where c.profile_id = p_profile_id and c.credential_id = p_credential_id and c.revoked_at is null) then
    return app_private.att_reject(p_profile_id, emp.id, p_event_type, 'PASSKEY_REQUIRED');
  end if;

  select * into pol from public.attendance_policy limit 1;
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    return app_private.att_reject(p_profile_id, emp.id, p_event_type, 'INVALID_LOCATION'); end if;
  if p_accuracy_m is null or p_accuracy_m < 0 or p_accuracy_m > pol.max_accuracy_m then
    return app_private.att_reject(p_profile_id, emp.id, p_event_type, 'POOR_ACCURACY', jsonb_build_object('max_accuracy_m', pol.max_accuracy_m)); end if;
  v_dist := app_private.haversine_m(p_lat::double precision, p_lng::double precision, st.latitude::double precision, st.longitude::double precision);
  if v_dist > st.radius_m then
    return app_private.att_reject(p_profile_id, emp.id, p_event_type, 'OUTSIDE_RADIUS', jsonb_build_object('distance_m', round(v_dist), 'radius_m', st.radius_m)); end if;

  ev := app_private.att_evaluate(emp.id, p_event_type, v_now);
  if ev->>'code' is not null then return app_private.att_reject(p_profile_id, emp.id, p_event_type, ev->>'code'); end if;
  v_just := (ev->>'requires_justification')::boolean;
  if v_just and (p_justification is null or char_length(btrim(p_justification)) < 3) then
    return app_private.att_reject(p_profile_id, emp.id, p_event_type, 'JUSTIFICATION_REQUIRED', jsonb_build_object('late_minutes', (ev->>'late_minutes')::int));
  end if;

  begin
    insert into public.attendance_events(employee_id, store_id, event_type, business_date, schedule_entry_id, server_ts, latitude, longitude, accuracy_m,
        distance_m, idempotency_key, credential_id, challenge_id, late_minutes, early_minutes)
    values (emp.id, emp.store_id, p_event_type, (ev->>'business_date')::date, (ev->>'schedule_entry_id')::uuid, v_now, round(p_lat, 6), round(p_lng, 6),
        round(p_accuracy_m, 2), round(v_dist::numeric, 2), p_idempotency_key, p_credential_id, p_challenge_id,
        (ev->>'late_minutes')::int, (ev->>'early_minutes')::int) returning id into v_event;
  exception when unique_violation then
    return app_private.att_reject(p_profile_id, emp.id, p_event_type, 'ALREADY_RECORDED');
  end;
  if p_justification is not null and char_length(btrim(p_justification)) >= 3 and (v_just or (p_event_type = 'check_out' and (ev->>'early_minutes')::int > 0)) then
    insert into public.business_justifications(employee_id, store_id, attendance_event_id, kind, reason)
    values (emp.id, emp.store_id, v_event, case when p_event_type = 'check_in' then 'late_arrival' else 'early_departure' end, btrim(p_justification));
  end if;
  perform app_private.write_audit_as(p_profile_id, 'attendance.' || p_event_type, 'employee', emp.id::text,
    jsonb_build_object('event_id', v_event, 'distance_m', round(v_dist), 'late_minutes', (ev->>'late_minutes')::int, 'early_minutes', (ev->>'early_minutes')::int));
  return jsonb_build_object('status','recorded','event_id',v_event,'event_type',p_event_type,'server_ts',v_now,'business_date',ev->>'business_date',
    'late_minutes',(ev->>'late_minutes')::int,'early_minutes',(ev->>'early_minutes')::int,'distance_m',round(v_dist));
end $$;

create or replace function public.svc_attendance_precheck(p_profile_id uuid, p_event_type text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_emp uuid;
begin
  if p_event_type not in ('check_in','check_out') then return jsonb_build_object('code', 'INVALID_EVENT'); end if;
  select e.id into v_emp from public.employees e where e.profile_id = p_profile_id and e.status = 'active';
  if v_emp is null then return jsonb_build_object('code', 'NO_EMPLOYEE'); end if;
  if p_event_type = 'check_in' and not exists (select 1 from public.employees e join public.stores s on s.id = e.store_id where e.id = v_emp and s.status = 'active')
    then return jsonb_build_object('code', 'STORE_INACTIVE'); end if;
  return app_private.att_evaluate(v_emp, p_event_type, clock_timestamp());
end $$;
