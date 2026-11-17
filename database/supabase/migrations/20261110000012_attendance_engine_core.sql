-- 0012: attendance engine core. Policy values other than the 15-minute justification threshold are PROVISIONAL (HR to confirm).
create table public.attendance_policy (
  id boolean primary key default true check (id),
  late_justification_after_min integer not null default 15 check (late_justification_after_min between 0 and 240),
  max_accuracy_m integer not null default 50 check (max_accuracy_m between 5 and 500),
  checkin_open_before_min integer not null default 60 check (checkin_open_before_min between 0 and 480),
  checkout_open_after_min integer not null default 240 check (checkout_open_after_min between 0 and 720),
  updated_at timestamptz not null default now()
);
insert into public.attendance_policy default values;

create table public.shift_definitions (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code in ('AM','PM','BETWEEN','SUPPORT_AM','SUPPORT_PM','SUPPORT_BETWEEN','FULL')),
  name text not null check (char_length(btrim(name)) between 2 and 100),
  start_time time not null, end_time time not null,
  break_minutes integer not null default 0 check (break_minutes between 0 and 480),
  active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (start_time <> end_time)
);
create table public.schedule_entries (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id),
  work_date date not null,
  shift_id uuid references public.shift_definitions(id),
  leave_status text check (leave_status in ('ANNUAL_LEAVE','SICK_LEAVE')),
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  check ((shift_id is null) <> (leave_status is null)),
  unique (employee_id, work_date)
);
create index schedule_entries_date_idx on public.schedule_entries(work_date);

create table app_private.passkey_credentials (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id),
  credential_id text not null unique, public_key text not null, counter bigint not null default 0,
  transports text[], device_label text,
  created_at timestamptz not null default now(), last_used_at timestamptz, revoked_at timestamptz
);
create index passkey_cred_profile_idx on app_private.passkey_credentials(profile_id) where revoked_at is null;
create table app_private.passkey_challenges (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id),
  purpose text not null check (purpose in ('register','check_in','check_out')),
  challenge text not null, expires_at timestamptz not null, used_at timestamptz,
  created_at timestamptz not null default now()
);
alter table app_private.passkey_credentials enable row level security;
alter table app_private.passkey_challenges enable row level security;
revoke all on app_private.passkey_credentials, app_private.passkey_challenges from public, anon, authenticated;

create table public.attendance_events (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id),
  store_id uuid not null references public.stores(id),
  event_type text not null check (event_type in ('check_in','check_out')),
  business_date date not null,
  schedule_entry_id uuid not null references public.schedule_entries(id),
  server_ts timestamptz not null default now(),
  latitude numeric(9,6) not null, longitude numeric(9,6) not null,
  accuracy_m numeric(8,2) not null, distance_m numeric(10,2) not null,
  idempotency_key text not null check (char_length(idempotency_key) between 8 and 100),
  credential_id text not null,
  challenge_id uuid not null unique,
  late_minutes integer not null default 0, early_minutes integer not null default 0,
  created_at timestamptz not null default now(),
  unique (employee_id, idempotency_key),
  unique (employee_id, business_date, event_type)
);
create index attendance_events_store_date_idx on public.attendance_events(store_id, business_date);
create or replace function app_private.attendance_immutable() returns trigger language plpgsql set search_path = '' as $$
begin raise exception 'attendance_events is append-only' using errcode = '42501'; end $$;
create trigger trg_att_no_change before update or delete on public.attendance_events for each row execute function app_private.attendance_immutable();
create trigger trg_att_no_truncate before truncate on public.attendance_events for each statement execute function app_private.attendance_immutable();

create table public.business_justifications (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id),
  store_id uuid not null references public.stores(id),
  attendance_event_id uuid unique references public.attendance_events(id),
  kind text not null check (kind in ('late_arrival','early_departure','missed_check_in','missed_check_out')),
  reason text not null check (char_length(btrim(reason)) >= 3),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now()
);

