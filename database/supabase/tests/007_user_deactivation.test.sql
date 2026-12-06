-- pgTAP: scoped user deactivation and directory authorization (migrations 0019-0020). STATUS: NOT EXECUTED (no local Postgres/Supabase stack; live SQL is not authorized).
-- Run only against a LOCAL stack: supabase test db
begin;
select plan(41);

insert into auth.users(id, email, email_confirmed_at) values
 ('00000000-0000-0000-0000-0000000000a1','master@test.local',now()), ('00000000-0000-0000-0000-0000000000a2','am-a@test.local',now()),
 ('00000000-0000-0000-0000-0000000000a3','am-b@test.local',now()),   ('00000000-0000-0000-0000-0000000000a4','sm-a@test.local',now()),
 ('00000000-0000-0000-0000-0000000000a5','sm-b@test.local',now()),   ('00000000-0000-0000-0000-0000000000a6','emp-a@test.local',now()),
 ('00000000-0000-0000-0000-0000000000a7','emp-b@test.local',now()),  ('00000000-0000-0000-0000-0000000000a8','multi-in@test.local',now()),
 ('00000000-0000-0000-0000-0000000000a9','multi-out@test.local',now()), ('00000000-0000-0000-0000-0000000000b1','emp-c@test.local',now());
select app_private.bootstrap_master('00000000-0000-0000-0000-0000000000a1','Test Master');

insert into public.areas(id, code, name) values
 ('10000000-0000-0000-0000-00000000000a','AREA-A','Area A'),
 ('10000000-0000-0000-0000-00000000000b','AREA-B','Area B');
insert into public.stores(id, store_code, name, name_ar, area_id, latitude, longitude, radius_m) values
 ('20000000-0000-0000-0000-00000000000a','STORE-A','Store A','متجر أ','10000000-0000-0000-0000-00000000000a',30.0,31.0,100),
 ('20000000-0000-0000-0000-00000000000b','STORE-B','Store B','متجر ب','10000000-0000-0000-0000-00000000000b',31.0,32.0,100),
 ('20000000-0000-0000-0000-00000000000c','STORE-C','Store C','متجر ج','10000000-0000-0000-0000-00000000000a',30.2,31.2,100),
 ('20000000-0000-0000-0000-00000000000d','STORE-D','Store D','متجر د','10000000-0000-0000-0000-00000000000b',31.2,32.2,100);
insert into public.profiles(id, auth_user_id, full_name, email, status) values
 ('30000000-0000-0000-0000-0000000000a2','00000000-0000-0000-0000-0000000000a2','AM A','am-a@test.local','active'),
 ('30000000-0000-0000-0000-0000000000a3','00000000-0000-0000-0000-0000000000a3','AM B','am-b@test.local','active'),
 ('30000000-0000-0000-0000-0000000000a4','00000000-0000-0000-0000-0000000000a4','SM A','sm-a@test.local','active'),
 ('30000000-0000-0000-0000-0000000000a5','00000000-0000-0000-0000-0000000000a5','SM B','sm-b@test.local','active'),
 ('30000000-0000-0000-0000-0000000000a6','00000000-0000-0000-0000-0000000000a6','Emp A','emp-a@test.local','active'),
 ('30000000-0000-0000-0000-0000000000a7','00000000-0000-0000-0000-0000000000a7','Emp B','emp-b@test.local','active'),
 ('30000000-0000-0000-0000-0000000000a8','00000000-0000-0000-0000-0000000000a8','Multi In','multi-in@test.local','active'),
 ('30000000-0000-0000-0000-0000000000a9','00000000-0000-0000-0000-0000000000a9','Multi Out','multi-out@test.local','active'),
 ('30000000-0000-0000-0000-0000000000b1','00000000-0000-0000-0000-0000000000b1','Emp C','emp-c@test.local','active');
