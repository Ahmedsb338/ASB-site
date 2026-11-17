-- pgTAP: dashboard + report RPC authorization and scoping (migration 0017). STATUS: NOT EXECUTED (no local Postgres/Supabase stack; live SQL not authorized).
-- Run only against a LOCAL stack: supabase test db
begin;
select plan(10);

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
 ('40000000-0000-0000-0000-0000000000a6','30000000-0000-0000-0000-0000000000a6','S-EB','20000000-0000-0000-0000-00000000000b');
insert into public.role_assignments(profile_id, role, area_id, store_id) values
 ('30000000-0000-0000-0000-0000000000a2','area_manager','10000000-0000-0000-0000-00000000000a',null),
 ('30000000-0000-0000-0000-0000000000a3','store_manager',null,'20000000-0000-0000-0000-00000000000a'),
 ('30000000-0000-0000-0000-0000000000a4','store_manager',null,'20000000-0000-0000-0000-00000000000b'),
 ('30000000-0000-0000-0000-0000000000a5','employee',null,null), ('30000000-0000-0000-0000-0000000000a6','employee',null,null);
insert into public.shift_definitions(id, code, name, start_time, end_time) values ('50000000-0000-0000-0000-0000000000a1','AM','Morning','08:00','16:00');
insert into public.schedule_entries(employee_id, work_date, shift_id) values
 ('40000000-0000-0000-0000-0000000000a5','2026-09-10','50000000-0000-0000-0000-0000000000a1'),
 ('40000000-0000-0000-0000-0000000000a3','2026-09-10','50000000-0000-0000-0000-0000000000a1'),
 ('40000000-0000-0000-0000-0000000000a6','2026-09-10','50000000-0000-0000-0000-0000000000a1');

insert into public.schedule_entries(id, employee_id, work_date, shift_id) values
 ('70000000-0000-0000-0000-0000000000a1','40000000-0000-0000-0000-0000000000a5',(now() at time zone 'Africa/Cairo')::date,'50000000-0000-0000-0000-0000000000a1');
insert into public.attendance_events(employee_id, store_id, event_type, business_date, schedule_entry_id, latitude, longitude, accuracy_m, distance_m, idempotency_key, credential_id, challenge_id, late_minutes)
 values ('40000000-0000-0000-0000-0000000000a5','20000000-0000-0000-0000-00000000000a','check_in',(now() at time zone 'Africa/Cairo')::date,'70000000-0000-0000-0000-0000000000a1',30,31,5,5,'idem-key-0001','cred',gen_random_uuid(),12);

create or replace function pg_temp.as_user(uid uuid) returns void language plpgsql as $f$
begin perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true); end $f$;
set local role authenticated;

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a5');
select throws_ok($$ select public.rpc_dashboard_summary() $$, '42501', null, 'employee: dashboard denied');
select throws_ok($$ select * from public.rpc_attendance_report(current_date - 3, current_date) $$, '42501', null, 'employee: report denied');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select is((public.rpc_dashboard_summary()->'schedule'->>'available'), 'false', 'master/HR: schedule-derived metrics are unavailable');
select is((public.rpc_dashboard_summary()->>'stores_in_scope'), '2', 'master: all stores in scope');
select is((select shift_code from public.rpc_attendance_report((now() at time zone 'Africa/Cairo')::date, (now() at time zone 'Africa/Cairo')::date) limit 1), null, 'master/HR: report has no shift (schedule-derived) data');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select is((public.rpc_dashboard_summary()->'schedule'->>'available'), 'true', 'store manager: schedule metrics available for own store');
select is((select shift_code from public.rpc_attendance_report((now() at time zone 'Africa/Cairo')::date, (now() at time zone 'Africa/Cairo')::date) limit 1), 'AM', 'store manager: report includes shift code');
select throws_ok($$ select public.rpc_dashboard_summary('20000000-0000-0000-0000-00000000000b') $$, '42501', null, 'store manager: other store denied');
select throws_ok($$ select * from public.rpc_attendance_report(current_date - 200, current_date) $$, '22023', null, 'range over 92 days rejected');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select is((public.rpc_dashboard_summary()->>'stores_in_scope'), '1', 'area manager: only own area store in scope');

select * from finish();
rollback;
