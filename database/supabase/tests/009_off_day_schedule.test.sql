-- pgTAP: explicit OFF scheduling (migration 0021). STATUS: NOT RUN AS pgTAP (pgTAP is not installed here).
-- Full local 0001-0021 chain applied on isolated PostgreSQL 16; 33/33 assertions passed with a minimal TAP shim.
-- Run the real pgTAP suite only against a LOCAL disposable stack: supabase test db
begin;
select plan(33);

insert into auth.users(id, email, email_confirmed_at) values
 ('00000000-0000-0000-0000-0000000000a1','master@test.local',now()), ('00000000-0000-0000-0000-0000000000a2','am-a@test.local',now()),
 ('00000000-0000-0000-0000-0000000000a3','sm-a@test.local',now()),   ('00000000-0000-0000-0000-0000000000a4','sm-b@test.local',now()),
 ('00000000-0000-0000-0000-0000000000a5','emp-a@test.local',now()),  ('00000000-0000-0000-0000-0000000000a6','emp-b@test.local',now());
select app_private.bootstrap_master('00000000-0000-0000-0000-0000000000a1','Test Master');
insert into public.areas(id, code, name) values ('10000000-0000-0000-0000-00000000000a','AREA-A','Area A'),('10000000-0000-0000-0000-00000000000b','AREA-B','Area B');
insert into public.stores(id, store_code, name, area_id, latitude, longitude, radius_m) values
 ('20000000-0000-0000-0000-00000000000a','STORE-A','Store A','10000000-0000-0000-0000-00000000000a',30.0,31.0,100),
 ('20000000-0000-0000-0000-00000000000b','STORE-B','Store B','10000000-0000-0000-0000-00000000000b',31.0,32.0,100);
insert into public.profiles(id, auth_user_id, full_name, email, status) values
 ('30000000-0000-0000-0000-0000000000a2','00000000-0000-0000-0000-0000000000a2','AM A','am-a@test.local','active'),
 ('30000000-0000-0000-0000-0000000000a3','00000000-0000-0000-0000-0000000000a3','SM A','sm-a@test.local','active'),
 ('30000000-0000-0000-0000-0000000000a4','00000000-0000-0000-0000-0000000000a4','SM B','sm-b@test.local','active'),
 ('30000000-0000-0000-0000-0000000000a5','00000000-0000-0000-0000-0000000000a5','Emp A','emp-a@test.local','active'),
 ('30000000-0000-0000-0000-0000000000a6','00000000-0000-0000-0000-0000000000a6','Emp B','emp-b@test.local','active');
insert into public.employees(id, profile_id, staff_id, store_id) values
 ('40000000-0000-0000-0000-0000000000a3','30000000-0000-0000-0000-0000000000a3','S-SMA','20000000-0000-0000-0000-00000000000a'),
 ('40000000-0000-0000-0000-0000000000a4','30000000-0000-0000-0000-0000000000a4','S-SMB','20000000-0000-0000-0000-00000000000b'),
 ('40000000-0000-0000-0000-0000000000a5','30000000-0000-0000-0000-0000000000a5','S-EA','20000000-0000-0000-0000-00000000000a'),
 ('40000000-0000-0000-0000-0000000000a6','30000000-0000-0000-0000-0000000000a6','S-EB','20000000-0000-0000-0000-00000000000a');
insert into public.role_assignments(profile_id, role, area_id, store_id) values
 ('30000000-0000-0000-0000-0000000000a2','area_manager','10000000-0000-0000-0000-00000000000a',null),
 ('30000000-0000-0000-0000-0000000000a3','store_manager',null,'20000000-0000-0000-0000-00000000000a'),
 ('30000000-0000-0000-0000-0000000000a4','store_manager',null,'20000000-0000-0000-0000-00000000000b'),
 ('30000000-0000-0000-0000-0000000000a5','employee',null,null), ('30000000-0000-0000-0000-0000000000a6','employee',null,null);
insert into public.shift_definitions(id, code, name, start_time, end_time) values
 ('50000000-0000-0000-0000-0000000000a1','AM','Morning','08:00','16:00');

create temp table off_dates as
  select (date_trunc('month', now() at time zone 'Africa/Cairo')::date + interval '1 month')::date as m;

-- ===== constraints: exactly one assignment =====
select throws_ok($$ insert into public.schedule_entries(employee_id, work_date, shift_id, is_off) values ('40000000-0000-0000-0000-0000000000a5', (now() at time zone 'Africa/Cairo')::date + 10, '50000000-0000-0000-0000-0000000000a1', true) $$,
  '23514', null, 'shift plus OFF rejected');