insert into public.employees(id, profile_id, staff_id, store_id) values
 ('40000000-0000-0000-0000-0000000000a4','30000000-0000-0000-0000-0000000000a4','S-SMA','20000000-0000-0000-0000-00000000000a'),
 ('40000000-0000-0000-0000-0000000000a5','30000000-0000-0000-0000-0000000000a5','S-SMB','20000000-0000-0000-0000-00000000000b'),
 ('40000000-0000-0000-0000-0000000000a6','30000000-0000-0000-0000-0000000000a6','S-EA','20000000-0000-0000-0000-00000000000a'),
 ('40000000-0000-0000-0000-0000000000a7','30000000-0000-0000-0000-0000000000a7','S-EB','20000000-0000-0000-0000-00000000000b'),
 ('40000000-0000-0000-0000-0000000000a8','30000000-0000-0000-0000-0000000000a8','S-MI','20000000-0000-0000-0000-00000000000a'),
 ('40000000-0000-0000-0000-0000000000a9','30000000-0000-0000-0000-0000000000a9','S-MO','20000000-0000-0000-0000-00000000000a'),
 ('40000000-0000-0000-0000-0000000000b1','30000000-0000-0000-0000-0000000000b1','S-EC','20000000-0000-0000-0000-00000000000a');
insert into public.role_assignments(profile_id, role, area_id, store_id) values
 ('30000000-0000-0000-0000-0000000000a2','area_manager','10000000-0000-0000-0000-00000000000a',null),
 ('30000000-0000-0000-0000-0000000000a3','area_manager','10000000-0000-0000-0000-00000000000b',null),
 ('30000000-0000-0000-0000-0000000000a4','store_manager',null,'20000000-0000-0000-0000-00000000000a'),
 ('30000000-0000-0000-0000-0000000000a5','store_manager',null,'20000000-0000-0000-0000-00000000000b'),
 ('30000000-0000-0000-0000-0000000000a4','employee',null,null), ('30000000-0000-0000-0000-0000000000a5','employee',null,null),
 ('30000000-0000-0000-0000-0000000000a6','employee',null,null), ('30000000-0000-0000-0000-0000000000a7','employee',null,null),
 ('30000000-0000-0000-0000-0000000000a8','employee',null,null), ('30000000-0000-0000-0000-0000000000a8','store_manager',null,'20000000-0000-0000-0000-00000000000c'),
 ('30000000-0000-0000-0000-0000000000a9','employee',null,null), ('30000000-0000-0000-0000-0000000000a9','store_manager',null,'20000000-0000-0000-0000-00000000000d'),
 ('30000000-0000-0000-0000-0000000000b1','employee',null,null);
insert into public.store_manager_assignments(store_id, profile_id, employee_id, starts_at) values
 ('20000000-0000-0000-0000-00000000000a','30000000-0000-0000-0000-0000000000a4','40000000-0000-0000-0000-0000000000a4',now() - interval '1 day'),
 ('20000000-0000-0000-0000-00000000000b','30000000-0000-0000-0000-0000000000a5','40000000-0000-0000-0000-0000000000a5',now() - interval '1 day'),
 ('20000000-0000-0000-0000-00000000000c','30000000-0000-0000-0000-0000000000a8','40000000-0000-0000-0000-0000000000a8',now() - interval '1 day'),
 ('20000000-0000-0000-0000-00000000000d','30000000-0000-0000-0000-0000000000a9','40000000-0000-0000-0000-0000000000a9',now() - interval '1 day');
insert into app_private.profile_login_identities(profile_id, auth_user_id, synthetic_email) values
 ('30000000-0000-0000-0000-0000000000a6','00000000-0000-0000-0000-0000000000a6','emp-a@login.invalid');
insert into app_private.store_login_identities(store_id, profile_id, auth_user_id, synthetic_email) values
 ('20000000-0000-0000-0000-00000000000a','30000000-0000-0000-0000-0000000000a4','00000000-0000-0000-0000-0000000000a4','store-a@login.invalid');
insert into app_private.invitations(kind, profile_id, store_id, token_hash, expires_at, created_by) values
 ('employee','30000000-0000-0000-0000-0000000000a6','20000000-0000-0000-0000-00000000000a',repeat('a',64),now() + interval '1 day',(select id from public.profiles where auth_user_id = '00000000-0000-0000-0000-0000000000a1'));
