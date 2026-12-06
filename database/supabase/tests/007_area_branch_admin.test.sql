-- pgTAP: Edit Area / Edit Branch / Edit Store Manager / Suspend Branch authorization (migrations 0025).
-- STATUS: NOT EXECUTED (no local Postgres/Supabase stack in the authoring sandbox; remote SQL is not authorized). Run only against a LOCAL stack: supabase test db
begin;
select plan(19);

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

insert into public.store_manager_assignments(store_id, profile_id, employee_id) values ('20000000-0000-0000-0000-00000000000a','30000000-0000-0000-0000-0000000000a3','40000000-0000-0000-0000-0000000000a3');
create or replace function pg_temp.as_user(uid uuid) returns void language plpgsql as $f$
begin perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true); end $f$;
set local role authenticated;

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select lives_ok($$ select public.rpc_update_area('10000000-0000-0000-0000-00000000000a','Area A2','+201000000000','a@b.co','d','Cairo',30.1,31.2,'AM A Renamed') $$, 'HR edits an area incl. manager name');
select is((select full_name from public.profiles where id='30000000-0000-0000-0000-0000000000a2'), 'AM A Renamed', 'area manager profile name updated');
select throws_ok($$ select public.rpc_update_area('10000000-0000-0000-0000-00000000000a','Area A2',null,'bad-email') $$, '23514', null, 'invalid area email rejected by CHECK');
select lives_ok($$ select public.rpc_update_store('20000000-0000-0000-0000-00000000000a','STORE-A2','Store A2','Addr',30.5,31.5,150) $$, 'HR edits a branch');
select throws_ok($$ select public.rpc_update_store('20000000-0000-0000-0000-00000000000a','STORE-B','x','',30,31,100) $$, '23505', null, 'duplicate Store ID rejected');
select lives_ok($$ select public.rpc_update_store_manager('20000000-0000-0000-0000-00000000000a','SM A Renamed','S-SMA2') $$, 'HR edits the store manager name and Staff ID');
select is((select staff_id::text from public.employees where id='40000000-0000-0000-0000-0000000000a3'), 'S-SMA2', 'Staff ID changed on the manager employee record');
select is((select store_code::text from public.stores where id='20000000-0000-0000-0000-00000000000a'), 'STORE-A2', 'manager edit left the Store ID untouched');
select is((select auth_user_id::text from public.profiles where id='30000000-0000-0000-0000-0000000000a3'), '00000000-0000-0000-0000-0000000000a3', 'manager edit left the auth identity untouched');
select is((select (public.rpc_suspend_store('20000000-0000-0000-0000-00000000000b'))->>'ok'), 'true', 'HR suspends a branch');
select is((select status::text from public.stores where id='20000000-0000-0000-0000-00000000000b'), 'suspended', 'branch is suspended, not deleted');
select is((select count(*)::int from public.audit_logs where action in ('area.update','store.update','store.manager_update','store.suspend')), 4, 'edits and suspension are audited');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select throws_ok($$ select public.rpc_update_area('10000000-0000-0000-0000-00000000000a','Nope') $$, '42501', null, 'area manager cannot edit an area (HR only)');
select throws_ok($$ select public.rpc_suspend_store('20000000-0000-0000-0000-00000000000a') $$, '42501', null, 'area manager cannot suspend a branch even in the assigned area (HR only)');
select throws_ok($$ select public.rpc_suspend_store('20000000-0000-0000-0000-00000000000b') $$, '42501', null, 'area manager cannot suspend a branch in another area');
select is((select status::text from public.stores where id='20000000-0000-0000-0000-00000000000a'), 'active', 'branch in the assigned area is still active after the area manager attempt');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select throws_ok($$ select public.rpc_update_store_manager('20000000-0000-0000-0000-00000000000a','X Y','S-X') $$, '42501', null, 'store manager cannot edit manager data or branches');
select throws_ok($$ select public.rpc_suspend_store('20000000-0000-0000-0000-00000000000a') $$, '42501', null, 'store manager cannot suspend a branch');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a5');
select throws_ok($$ select public.rpc_suspend_store('20000000-0000-0000-0000-00000000000a') $$, '42501', null, 'employee cannot suspend a branch');

select * from finish();
rollback;