select throws_ok($$ insert into public.schedule_entries(employee_id, work_date, leave_status, is_off) values ('40000000-0000-0000-0000-0000000000a5', (now() at time zone 'Africa/Cairo')::date + 10, 'ANNUAL_LEAVE', true) $$,
  '23514', null, 'leave plus OFF rejected');
select throws_ok($$ insert into public.schedule_entries(employee_id, work_date) values ('40000000-0000-0000-0000-0000000000a5', (now() at time zone 'Africa/Cairo')::date + 10) $$,
  '23514', null, 'empty assignment rejected');
select lives_ok($$ insert into public.schedule_entries(employee_id, work_date, is_off) values ('40000000-0000-0000-0000-0000000000a5', (now() at time zone 'Africa/Cairo')::date, true) $$,
  'explicit OFF accepted');

-- Today: OFF for Emp A, approved leave for Emp B, a shift for SM A.
insert into public.schedule_entries(employee_id, work_date, leave_status) values
 ('40000000-0000-0000-0000-0000000000a6', (now() at time zone 'Africa/Cairo')::date, 'ANNUAL_LEAVE');
insert into public.schedule_entries(employee_id, work_date, shift_id) values
 ('40000000-0000-0000-0000-0000000000a3', (now() at time zone 'Africa/Cairo')::date, '50000000-0000-0000-0000-0000000000a1');

-- ===== attendance: OFF before leave, check-in rejected =====
select is((select app_private.att_evaluate('40000000-0000-0000-0000-0000000000a5', 'check_in', now())->>'code'), 'OFF_DAY', 'attendance evaluation returns OFF_DAY');
select is((select app_private.att_evaluate('40000000-0000-0000-0000-0000000000a6', 'check_in', now())->>'code'), 'ON_APPROVED_LEAVE', 'approved leave behavior unchanged');
select is((select public.svc_attendance_precheck('30000000-0000-0000-0000-0000000000a5', 'check_in')->>'code'), 'OFF_DAY', 'attendance precheck returns OFF_DAY');
select is((select public.svc_attendance_precheck('30000000-0000-0000-0000-0000000000a6', 'check_in')->>'code'), 'ON_APPROVED_LEAVE', 'attendance precheck preserves leave');

insert into app_private.passkey_credentials(profile_id, credential_id, public_key)
  values ('30000000-0000-0000-0000-0000000000a5', 'off-day-credential', 'test-public-key');
insert into app_private.passkey_challenges(id, profile_id, purpose, challenge, expires_at, used_at)
  values ('80000000-0000-0000-0000-0000000000a1', '30000000-0000-0000-0000-0000000000a5', 'check_in', 'off-day-challenge', now() + interval '5 minutes', now());
select is((select public.svc_record_attendance(
  p_profile_id := '30000000-0000-0000-0000-0000000000a5', p_event_type := 'check_in', p_lat := 30, p_lng := 31, p_accuracy_m := 5,
  p_idempotency_key := 'off-idem-0001', p_credential_id := 'off-day-credential', p_challenge_id := '80000000-0000-0000-0000-0000000000a1')->>'code'), 'OFF_DAY',
  'check-in is rejected on an OFF day');
select is((select count(*)::int from public.attendance_events where employee_id = '40000000-0000-0000-0000-0000000000a5' and business_date = (now() at time zone 'Africa/Cairo')::date), 0,
  'OFF check-in rejection records no attendance event');

-- ===== upload: OFF and leave are staged and confirmed distinctly =====
create temp table off_upload as
  select (public.svc_create_schedule_upload(
    '00000000-0000-0000-0000-0000000000a3', '20000000-0000-0000-0000-00000000000a', 'off.xlsx', repeat('a',64),
    (select m from off_dates),
    jsonb_build_array(
      jsonb_build_object('staff_id','S-EA','work_date',to_char((select m from off_dates) + 1,'YYYY-MM-DD'),'code','off'),
      jsonb_build_object('staff_id','S-EB','work_date',to_char((select m from off_dates) + 2,'YYYY-MM-DD'),'code','annual leave'),
      jsonb_build_object('staff_id','S-SMA','work_date',to_char((select m from off_dates) + 3,'YYYY-MM-DD'),'code','AM')
    ))->>'upload_id')::uuid as id;
