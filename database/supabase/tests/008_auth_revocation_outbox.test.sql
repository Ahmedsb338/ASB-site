-- pgTAP: transactional Auth revocation outbox, reconciliation, zombie profiles and scope.
-- STATUS: NOT EXECUTED (no local Supabase/Postgres or Auth runtime authorized).
begin;
select plan(52);

insert into auth.users(id, email, email_confirmed_at) values
 ('00000000-0000-0000-0000-0000000000c1','outbox-master@test.local',now()),
 ('00000000-0000-0000-0000-0000000000c2','outbox-am@test.local',now()),
 ('00000000-0000-0000-0000-0000000000c3','outbox-target@test.local',now()),
 ('00000000-0000-0000-0000-0000000000c4','outbox-target2@test.local',now()),
 ('00000000-0000-0000-0000-0000000000c5','outbox-zombie@test.local',now()),
 ('00000000-0000-0000-0000-0000000000c6','outbox-inactive@test.local',now());
select app_private.bootstrap_master('00000000-0000-0000-0000-0000000000c1','Outbox Master');

insert into public.areas(id, code, name) values
 ('11000000-0000-0000-0000-00000000000a','OUTBOX-AREA-A','Outbox Area A'),
 ('11000000-0000-0000-0000-00000000000b','OUTBOX-AREA-B','Outbox Area B');
insert into public.stores(id, store_code, name, name_ar, area_id, latitude, longitude, radius_m) values
 ('21000000-0000-0000-0000-00000000000a','OUTBOX-A','Outbox Store A','متجر أ','11000000-0000-0000-0000-00000000000a',30.0,31.0,100),
 ('21000000-0000-0000-0000-00000000000b','OUTBOX-B','Outbox Store B','متجر ب','11000000-0000-0000-0000-00000000000b',31.0,32.0,100);
insert into public.profiles(id, auth_user_id, full_name, email, status) values
 ('31000000-0000-0000-0000-0000000000c2','00000000-0000-0000-0000-0000000000c2','Outbox AM','outbox-am@test.local','active'),
 ('31000000-0000-0000-0000-0000000000c3','00000000-0000-0000-0000-0000000000c3','Outbox Target','outbox-target@test.local','active'),
 ('31000000-0000-0000-0000-0000000000c4','00000000-0000-0000-0000-0000000000c4','Outbox Target 2','outbox-target2@test.local','active'),
 ('31000000-0000-0000-0000-0000000000c5','00000000-0000-0000-0000-0000000000c5','Outbox Zombie','outbox-zombie@test.local','active'),
 ('31000000-0000-0000-0000-0000000000c6','00000000-0000-0000-0000-0000000000c6','Outbox Inactive Scope','outbox-inactive@test.local','active');
insert into public.employees(id, profile_id, staff_id, store_id, status) values
 ('41000000-0000-0000-0000-0000000000c2','31000000-0000-0000-0000-0000000000c2','OUT-AM','21000000-0000-0000-0000-00000000000a','active'),
 ('41000000-0000-0000-0000-0000000000c3','31000000-0000-0000-0000-0000000000c3','OUT-T1','21000000-0000-0000-0000-00000000000a','active'),
 ('41000000-0000-0000-0000-0000000000c4','31000000-0000-0000-0000-0000000000c4','OUT-T2','21000000-0000-0000-0000-00000000000a','active'),
 ('41000000-0000-0000-0000-0000000000c6','31000000-0000-0000-0000-0000000000c6','OUT-T6','21000000-0000-0000-0000-00000000000b','inactive');
insert into public.role_assignments(profile_id, role, area_id, store_id) values
 ('31000000-0000-0000-0000-0000000000c2','area_manager','11000000-0000-0000-0000-00000000000a',null),
 ('31000000-0000-0000-0000-0000000000c3','employee',null,null),
 ('31000000-0000-0000-0000-0000000000c4','employee',null,null),
 ('31000000-0000-0000-0000-0000000000c6','store_manager',null,'21000000-0000-0000-0000-00000000000a');

create or replace function pg_temp.as_user(uid uuid) returns void language plpgsql as $f$
begin perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true); end $f$;

select has_table('app_private','auth_revocation_outbox','outbox table exists');
select is((select c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'app_private' and c.relname = 'auth_revocation_outbox'), true, 'outbox has RLS enabled');
select is(has_function_privilege('service_role','public.svc_claim_auth_revocation(uuid,text,integer)','EXECUTE'), true, 'service role can claim tasks');
select is(has_function_privilege('authenticated','public.svc_claim_auth_revocation(uuid,text,integer)','EXECUTE'), false, 'authenticated cannot claim tasks');
select is(has_function_privilege('authenticated','public.rpc_auth_revocation_status()','EXECUTE'), true, 'authenticated can read master status RPC');
select is(has_function_privilege('anon','public.rpc_auth_revocation_status()','EXECUTE'), false, 'anon cannot read master status RPC');
select is(has_function_privilege('authenticated','public.rpc_employee_directory(integer,integer,text)','EXECUTE'), true, 'authenticated can call bounded directory');
select is(has_function_privilege('anon','public.rpc_employee_directory(integer,integer,text)','EXECUTE'), false, 'anon cannot call bounded directory');

