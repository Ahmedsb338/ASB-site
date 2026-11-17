-- pgTAP: single-cell schedule editing + month view (migration 0016). STATUS: NOT EXECUTED (no local Postgres/Supabase stack; live SQL not authorized).
-- Run only against a LOCAL stack: supabase test db
begin;
select plan(22);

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
insert into public.schedule_uploads(id, store_id, uploaded_by, file_name, file_sha256, month, row_count, status) values
 ('60000000-0000-0000-0000-0000000000a1','20000000-0000-0000-0000-00000000000a','30000000-0000-0000-0000-0000000000a3','a.xlsx',repeat('a',64),'2026-09-01',1,'preview');
insert into public.schedule_entry_history(entry_id, employee_id, work_date, shift_id) values
 (gen_random_uuid(),'40000000-0000-0000-0000-0000000000a5','2026-09-09','50000000-0000-0000-0000-0000000000a1');


insert into public.shift_definitions(id, code, name, start_time, end_time, active) values ('50000000-0000-0000-0000-0000000000a2','PM','Evening','16:00','23:00', false);
-- A past entry with attendance, and a future entry without
insert into public.schedule_entries(id, employee_id, work_date, shift_id) values
 ('70000000-0000-0000-0000-0000000000a1','40000000-0000-0000-0000-0000000000a5',(now() at time zone 'Africa/Cairo')::date,'50000000-0000-0000-0000-0000000000a1');
insert into public.attendance_events(employee_id, store_id, event_type, business_date, schedule_entry_id, latitude, longitude, accuracy_m, distance_m, idempotency_key, credential_id, challenge_id)
 values ('40000000-0000-0000-0000-0000000000a5','20000000-0000-0000-0000-00000000000a','check_in',(now() at time zone 'Africa/Cairo')::date,'70000000-0000-0000-0000-0000000000a1',30,31,5,5,'idem-key-0001','cred',gen_random_uuid());

create or replace function pg_temp.as_user(uid uuid) returns void language plpgsql as $f$
begin perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true); end $f$;
set local role authenticated;

-- ===== authorization =====
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$ select public.rpc_set_schedule_cell('40000000-0000-0000-0000-0000000000a5',(now() at time zone 'Africa/Cairo')::date + 5,'am','') $$, '42501', null, 'master (HR): cell edit denied');
select throws_ok($$ select public.rpc_schedule_month('20000000-0000-0000-0000-00000000000a', date_trunc('month', now())::date) $$, '42501', null, 'master (HR): month view denied');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select throws_ok($$ select public.rpc_set_schedule_cell('40000000-0000-0000-0000-0000000000a5',(now() at time zone 'Africa/Cairo')::date + 5,'am','') $$, '42501', null, 'area manager: cell edit denied');
select lives_ok($$ select public.rpc_schedule_month('20000000-0000-0000-0000-00000000000a', date_trunc('month', now())::date) $$, 'area manager: month view of own area allowed');
select throws_ok($$ select public.rpc_schedule_month('20000000-0000-0000-0000-00000000000b', date_trunc('month', now())::date) $$, '42501', null, 'area manager: month view of another area denied');
select is((select (public.rpc_schedule_month('20000000-0000-0000-0000-00000000000a', date_trunc('month', now())::date)->>'can_manage')::boolean), false, 'area manager: can_manage = false');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a5');
select throws_ok($$ select public.rpc_set_schedule_cell('40000000-0000-0000-0000-0000000000a5',(now() at time zone 'Africa/Cairo')::date + 5,'am','') $$, '42501', null, 'employee: cell edit denied (even own cell)');
select throws_ok($$ select public.rpc_schedule_month('20000000-0000-0000-0000-00000000000a', date_trunc('month', now())::date) $$, '42501', null, 'employee: month view denied');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a4');
select throws_ok($$ select public.rpc_set_schedule_cell('40000000-0000-0000-0000-0000000000a5',(now() at time zone 'Africa/Cairo')::date + 5,'am','') $$, '42501', null, 'other-store manager: cell edit denied');
select throws_ok($$ select public.rpc_set_schedule_cell(gen_random_uuid(),(now() at time zone 'Africa/Cairo')::date + 5,'am','') $$, '42501', null, 'unknown employee id answers the same as a foreign one');

-- ===== own-store Store Manager behavior =====
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select is((public.rpc_set_schedule_cell('40000000-0000-0000-0000-0000000000a5',(now() at time zone 'Africa/Cairo')::date + 5,'am','')->>'ok'), 'true', 'own store: create entry (case-insensitive code)');
select is((public.rpc_set_schedule_cell('40000000-0000-0000-0000-0000000000a5',(now() at time zone 'Africa/Cairo')::date + 5,'ANNUAL LEAVE','AM')->>'code'), 'ANNUAL_LEAVE', 'own store: change AM -> annual leave');
select is((public.rpc_set_schedule_cell('40000000-0000-0000-0000-0000000000a5',(now() at time zone 'Africa/Cairo')::date + 5,'sick_leave','AM')->>'code'), 'STALE_ENTRY', 'stale expected value is rejected');
select is((public.rpc_set_schedule_cell('40000000-0000-0000-0000-0000000000a5',(now() at time zone 'Africa/Cairo')::date + 6,'XX','')->>'code'), 'UNKNOWN_CODE', 'unknown shift code rejected, nothing created');
select is((public.rpc_set_schedule_cell('40000000-0000-0000-0000-0000000000a5',(now() at time zone 'Africa/Cairo')::date + 6,'PM','')->>'code'), 'SHIFT_INACTIVE', 'inactive shift rejected');
select is((public.rpc_set_schedule_cell('40000000-0000-0000-0000-0000000000a5',(now() at time zone 'Africa/Cairo')::date - 1,'AM','')->>'code'), 'DATE_IN_PAST', 'past business date rejected');
select is((public.rpc_set_schedule_cell('40000000-0000-0000-0000-0000000000a5',(now() at time zone 'Africa/Cairo')::date,'ANNUAL_LEAVE','AM')->>'code'), 'HAS_ATTENDANCE', 'cell with attendance cannot be edited');
select is((public.rpc_set_schedule_cell('40000000-0000-0000-0000-0000000000a5',(now() at time zone 'Africa/Cairo')::date + 5,'','ANNUAL_LEAVE')->>'ok'), 'true', 'clear entry');
select is((select count(*)::int from public.schedule_entries where employee_id = '40000000-0000-0000-0000-0000000000a5' and work_date = (now() at time zone 'Africa/Cairo')::date + 5), 0, 'cleared entry is gone');

reset role;
select is((select count(*)::int from public.schedule_entry_history where change_kind in ('cell_edit','cell_clear')), 3, 'history rows: create, change, clear (append-only record)');
select throws_ok($$ delete from public.schedule_entry_history $$, '42501', null, 'history is append-only');
select is((select count(*)::int from public.audit_logs where action in ('schedule.cell_edit','schedule.cell_cleared')), 3, 'audit events written for each successful change only');

select * from finish();
rollback;
