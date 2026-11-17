-- pgTAP: schedule authorization matrix (migration 0015). STATUS: NOT EXECUTED (no local Postgres/Supabase stack; live SQL not authorized).
-- Run only against a LOCAL stack: supabase test db
begin;
select plan(26);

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

-- ===== service-role RPC layer (the Edge Function path); run as the table owner, caller identified by auth uuid =====
select throws_ok($$ select public.svc_store_roster('00000000-0000-0000-0000-0000000000a1','20000000-0000-0000-0000-00000000000a') $$, '42501', null, 'master: roster denied');
select throws_ok($$ select public.svc_store_roster('00000000-0000-0000-0000-0000000000a2','20000000-0000-0000-0000-00000000000a') $$, '42501', null, 'area manager: roster denied');
select throws_ok($$ select public.svc_store_roster('00000000-0000-0000-0000-0000000000a5','20000000-0000-0000-0000-00000000000a') $$, '42501', null, 'employee: roster denied');
select throws_ok($$ select public.svc_store_roster('00000000-0000-0000-0000-0000000000a4','20000000-0000-0000-0000-00000000000a') $$, '42501', null, 'other-store manager: roster denied');
select lives_ok($$ select public.svc_store_roster('00000000-0000-0000-0000-0000000000a3','20000000-0000-0000-0000-00000000000a') $$, 'own-store manager: roster allowed');
select throws_ok($$ select public.svc_create_schedule_upload('00000000-0000-0000-0000-0000000000a1','20000000-0000-0000-0000-00000000000a','f.xlsx',repeat('b',64),'2026-09-01','[{"staff_id":"S-EA","work_date":"2026-09-11","code":"AM"}]'::jsonb) $$, '42501', null, 'master: upload denied');
select throws_ok($$ select public.svc_create_schedule_upload('00000000-0000-0000-0000-0000000000a2','20000000-0000-0000-0000-00000000000a','f.xlsx',repeat('b',64),'2026-09-01','[{"staff_id":"S-EA","work_date":"2026-09-11","code":"AM"}]'::jsonb) $$, '42501', null, 'area manager: upload denied');
select lives_ok($$ select public.svc_create_schedule_upload('00000000-0000-0000-0000-0000000000a3','20000000-0000-0000-0000-00000000000a','f.xlsx',repeat('b',64),'2026-09-01','[{"staff_id":"s-ea","work_date":"2026-09-11","code":"am"}]'::jsonb) $$, 'own-store manager: upload allowed (case-insensitive staff id and code)');
select throws_ok($$ select public.svc_confirm_schedule_upload('00000000-0000-0000-0000-0000000000a1','60000000-0000-0000-0000-0000000000a1', false) $$, '42501', null, 'master: confirm denied');
select throws_ok($$ select public.svc_confirm_schedule_upload('00000000-0000-0000-0000-0000000000a2','60000000-0000-0000-0000-0000000000a1', false) $$, '42501', null, 'area manager: confirm denied');
select throws_ok($$ select public.svc_cancel_schedule_upload('00000000-0000-0000-0000-0000000000a2','60000000-0000-0000-0000-0000000000a1') $$, '42501', null, 'area manager: cancel denied');
select throws_ok($$ select public.svc_cancel_schedule_upload('00000000-0000-0000-0000-0000000000a4','60000000-0000-0000-0000-0000000000a1') $$, '42501', null, 'other-store manager: cancel denied');

-- ===== RLS read paths (impersonating each role; clients have SELECT only) =====
create or replace function pg_temp.as_user(uid uuid) returns void language plpgsql as $f$
begin perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true); end $f$;
set local role authenticated;

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select is((select count(*)::int from public.schedule_entries), 0, 'master reads 0 schedule entries');
select is((select count(*)::int from public.schedule_uploads), 0, 'master reads 0 upload records');
select is((select count(*)::int from public.schedule_entry_history), 0, 'master reads 0 history rows');
select is((select count(*)::int from public.rpc_list_schedule_uploads()), 0, 'master: rpc_list_schedule_uploads empty');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select is((select count(*)::int from public.schedule_entries), 2, 'area manager A reads only store-A entries (employee + manager)');
select is((select count(*)::int from public.schedule_uploads), 1, 'area manager A reads upload records of own area (read-only)');
select is((select count(*)::int from public.schedule_entry_history), 1, 'area manager A reads history of own area');
select throws_ok($$ insert into public.schedule_entries(employee_id, work_date, shift_id) values ('40000000-0000-0000-0000-0000000000a5','2026-09-12','50000000-0000-0000-0000-0000000000a1') $$, '42501', null, 'area manager: no direct write path');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select is((select count(*)::int from public.schedule_entries), 2, 'store manager A reads own-store entries only');
select is((select count(*)::int from public.schedule_entries where employee_id = '40000000-0000-0000-0000-0000000000a6'), 0, 'store manager A cannot read store B entries');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a4');
select is((select count(*)::int from public.schedule_uploads), 0, 'store manager B cannot read store A upload records');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a5');
select is((select count(*)::int from public.schedule_entries), 1, 'employee reads own schedule only');
select is((select count(*)::int from public.schedule_entry_history), 0, 'employee reads no history rows');
select is((select count(*)::int from public.schedule_uploads), 0, 'employee reads no upload records');

select * from finish();
rollback;