do $$ declare t text; begin
  foreach t in array array['attendance_policy','shift_definitions','schedule_entries','attendance_events','business_justifications'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;
create policy policy_select on public.attendance_policy for select to authenticated using (app.current_profile_id() is not null);
create policy shifts_select on public.shift_definitions for select to authenticated using (app.current_profile_id() is not null);
create policy schedule_select on public.schedule_entries for select to authenticated using (app.can_access_employee(employee_id));
create policy attendance_select on public.attendance_events for select to authenticated using (app.can_access_employee(employee_id));
create policy justif_select on public.business_justifications for select to authenticated using (app.can_access_employee(employee_id));

create or replace function app_private.haversine_m(lat1 double precision, lng1 double precision, lat2 double precision, lng2 double precision)
returns double precision language sql immutable set search_path = '' as $$
  select 2 * 6371000 * asin(least(1, sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2))))
$$;

create or replace function app_private.att_reject(p_profile uuid, p_emp uuid, p_event text, p_code text, p_extra jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform app_private.write_audit_as(p_profile, 'attendance.rejected', 'employee', p_emp::text, jsonb_build_object('code', p_code, 'event_type', p_event) || coalesce(p_extra, '{}'::jsonb));
  return jsonb_build_object('status', 'rejected', 'code', p_code) || coalesce(p_extra, '{}'::jsonb);
end $$;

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
    if se.shift_id is null then return jsonb_build_object('code', 'ON_APPROVED_LEAVE'); end if;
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

create or replace function public.svc_attendance_precheck(p_profile_id uuid, p_event_type text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_emp uuid;
begin
  if p_event_type not in ('check_in','check_out') then return jsonb_build_object('code', 'INVALID_EVENT'); end if;
  select e.id into v_emp from public.employees e where e.profile_id = p_profile_id and e.status = 'active';
  if v_emp is null then return jsonb_build_object('code', 'NO_EMPLOYEE'); end if;
  return app_private.att_evaluate(v_emp, p_event_type, clock_timestamp());
end $$;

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
  select * into st from public.stores s where s.id = emp.store_id and s.status = 'active';
  if not found then return app_private.att_reject(p_profile_id, emp.id, p_event_type, 'STORE_INACTIVE'); end if;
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

create or replace function public.svc_profile_id(p_auth_user_id uuid) returns uuid
language sql stable security definer set search_path = '' as $$ select app_private.caller_profile(p_auth_user_id) $$;
create or replace function public.svc_create_passkey_challenge(p_profile uuid, p_purpose text, p_challenge text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  insert into app_private.passkey_challenges(profile_id, purpose, challenge, expires_at) values (p_profile, p_purpose, p_challenge, now() + interval '2 minutes') returning id into v;
  return v;
end $$;
create or replace function public.svc_get_passkey_challenge(p_id uuid, p_profile uuid, p_purpose text) returns text
language sql stable security definer set search_path = '' as $$
  select c.challenge from app_private.passkey_challenges c where c.id = p_id and c.profile_id = p_profile and c.purpose = p_purpose and c.used_at is null and c.expires_at > now() $$;
create or replace function public.svc_consume_passkey_challenge(p_id uuid, p_profile uuid, p_purpose text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  update app_private.passkey_challenges set used_at = now() where id = p_id and profile_id = p_profile and purpose = p_purpose and used_at is null and expires_at > now();
  get diagnostics n = row_count; return n = 1;
end $$;
create or replace function public.svc_list_passkeys(p_profile uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('credential_id', credential_id, 'transports', transports)), '[]'::jsonb)
  from app_private.passkey_credentials where profile_id = p_profile and revoked_at is null $$;
create or replace function public.svc_get_passkey(p_profile uuid, p_credential_id text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('credential_id', credential_id, 'public_key', public_key, 'counter', counter, 'transports', transports)
  from app_private.passkey_credentials where profile_id = p_profile and credential_id = p_credential_id and revoked_at is null $$;
create or replace function public.svc_save_passkey(p_profile uuid, p_credential_id text, p_public_key text, p_counter bigint, p_transports text[], p_label text) returns void
language sql security definer set search_path = '' as $$
  insert into app_private.passkey_credentials(profile_id, credential_id, public_key, counter, transports, device_label) values (p_profile, p_credential_id, p_public_key, p_counter, p_transports, left(p_label, 100));
  select app_private.write_audit_as(p_profile, 'passkey.registered', 'profile', p_profile::text, '{}'::jsonb) $$;
create or replace function public.svc_update_passkey_counter(p_credential_id text, p_counter bigint) returns void
language sql security definer set search_path = '' as $$
  update app_private.passkey_credentials set counter = greatest(counter, p_counter), last_used_at = now() where credential_id = p_credential_id $$;

create or replace function public.rpc_my_passkeys() returns table(id uuid, device_label text, created_at timestamptz, last_used_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select c.id, c.device_label, c.created_at, c.last_used_at from app_private.passkey_credentials c
  where c.profile_id = app.current_profile_id() and c.revoked_at is null order by c.created_at $$;
create or replace function public.rpc_revoke_my_passkey(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update app_private.passkey_credentials set revoked_at = now() where id = p_id and profile_id = app.current_profile_id() and revoked_at is null;
  perform app_private.write_audit('passkey.revoked', 'profile', coalesce(app.current_profile_id()::text, ''), jsonb_build_object('credential', p_id));
end $$;

create or replace function public.rpc_set_attendance_policy(p_late_after_min integer, p_max_accuracy_m integer, p_checkin_before_min integer, p_checkout_after_min integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_master() then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.attendance_policy set late_justification_after_min = p_late_after_min, max_accuracy_m = p_max_accuracy_m,
    checkin_open_before_min = p_checkin_before_min, checkout_open_after_min = p_checkout_after_min, updated_at = now();
  perform app_private.write_audit('attendance_policy.update', 'attendance_policy', 'singleton', jsonb_build_object('late_after_min', p_late_after_min, 'max_accuracy_m', p_max_accuracy_m, 'checkin_before_min', p_checkin_before_min, 'checkout_after_min', p_checkout_after_min));
end $$;
create or replace function public.rpc_upsert_shift(p_code text, p_name text, p_start time, p_end time, p_break_minutes integer, p_active boolean default true) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  if not app.is_master() then raise exception 'forbidden' using errcode = '42501'; end if;
  insert into public.shift_definitions(code, name, start_time, end_time, break_minutes, active) values (p_code, p_name, p_start, p_end, p_break_minutes, p_active)
  on conflict (code) do update set name = excluded.name, start_time = excluded.start_time, end_time = excluded.end_time, break_minutes = excluded.break_minutes, active = excluded.active, updated_at = now()
  returning id into v;
  perform app_private.write_audit('shift.upsert', 'shift', v::text, jsonb_build_object('code', p_code, 'start', p_start, 'end', p_end));
  return v;
end $$;

revoke all on function app_private.attendance_immutable(), app_private.haversine_m(double precision,double precision,double precision,double precision),
  app_private.att_reject(uuid,uuid,text,text,jsonb), app_private.att_evaluate(uuid,text,timestamptz) from public, anon, authenticated;
revoke all on function public.svc_attendance_precheck(uuid,text), public.svc_record_attendance(uuid,text,numeric,numeric,numeric,text,text,uuid,text),
  public.svc_profile_id(uuid), public.svc_create_passkey_challenge(uuid,text,text), public.svc_get_passkey_challenge(uuid,uuid,text),
  public.svc_consume_passkey_challenge(uuid,uuid,text), public.svc_list_passkeys(uuid), public.svc_get_passkey(uuid,text),
  public.svc_save_passkey(uuid,text,text,bigint,text[],text), public.svc_update_passkey_counter(text,bigint) from public, anon, authenticated;
grant execute on function public.svc_attendance_precheck(uuid,text), public.svc_record_attendance(uuid,text,numeric,numeric,numeric,text,text,uuid,text),
  public.svc_profile_id(uuid), public.svc_create_passkey_challenge(uuid,text,text), public.svc_get_passkey_challenge(uuid,uuid,text),
  public.svc_consume_passkey_challenge(uuid,uuid,text), public.svc_list_passkeys(uuid), public.svc_get_passkey(uuid,text),
  public.svc_save_passkey(uuid,text,text,bigint,text[],text), public.svc_update_passkey_counter(text,bigint) to service_role;
revoke all on function public.rpc_my_passkeys(), public.rpc_revoke_my_passkey(uuid), public.rpc_set_attendance_policy(integer,integer,integer,integer),
  public.rpc_upsert_shift(text,text,time,time,integer,boolean) from public, anon;
grant execute on function public.rpc_my_passkeys(), public.rpc_revoke_my_passkey(uuid), public.rpc_set_attendance_policy(integer,integer,integer,integer),
  public.rpc_upsert_shift(text,text,time,time,integer,boolean) to authenticated;
