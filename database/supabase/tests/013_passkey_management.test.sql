-- pgTAP: passkey management and preserved challenge protections (migrations 0012 + 0031). WebAuthn signature / origin / RP ID verification is done in the Edge Function by SimpleWebAuthn and is NOT testable here.
-- STATUS: NOT EXECUTED (no local Postgres/Supabase stack in the authoring sandbox; remote SQL is not authorized). Run only against a LOCAL stack: supabase test db
begin;
select plan(21);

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

insert into app_private.passkey_credentials(id, profile_id, credential_id, public_key, device_label) values
 ('70000000-0000-0000-0000-0000000000a5', '30000000-0000-0000-0000-0000000000a5', 'cred-own-a5', 'k', 'Phone A5'), ('70000000-0000-0000-0000-0000000000a6', '30000000-0000-0000-0000-0000000000a6', 'cred-own-a6', 'k', 'Phone A6');
set local role authenticated; select pg_temp.as_user('00000000-0000-0000-0000-0000000000a5');
select is((select count(*)::int from public.rpc_my_passkeys()), 1, 'list shows only the caller''s own passkeys');
select ok(not exists (select 1 from public.rpc_my_passkeys() r where to_jsonb(r)::text ~ '(public_key|credential_id|counter)'), 'list exposes metadata only (no key material)');
select throws_ok($$ select public.rpc_revoke_my_passkey('70000000-0000-0000-0000-0000000000a6') $$, '22023', null, 'cannot revoke another user''s passkey');
select lives_ok($$ select public.rpc_revoke_my_passkey('70000000-0000-0000-0000-0000000000a5') $$, 'owner revokes own passkey');
select is((select count(*)::int from public.rpc_my_passkeys()), 0, 'revoked passkey disappears from the list');
select throws_ok($$ select public.rpc_revoke_my_passkey('70000000-0000-0000-0000-0000000000a5') $$, '22023', null, 'revoking an already revoked passkey is reported, not silently accepted');
select throws_ok($$ select * from app_private.passkey_credentials $$, '42501', null, 'clients cannot read credential material');
reset role;
select is((select revoked_at is not null from app_private.passkey_credentials where id = '70000000-0000-0000-0000-0000000000a5'), true, 'credential row is kept (revoked, not deleted)');
select is((select count(*)::int from public.audit_logs where action = 'passkey.revoked'), 1, 'only the real revocation is audited');
select is(public.svc_get_passkey('30000000-0000-0000-0000-0000000000a5', 'cred-own-a5'), null, 'revoked credential can no longer be used for assertion');
select is(public.svc_list_passkeys('30000000-0000-0000-0000-0000000000a5'), '[]'::jsonb, 'revoked credential is not offered to the authenticator');
select is(public.svc_get_passkey('30000000-0000-0000-0000-0000000000a5', 'cred-own-a6'), null, 'credential ownership: A5 cannot use A6''s credential');
-- challenge binding / expiry / replay (existing protections preserved)
create temp table ch as select public.svc_create_passkey_challenge('30000000-0000-0000-0000-0000000000a5', 'check_in', 'chal-1') as id;
select is(public.svc_get_passkey_challenge((select id from ch), '30000000-0000-0000-0000-0000000000a6', 'check_in'), null, 'challenge is bound to its user');
select is(public.svc_get_passkey_challenge((select id from ch), '30000000-0000-0000-0000-0000000000a5', 'check_out'), null, 'challenge is bound to its purpose');
select is(public.svc_get_passkey_challenge((select id from ch), '30000000-0000-0000-0000-0000000000a5', 'check_in'), 'chal-1', 'owner and purpose match');
select is(public.svc_consume_passkey_challenge((select id from ch), '30000000-0000-0000-0000-0000000000a5', 'check_in'), true, 'challenge consumed once');
select is(public.svc_consume_passkey_challenge((select id from ch), '30000000-0000-0000-0000-0000000000a5', 'check_in'), false, 'replay of a consumed challenge is rejected');
select is(public.svc_get_passkey_challenge((select id from ch), '30000000-0000-0000-0000-0000000000a5', 'check_in'), null, 'consumed challenge cannot be read again');
insert into app_private.passkey_challenges(id, profile_id, purpose, challenge, expires_at) values ('80000000-0000-0000-0000-0000000000a1', '30000000-0000-0000-0000-0000000000a5', 'check_in', 'old', now() - interval '1 second');
select is(public.svc_get_passkey_challenge('80000000-0000-0000-0000-0000000000a1', '30000000-0000-0000-0000-0000000000a5', 'check_in'), null, 'expired challenge is rejected');
select is(public.svc_consume_passkey_challenge('80000000-0000-0000-0000-0000000000a1', '30000000-0000-0000-0000-0000000000a5', 'check_in'), false, 'expired challenge cannot be consumed');
select is((select expires_at - created_at from app_private.passkey_challenges where id = (select id from ch)), interval '2 minutes', 'challenge lifetime is still 2 minutes');

select * from finish();
rollback;
