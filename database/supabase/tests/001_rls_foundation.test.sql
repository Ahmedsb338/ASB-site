-- pgTAP RLS/authorization tests for Phase 2. STATUS: NOT EXECUTED (no Postgres/Supabase available when written).
-- Run: supabase test db   (requires local Supabase stack)
begin;
select plan(16);

-- Fixtures (superuser context). Auth users: master, AM-A, SM-A, SM-B, EMP-A, EMP-B
insert into auth.users(id, email, email_confirmed_at) values
 ('00000000-0000-0000-0000-0000000000a1','master@test.local',now()),
 ('00000000-0000-0000-0000-0000000000a2','am-a@test.local',now()),
 ('00000000-0000-0000-0000-0000000000a3','sm-a@test.local',now()),
 ('00000000-0000-0000-0000-0000000000a4','sm-b@test.local',now()),
 ('00000000-0000-0000-0000-0000000000a5','emp-a@test.local',now()),
 ('00000000-0000-0000-0000-0000000000a6','emp-b@test.local',now());

select lives_ok($$ select app_private.bootstrap_master('00000000-0000-0000-0000-0000000000a1','Test Master') $$, 'bootstrap creates first master');
select throws_ok($$ select app_private.bootstrap_master('00000000-0000-0000-0000-0000000000a2','Second') $$, 'P0001', null, 'second bootstrap refused');

insert into public.areas(id, code, name) values
 ('10000000-0000-0000-0000-00000000000a','AREA-A','Area A'),('10000000-0000-0000-0000-00000000000b','AREA-B','Area B');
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
 ('30000000-0000-0000-0000-0000000000a5','employee',null,null),
 ('30000000-0000-0000-0000-0000000000a6','employee',null,null);

-- Constraint tests (superuser)
select throws_ok($$ insert into public.role_assignments(profile_id, role, store_id) values ('30000000-0000-0000-0000-0000000000a5','store_manager','20000000-0000-0000-0000-00000000000a') $$,
  '23505', null, 'second active Store Manager role for a store rejected');
select throws_ok($$ insert into public.store_manager_assignments(store_id, profile_id, employee_id, starts_at) values
  ('20000000-0000-0000-0000-00000000000a','30000000-0000-0000-0000-0000000000a3','40000000-0000-0000-0000-0000000000a3','2026-01-01'),
  ('20000000-0000-0000-0000-00000000000a','30000000-0000-0000-0000-0000000000a5','40000000-0000-0000-0000-0000000000a5','2026-06-01') $$,
  '23P01', null, 'overlapping manager assignments rejected');
select throws_ok($$ update public.audit_logs set action = 'tamper' $$, '42501', null, 'audit log update blocked');

-- Impersonation helper
create or replace function pg_temp.as_user(uid uuid) returns void language plpgsql as $f$
begin perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true); end $f$;
set local role authenticated;

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select is((select count(*)::int from public.stores), 2, 'master sees all stores');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select results_eq($$ select store_code::text from public.stores $$, $$ values ('STORE-A') $$, 'area manager A sees only own-area store');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select is((select count(*)::int from public.employees), 2, 'store manager A sees own store employees only (self + emp A)');
select is((select count(*)::int from public.employees where staff_id = 'S-EB'), 0, 'store manager A cannot see store B employee');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a5');
select is((select count(*)::int from public.employees), 1, 'employee sees only own employee row');
select is((select count(*)::int from public.stores), 0, 'employee has no direct store (coordinate) access');
select throws_ok($$ insert into public.role_assignments(profile_id, role) values ('30000000-0000-0000-0000-0000000000a5','master') $$, '42501', null, 'employee cannot self-promote');
select throws_ok($$ select public.rpc_create_area('X1','Nope') $$, '42501', null, 'non-master cannot create area');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select throws_ok($$ select public.rpc_create_store('NEW-1','N',30,31,100,'10000000-0000-0000-0000-00000000000b') $$, '42501', null, 'area manager cannot create store in another area');

select * from finish();
rollback;