insert into app_private.passkey_credentials(profile_id, credential_id, public_key) values
 ('30000000-0000-0000-0000-0000000000a6','cred-emp-a','public-key');

create or replace function pg_temp.as_user(uid uuid) returns void language plpgsql as $f$
begin perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true); end $f$;

select is(has_function_privilege('service_role', 'public.svc_deactivate_user(uuid,uuid,text)', 'EXECUTE'), true, 'service role can call deactivation RPC');
select is(has_function_privilege('authenticated', 'public.svc_deactivate_user(uuid,uuid,text)', 'EXECUTE'), false, 'authenticated cannot call deactivation RPC');
select is(has_function_privilege('authenticated', 'public.rpc_employee_directory(integer,integer,text)', 'EXECUTE'), true, 'authenticated can call the directory RPC');
select is(has_function_privilege('anon', 'public.rpc_employee_directory(integer,integer,text)', 'EXECUTE'), false, 'anon cannot call the directory RPC');

set local role authenticated;

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select is((select count(*)::int from public.rpc_employee_directory()), 5, 'area manager directory is limited to own area employees');
select is((select count(*)::int from public.rpc_employee_directory() where profile_id = '30000000-0000-0000-0000-0000000000a7'), 0, 'area manager cannot see another area employee');
select is((select can_deactivate from public.rpc_employee_directory() where profile_id = '30000000-0000-0000-0000-0000000000a6'), true, 'area manager can deactivate own-area employee');
select is((select can_deactivate from public.rpc_employee_directory() where profile_id = '30000000-0000-0000-0000-0000000000a9'), false, 'multi-store target outside the area is not deactivatable');
select is((select store_name_ar from public.rpc_employee_directory() where profile_id = '30000000-0000-0000-0000-0000000000a6'), 'متجر أ', 'directory exposes the Arabic store name');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a4');
select is((select count(*)::int from public.rpc_employee_directory()), 5, 'store manager directory is limited to own store');
select is((select count(*)::int from public.rpc_employee_directory() where profile_id = '30000000-0000-0000-0000-0000000000a7'), 0, 'store manager cannot see another store employee');
select is((select can_deactivate from public.rpc_employee_directory() where profile_id = '30000000-0000-0000-0000-0000000000a6'), false, 'store manager cannot deactivate employees');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a6');
select is((select count(*)::int from public.rpc_employee_directory()), 1, 'employee directory contains only their own record');
select is((select can_deactivate from public.rpc_employee_directory() where profile_id = '30000000-0000-0000-0000-0000000000a6'), false, 'employee cannot deactivate self');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select is((select count(*)::int from public.rpc_employee_directory()), 10, 'master directory contains every profile');
select is((select can_deactivate from public.rpc_employee_directory() where profile_id = '30000000-0000-0000-0000-0000000000a6'), true, 'master can deactivate an employee');
select is((select can_deactivate from public.rpc_employee_directory() where profile_id = (select id from public.profiles where auth_user_id = '00000000-0000-0000-0000-0000000000a1')), false, 'master cannot deactivate self');
select is((select can_deactivate from public.rpc_employee_directory() where profile_id = '30000000-0000-0000-0000-0000000000a3'), true, 'master can deactivate an area manager');

reset role;

