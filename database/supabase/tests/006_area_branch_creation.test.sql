-- pgTAP: area / branch creation authorization (HR/master UI Add Area / Add Branch). STATUS: NOT EXECUTED (no local Postgres/Supabase stack; live SQL not authorized).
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

create or replace function pg_temp.as_user(uid uuid) returns void language plpgsql as $f$
begin perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true); end $f$;
set local role authenticated;

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select lives_ok($$ select public.rpc_create_area('AREA-C','Area C','المنطقة ج') $$, 'master creates an area');
select throws_ok($$ select public.rpc_create_area('AREA-C','Dup') $$, '23505', null, 'duplicate area code rejected');
select lives_ok($$ select public.rpc_create_store('STORE-C','Store C',30.1,31.1,120,'10000000-0000-0000-0000-00000000000a','فرع ج') $$, 'master creates a branch in any area');
select throws_ok($$ select public.rpc_create_store('STORE-C','Dup',30.1,31.1,120,'10000000-0000-0000-0000-00000000000a') $$, '23505', null, 'duplicate branch code rejected');
select is((select count(*)::int from public.audit_logs where action in ('area.create','store.create')), 2, 'both creations are audited');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select throws_ok($$ select public.rpc_create_area('AREA-D','Nope') $$, '42501', null, 'area manager cannot create an area');
select lives_ok($$ select public.rpc_create_store('STORE-D','Store D',30.2,31.2,100,'10000000-0000-0000-0000-00000000000a') $$, 'area manager creates a branch in own area');
select throws_ok($$ select public.rpc_create_store('STORE-E','Nope',30.2,31.2,100,'10000000-0000-0000-0000-00000000000b') $$, '42501', null, 'area manager cannot create a branch in another area');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select throws_ok($$ select public.rpc_create_store('STORE-F','Nope',30.2,31.2,100,'10000000-0000-0000-0000-00000000000a') $$, '42501', null, 'store manager cannot create a branch');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a5');
select throws_ok($$ select public.rpc_create_area('AREA-G','Nope') $$, '42501', null, 'employee cannot create an area');

select * from finish();
rollback;