create temp table deact as
  select public.svc_deactivate_user('00000000-0000-0000-0000-0000000000c1','31000000-0000-0000-0000-0000000000c3','outbox test') as r;
select is((select r->>'already' from deact)::boolean, false, 'first deactivation is not already');
select is((select r->>'auth_revocation_status' from deact), 'pending', 'deactivation commits a pending Auth task');
select is((select count(*)::int from app_private.auth_revocation_outbox where profile_id = '31000000-0000-0000-0000-0000000000c3'), 1, 'one outbox row is created');
select is((select status from app_private.auth_revocation_outbox where profile_id = '31000000-0000-0000-0000-0000000000c3'), 'pending', 'outbox starts pending');
select is((select auth_user_id from app_private.auth_revocation_outbox where profile_id = '31000000-0000-0000-0000-0000000000c3'), '00000000-0000-0000-0000-0000000000c3'::uuid, 'outbox is tied to the Auth user');
select is((public.svc_deactivate_user('00000000-0000-0000-0000-0000000000c1','31000000-0000-0000-0000-0000000000c3',null)->>'already')::boolean, true, 'retry is idempotent');
select is((public.svc_deactivate_user('00000000-0000-0000-0000-0000000000c1','31000000-0000-0000-0000-0000000000c3',null)->>'auth_revocation_id'), (select r->>'auth_revocation_id' from deact), 'retry reuses the same task');

create temp table claim1 as
  select public.svc_claim_auth_revocation((select (r->>'auth_revocation_id')::uuid from deact), 'worker-a', 120) as r;
select is((select r->>'claimed' from claim1)::boolean, true, 'worker claims the task');
select is((select r->>'status' from claim1), 'processing', 'claim marks the task processing');
select is((select r->>'attempts' from claim1)::int, 1, 'claim increments attempts');
select is((public.svc_claim_auth_revocation((select (r->>'auth_revocation_id')::uuid from deact), 'worker-b', 120)->>'claimed')::boolean, false, 'duplicate live claim is rejected');
select is((select locked_by from app_private.auth_revocation_outbox where profile_id = '31000000-0000-0000-0000-0000000000c3'), 'worker-a', 'task keeps the claiming worker');

create temp table complete1 as
  select public.svc_complete_auth_revocation((select (r->>'auth_revocation_id')::uuid from deact), 'worker-a', true, true) as r;
select is((select r->>'status' from complete1), 'completed', 'verified completion succeeds');
select is((select r->>'already' from complete1)::boolean, false, 'first completion is not already');
select is((select ban_verified_at is not null and sessions_verified_at is not null from app_private.auth_revocation_outbox where profile_id = '31000000-0000-0000-0000-0000000000c3'), true, 'verification timestamps are durable');
select is((public.svc_complete_auth_revocation((select (r->>'auth_revocation_id')::uuid from deact), 'worker-a', true, true)->>'already')::boolean, true, 'completion is idempotent');

create temp table deact2 as
  select public.svc_deactivate_user('00000000-0000-0000-0000-0000000000c1','31000000-0000-0000-0000-0000000000c4',null) as r;
create temp table claim2 as
  select public.svc_claim_auth_revocation((select (r->>'auth_revocation_id')::uuid from deact2), 'worker-a', 120) as r;