select throws_ok($$ select public.svc_deactivate_user('00000000-0000-0000-0000-0000000000a2','30000000-0000-0000-0000-0000000000a7') $$, '42501', null, 'AM cannot deactivate an employee outside the area');
select throws_ok($$ select public.svc_deactivate_user('00000000-0000-0000-0000-0000000000a2','30000000-0000-0000-0000-0000000000a3') $$, '42501', null, 'AM cannot deactivate another AM');
select throws_ok($$ select public.svc_deactivate_user('00000000-0000-0000-0000-0000000000a2','30000000-0000-0000-0000-0000000000a9') $$, '42501', null, 'AM cannot deactivate a multi-store target with an outside store');
select throws_ok($$ select public.svc_deactivate_user('00000000-0000-0000-0000-0000000000a4','30000000-0000-0000-0000-0000000000b1') $$, '42501', null, 'store manager cannot deactivate');
select throws_ok($$ select public.svc_deactivate_user('00000000-0000-0000-0000-0000000000b1','30000000-0000-0000-0000-0000000000a6') $$, '42501', null, 'employee cannot deactivate');
select throws_ok($$ select public.svc_deactivate_user('00000000-0000-0000-0000-0000000000a2','30000000-0000-0000-0000-0000000000a1') $$, '42501', null, 'AM cannot deactivate the master');
select throws_ok($$ select public.svc_deactivate_user('00000000-0000-0000-0000-0000000000a1','30000000-0000-0000-0000-0000000000a1') $$, '42501', null, 'master cannot deactivate self');
select throws_ok($$ select public.svc_deactivate_user('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000ff') $$, '42501', null, 'unknown target is forbidden');

select lives_ok($$ select public.svc_deactivate_user('00000000-0000-0000-0000-0000000000a2','30000000-0000-0000-0000-0000000000b1') $$, 'AM deactivates an employee in the area');
select is((select status::text from public.profiles where id = '30000000-0000-0000-0000-0000000000b1'), 'deactivated', 'deactivation updates the profile status');
select is((select status::text from public.employees where profile_id = '30000000-0000-0000-0000-0000000000b1'), 'inactive', 'deactivation updates the employee status');

select lives_ok($$ select public.svc_deactivate_user('00000000-0000-0000-0000-0000000000a2','30000000-0000-0000-0000-0000000000a4') $$, 'AM deactivates a store manager in the area');
select is((select count(*)::int from public.store_manager_assignments where profile_id = '30000000-0000-0000-0000-0000000000a4' and ends_at is null), 0, 'active store-manager assignments are ended');
select is((select revoked_at is not null from app_private.store_login_identities where profile_id = '30000000-0000-0000-0000-0000000000a4'), true, 'store login identity is revoked');

select lives_ok($$ select public.svc_deactivate_user('00000000-0000-0000-0000-0000000000a2','30000000-0000-0000-0000-0000000000a8') $$, 'AM deactivates a multi-store target whose stores are all in the area');

select lives_ok($$ select public.svc_deactivate_user('00000000-0000-0000-0000-0000000000a1','30000000-0000-0000-0000-0000000000a6') $$, 'master deactivates an employee');
select is((select count(*)::int from public.audit_logs where action = 'user.deactivate' and entity_type = 'profile' and entity_id = '30000000-0000-0000-0000-0000000000a6' and actor_profile_id = (select id from public.profiles where auth_user_id = '00000000-0000-0000-0000-0000000000a1')), 1, 'deactivation is audited with the authenticated caller');
select is((select revoked_at is not null from app_private.profile_login_identities where profile_id = '30000000-0000-0000-0000-0000000000a6'), true, 'profile login identity is revoked');
select is((select revoked_at is not null from app_private.invitations where profile_id = '30000000-0000-0000-0000-0000000000a6'), true, 'open invitation is revoked');
select is((select revoked_at is not null from app_private.passkey_credentials where profile_id = '30000000-0000-0000-0000-0000000000a6'), true, 'passkey credentials are revoked');
select is((public.svc_deactivate_user('00000000-0000-0000-0000-0000000000a1','30000000-0000-0000-0000-0000000000a6')->>'already')::boolean, true, 'retrying a completed deactivation is safe and idempotent');

set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select is((select can_deactivate from public.rpc_employee_directory() where profile_id = '30000000-0000-0000-0000-0000000000a6'), false, 'deactivated user cannot be deactivated again');
select is((select profile_status from public.rpc_employee_directory() where profile_id = '30000000-0000-0000-0000-0000000000a6'), 'deactivated', 'directory reflects the deactivated status');

select * from finish();
rollback;
