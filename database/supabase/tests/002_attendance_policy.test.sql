-- pgTAP tests for migration 0014 (rpc_set_attendance_policy). STATUS: NOT EXECUTED (no local Postgres/Supabase stack available; no live SQL authorized).
-- Run only against a LOCAL stack: supabase test db   (never against the production project).
begin;
select plan(9);

insert into auth.users(id, email, email_confirmed_at) values
 ('00000000-0000-0000-0000-0000000000a1','master@test.local',now()),
 ('00000000-0000-0000-0000-0000000000a5','emp-a@test.local',now()),
 ('00000000-0000-0000-0000-0000000000a3','sm-a@test.local',now());
select app_private.bootstrap_master('00000000-0000-0000-0000-0000000000a1','Test Master');
insert into public.profiles(id, auth_user_id, full_name, email, status) values
 ('30000000-0000-0000-0000-0000000000a5','00000000-0000-0000-0000-0000000000a5','Emp A','emp-a@test.local','active'),
 ('30000000-0000-0000-0000-0000000000a3','00000000-0000-0000-0000-0000000000a3','SM A','sm-a@test.local','active');
insert into public.role_assignments(profile_id, role) values ('30000000-0000-0000-0000-0000000000a5','employee');

create or replace function pg_temp.as_user(uid uuid) returns void language plpgsql as $f$
begin perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true); end $f$;

-- The singleton exists exactly once.
select is((select count(*)::int from public.attendance_policy), 1, 'singleton policy row exists');

set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a5');
select throws_ok($$ select public.rpc_set_attendance_policy(15, 50, 60, 240) $$, '42501', null, 'employee cannot update policy');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select throws_ok($$ select public.rpc_set_attendance_policy(15, 50, 60, 240) $$, '42501', null, 'non-master (no role) cannot update policy');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
-- NOTE: when run through a plain psql session the safeupdate guard is not loaded; load it to reproduce the original defect: load 'safeupdate';
select lives_ok($$ select public.rpc_set_attendance_policy(20, 80, 45, 180) $$, 'master can update policy (also under safeupdate)');
select is((select late_justification_after_min from public.attendance_policy), 20, 'policy value persisted');
select throws_ok($$ select public.rpc_set_attendance_policy(-1, 80, 45, 180) $$, '23514', null, 'CHECK constraint still rejects invalid values');
select is((select count(*)::int from public.audit_logs where action = 'attendance_policy.update'), 1, 'audit event written once (failed call wrote none)');

reset role;
delete from public.attendance_policy;
set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$ select public.rpc_set_attendance_policy(20, 80, 45, 180) $$, 'P0002', null, 'missing singleton fails loudly');
select is((select count(*)::int from public.audit_logs where action = 'attendance_policy.update'), 1, 'no audit event for the failed call');

select * from finish();
rollback;