select is((select count(*)::int from public.schedule_upload_rows where upload_id = (select id from off_upload)), 3, 'upload staged three rows');
select is((select is_off from public.schedule_upload_rows r where r.upload_id = (select id from off_upload) and r.employee_id = '40000000-0000-0000-0000-0000000000a5'), true, 'upload stages OFF as is_off');
select is((select leave_status from public.schedule_upload_rows r where r.upload_id = (select id from off_upload) and r.employee_id = '40000000-0000-0000-0000-0000000000a5'), null, 'upload OFF is not leave');
select is((select leave_status from public.schedule_upload_rows r where r.upload_id = (select id from off_upload) and r.employee_id = '40000000-0000-0000-0000-0000000000a6'), 'ANNUAL_LEAVE', 'upload leave remains leave');
select is((select is_off from public.schedule_upload_rows r where r.upload_id = (select id from off_upload) and r.employee_id = '40000000-0000-0000-0000-0000000000a6'), false, 'upload leave is not OFF');
select is((public.svc_confirm_schedule_upload('00000000-0000-0000-0000-0000000000a3', (select id from off_upload), false)->>'ok'), 'true', 'upload confirmation succeeds');
select is((select is_off from public.schedule_entries where employee_id = '40000000-0000-0000-0000-0000000000a5' and work_date = (select m from off_dates) + 1), true, 'confirmed OFF is stored as is_off');
select is((select leave_status from public.schedule_entries where employee_id = '40000000-0000-0000-0000-0000000000a5' and work_date = (select m from off_dates) + 1), null, 'confirmed OFF has no leave status');
select is((select leave_status from public.schedule_entries where employee_id = '40000000-0000-0000-0000-0000000000a6' and work_date = (select m from off_dates) + 2), 'ANNUAL_LEAVE', 'confirmed leave remains leave');

-- ===== authenticated schedule actions =====
create or replace function pg_temp.as_user(uid uuid) returns void language plpgsql as $f$
begin perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true); end $f$;
grant select on off_dates to authenticated;
set local role authenticated;

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select is((select e->>'code' from jsonb_array_elements(public.rpc_schedule_month('20000000-0000-0000-0000-00000000000a', (select m from off_dates))->'entries') e
  where e->>'employee_id' = '40000000-0000-0000-0000-0000000000a5' and e->>'date' = to_char((select m from off_dates) + 1, 'YYYY-MM-DD')), 'OFF', 'month view renders OFF');
select is((public.rpc_set_schedule_cell('40000000-0000-0000-0000-0000000000a5', (select m from off_dates) + 5, 'off', '')->>'code'), 'OFF', 'cell edit creates OFF');
select is((select is_off from public.schedule_entries where employee_id = '40000000-0000-0000-0000-0000000000a5' and work_date = (select m from off_dates) + 5), true, 'cell-edit OFF stored as is_off');
select is((public.rpc_set_schedule_cell('40000000-0000-0000-0000-0000000000a5', (select m from off_dates) + 5, 'annual leave', 'OFF')->>'code'), 'ANNUAL_LEAVE', 'cell edit changes OFF back to leave');
select is((select is_off from public.schedule_entries where employee_id = '40000000-0000-0000-0000-0000000000a5' and work_date = (select m from off_dates) + 5), false, 'leave after OFF clears is_off');
select is((select leave_status from public.schedule_entries where employee_id = '40000000-0000-0000-0000-0000000000a5' and work_date = (select m from off_dates) + 5), 'ANNUAL_LEAVE', 'leave after OFF keeps leave status');
select is((select (public.rpc_dashboard_summary()->'schedule'->>'off_today')::int), 1, 'dashboard reports off_today');
select is((select (public.rpc_dashboard_summary()->'schedule'->>'on_leave_today')::int), 1, 'dashboard preserves on_leave_today');
select is((select (public.rpc_dashboard_summary()->'schedule'->>'scheduled_today')::int), 1, 'dashboard preserves scheduled_today');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select is((public.rpc_dashboard_summary()->'schedule'->>'available'), 'false', 'master still has no schedule-derived metrics');
select throws_ok($$ select public.rpc_set_schedule_cell('40000000-0000-0000-0000-0000000000a5', (select m from off_dates) + 6, 'OFF', '') $$, '42501', null, 'master still cannot edit schedule cells');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select throws_ok($$ select public.rpc_set_schedule_cell('40000000-0000-0000-0000-0000000000a5', (select m from off_dates) + 6, 'OFF', '') $$, '42501', null, 'area manager still cannot edit schedule cells');
select lives_ok($$ select public.rpc_schedule_month('20000000-0000-0000-0000-00000000000a', (select m from off_dates)) $$, 'area manager still has read-only month view');

reset role;
select is((select count(*)::int from public.schedule_entry_history where employee_id = '40000000-0000-0000-0000-0000000000a5' and work_date = (select m from off_dates) + 5 and new_is_off), 1,
  'cell-edit history records the OFF value');

select * from finish();
rollback;
