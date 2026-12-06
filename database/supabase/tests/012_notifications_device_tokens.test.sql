-- pgTAP: notification preferences and device tokens (migration 0030).
-- STATUS: NOT EXECUTED (no local Postgres/Supabase stack in the authoring sandbox; remote SQL is not authorized). Run only against a LOCAL stack: supabase test db
begin;
select plan(32);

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
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a5');
select is((public.rpc_get_notification_preferences()->'optional'->>'attendance_reminders'), 'true', 'default: optional reminders enabled when no row exists');
select is((public.rpc_get_notification_preferences()->'mandatory')::text, '["security_alerts", "account_notices"]', 'mandatory categories are reported and not toggleable');
select lives_ok($$ select public.rpc_set_notification_preference('attendance_reminders', false) $$, 'user disables optional reminders');
select is((public.rpc_get_notification_preferences()->'optional'->>'attendance_reminders'), 'false', 'preference persisted on the backend (same answer for any device / session)');
select throws_ok($$ select public.rpc_set_notification_preference('security_alerts', false) $$, '22023', null, 'mandatory security alerts cannot be disabled');
select throws_ok($$ select public.rpc_set_notification_preference('account_notices', false) $$, '22023', null, 'mandatory account notices cannot be disabled');
select throws_ok($$ select public.rpc_set_notification_preference('made_up', true) $$, '22023', null, 'unknown category refused');
select is((select count(*)::int from public.notification_preferences), 1, 'a user sees only their own preference row');
select throws_ok($$ insert into public.notification_preferences(profile_id, attendance_reminders) values ('30000000-0000-0000-0000-0000000000a6', false) $$, '42501', null, 'direct client writes are refused');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a6');
select is((public.rpc_get_notification_preferences()->'optional'->>'attendance_reminders'), 'true', 'another user is unaffected (cross-user isolation)');
select is((select count(*)::int from public.notification_preferences), 0, 'another user cannot read A5''s preference row');
-- device tokens
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a5');
select lives_ok($$ select public.rpc_register_device_token('aaaaaaaaaaaaaaaaaaaaaaaa', 'android') $$, 'register a device token');
select lives_ok($$ select public.rpc_register_device_token('aaaaaaaaaaaaaaaaaaaaaaaa', 'android') $$, 'refresh (re-register) is idempotent');
select throws_ok($$ select public.rpc_register_device_token('short', 'android') $$, '22023', null, 'malformed token refused');
select throws_ok($$ select public.rpc_register_device_token('bbbbbbbbbbbbbbbbbbbbbbbb', 'windows') $$, '22023', null, 'unknown platform refused');
select throws_ok($$ select * from app_private.device_tokens $$, '42501', null, 'clients cannot read tokens');
select throws_ok($$ select * from public.svc_notification_targets('30000000-0000-0000-0000-0000000000a5','security_alerts') $$, '42501', null, 'clients cannot read delivery targets');
reset role;
select is((select count(*)::int from public.svc_notification_targets('30000000-0000-0000-0000-0000000000a5', 'security_alerts')), 1, 'mandatory category: token returned');
select is((select count(*)::int from public.svc_notification_targets('30000000-0000-0000-0000-0000000000a5', 'attendance_reminders')), 0, 'optional category: no targets once the user disabled it (delivery respects preferences)');
select is(public.svc_notification_allowed('30000000-0000-0000-0000-0000000000a5', 'security_alerts'), true, 'mandatory category is always allowed');
select is(public.svc_notification_allowed('30000000-0000-0000-0000-0000000000a5', 'unknown'), false, 'unknown category is not allowed');
-- account switching on the same device: the token moves to the new user
set local role authenticated; select pg_temp.as_user('00000000-0000-0000-0000-0000000000a6');
select lives_ok($$ select public.rpc_register_device_token('aaaaaaaaaaaaaaaaaaaaaaaa', 'android') $$, 'new account on the same device takes over the token');
reset role;
select is((select count(*)::int from public.svc_notification_targets('30000000-0000-0000-0000-0000000000a5', 'security_alerts')), 0, 'previous user no longer receives pushes on that device');
select is((select count(*)::int from public.svc_notification_targets('30000000-0000-0000-0000-0000000000a6', 'security_alerts')), 1, 'new user receives them');
select is((select count(*)::int from public.audit_logs where action = 'device_token.reassigned'), 1, 'reassignment is audited');
-- logout: only the owner can unregister
set local role authenticated; select pg_temp.as_user('00000000-0000-0000-0000-0000000000a5');
select lives_ok($$ select public.rpc_unregister_device_token('aaaaaaaaaaaaaaaaaaaaaaaa') $$, 'another user''s unregister is a silent no-op');
reset role;
select is((select count(*)::int from public.svc_notification_targets('30000000-0000-0000-0000-0000000000a6', 'security_alerts')), 1, 'token still active (not removed by a non-owner)');
set local role authenticated; select pg_temp.as_user('00000000-0000-0000-0000-0000000000a6');
select lives_ok($$ select public.rpc_unregister_device_token('aaaaaaaaaaaaaaaaaaaaaaaa') $$, 'owner unregisters on logout');
reset role;
select is((select count(*)::int from public.svc_notification_targets('30000000-0000-0000-0000-0000000000a6', 'security_alerts')), 0, 'unregistered token is no longer a target');
-- rejected token
select public.svc_invalidate_device_token('aaaaaaaaaaaaaaaaaaaaaaaa', 'NotRegistered');
select is((select invalid_reason from app_private.device_tokens where token = 'aaaaaaaaaaaaaaaaaaaaaaaa'), 'NotRegistered', 'provider-rejected token is invalidated');
-- limit
do $$ begin for i in 1..12 loop insert into app_private.device_tokens(profile_id, token, platform) values ('30000000-0000-0000-0000-0000000000a5', 'limit-token-' || lpad(i::text, 12, '0') || '-xxxxxxxx', 'android'); end loop; end $$;
set local role authenticated; select pg_temp.as_user('00000000-0000-0000-0000-0000000000a5');
select lives_ok($$ select public.rpc_register_device_token('final-token-000000000000-xxxxxxxx', 'ios') $$, 'registering beyond the limit succeeds');
reset role;
select is((select count(*)::int from app_private.device_tokens where profile_id = '30000000-0000-0000-0000-0000000000a5' and invalidated_at is null), 10, 'at most 10 active tokens per user');

select * from finish();
rollback;