select throws_ok($$ select public.svc_complete_auth_revocation((select (r->>'auth_revocation_id')::uuid from deact2), 'worker-a', false, true) $$, '22023', null, 'unverified completion is rejected');
select throws_ok($$ select public.svc_complete_auth_revocation((select (r->>'auth_revocation_id')::uuid from deact2), 'wrong-worker', true, true) $$, '40001', null, 'stale worker cannot complete');
select is((public.svc_fail_auth_revocation((select (r->>'auth_revocation_id')::uuid from deact2), 'worker-a', 'auth_ban_failed', null, true)->>'status'), 'pending', 'retryable failure returns to pending');
select is((select attempts from app_private.auth_revocation_outbox where profile_id = '31000000-0000-0000-0000-0000000000c4'), 1, 'failure keeps attempt count');
select is((select next_attempt_at > now() from app_private.auth_revocation_outbox where profile_id = '31000000-0000-0000-0000-0000000000c4'), true, 'retry is delayed');
select is((public.svc_claim_auth_revocation((select (r->>'auth_revocation_id')::uuid from deact2), 'worker-a', 120)->>'claimed')::boolean, false, 'task is not claimable before its retry time');
update app_private.auth_revocation_outbox set next_attempt_at = now() - interval '1 second' where profile_id = '31000000-0000-0000-0000-0000000000c4';
select is((public.svc_claim_auth_revocation((select (r->>'auth_revocation_id')::uuid from deact2), 'worker-a', 120)->>'claimed')::boolean, true, 'due task is claimable again');
select is((public.svc_fail_auth_revocation((select (r->>'auth_revocation_id')::uuid from deact2), 'worker-a', 'auth_ban_failed', null, false)->>'status'), 'dead', 'non-retryable failure dead-letters the task');
select is((select dead_at is not null from app_private.auth_revocation_outbox where profile_id = '31000000-0000-0000-0000-0000000000c4'), true, 'dead task has a dead timestamp');
select is((public.svc_claim_auth_revocation((select (r->>'auth_revocation_id')::uuid from deact2), 'worker-a', 120)->>'claimed')::boolean, false, 'dead task cannot be claimed');

create temp table zombie as
  select public.svc_deactivate_user('00000000-0000-0000-0000-0000000000c1','31000000-0000-0000-0000-0000000000c5',null) as r;
select is((select r->>'auth_revocation_status' from zombie), 'pending', 'master can deactivate a role-less active profile');
select is((select count(*)::int from app_private.auth_revocation_outbox where profile_id = '31000000-0000-0000-0000-0000000000c5'), 1, 'zombie deactivation creates an outbox task');

select lives_ok($$ select public.svc_deactivate_user('00000000-0000-0000-0000-0000000000c2','31000000-0000-0000-0000-0000000000c6',null) $$, 'area manager ignores an inactive out-of-area employee row');
select is((select status::text from public.profiles where id = '31000000-0000-0000-0000-0000000000c6'), 'deactivated', 'inactive-scope target is deactivated');

set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select is((select count(*)::int from public.rpc_employee_directory(2,0,null)), 2, 'directory page 1 is bounded');
select is((select count(*)::int from public.rpc_employee_directory(2,2,null)), 2, 'directory page 2 is bounded');
select is((select count(*)::int from public.rpc_employee_directory(50,0,'متجر أ')), 3, 'directory searches Arabic store names server-side');
select is((select store_name_ar from public.rpc_employee_directory(50,0,'Outbox Target') where profile_id = '31000000-0000-0000-0000-0000000000c3'), 'متجر أ', 'directory returns Arabic store names');
select throws_ok($$ select role from public.rpc_employee_directory(1,0,null) $$, '42703', null, 'directory no longer exposes role metadata');
select throws_ok($$ select deactivation_block_code from public.rpc_employee_directory(1,0,null) $$, '42703', null, 'directory no longer exposes internal block codes');
select is((select count(*)::int from public.rpc_employee_directory(50,0,null)), 6, 'master sees every profile');

create temp table zclaim as
  select public.svc_claim_auth_revocation((select (r->>'auth_revocation_id')::uuid from zombie), 'expired-worker', 120) as r;
update app_private.auth_revocation_outbox set lease_expires_at = now() - interval '1 minute' where profile_id = '31000000-0000-0000-0000-0000000000c5';
create temp table rec as
  select public.svc_master_reconcile_auth_revocations('00000000-0000-0000-0000-0000000000c1','reconciler',10) as r;
select is((select r->>'reclaimed' from rec)::int, 1, 'reconciliation reclaims an expired lease');
select is((select r->>'claimed' from rec)::int, 1, 'reconciliation claims a due task');
select is((public.svc_complete_auth_revocation((select (r->>'auth_revocation_id')::uuid from zombie), 'reconciler', true, true)->>'status'), 'completed', 'reconciled task can be completed');
reset role;

select throws_ok($$ select public.svc_master_reconcile_auth_revocations('00000000-0000-0000-0000-0000000000c2','worker',10) $$, '42501', null, 'non-master cannot reconcile');

set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select is((select status from public.rpc_auth_revocation_status() where profile_id = '31000000-0000-0000-0000-0000000000c3'), 'completed', 'master can inspect revocation status');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c2');
select throws_ok($$ select * from public.rpc_auth_revocation_status() $$, '42501', null, 'non-master cannot inspect revocation status');
reset role;

select is(public.svc_revoke_user_sessions_verified('00000000-0000-0000-0000-0000000000c3'), 0, 'session revoke verifier reports zero remaining sessions');

select * from finish();
rollback;
