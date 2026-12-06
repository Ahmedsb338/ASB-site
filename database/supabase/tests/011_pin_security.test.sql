-- pgTAP: secure PIN (migration 0029): hashing, lockout, change/reset, cross-user isolation, client-role denial, audit.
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

select is(public.svc_pin_set('30000000-0000-0000-0000-0000000000a5', '111111')->>'code', 'PIN_WEAK', 'repeated-digit PIN rejected');
select is(public.svc_pin_set('30000000-0000-0000-0000-0000000000a5', '123456')->>'code', 'PIN_WEAK', 'straight-run PIN rejected');
select is(public.svc_pin_set('30000000-0000-0000-0000-0000000000a5', '12ab56')->>'code', 'PIN_WEAK', 'non-numeric PIN rejected');
select is(public.svc_pin_set('30000000-0000-0000-0000-0000000000a5', '135790')->>'ok', 'true', 'PIN setup');
select is(public.svc_pin_set('30000000-0000-0000-0000-0000000000a5', '480261')->>'code', 'PIN_EXISTS', 'setup cannot overwrite an existing PIN (reset/change paths only)');
select ok((select pin_hash like '$2%' and pin_hash not like '%135790%' from app_private.user_pins where profile_id = '30000000-0000-0000-0000-0000000000a5'), 'only a bcrypt hash is stored, never the PIN');
select is(public.svc_pin_verify('30000000-0000-0000-0000-0000000000a5', '000000')->>'code', 'INVALID', 'wrong PIN is rejected');
select is((select failed_attempts from app_private.user_pins where profile_id = '30000000-0000-0000-0000-0000000000a5'), 1, 'failed attempt counted');
select is(public.svc_pin_verify('30000000-0000-0000-0000-0000000000a5', '135790')->>'ok', 'true', 'correct PIN verifies');
select is((select failed_attempts from app_private.user_pins where profile_id = '30000000-0000-0000-0000-0000000000a5'), 0, 'counter reset after success');
select public.svc_pin_verify('30000000-0000-0000-0000-0000000000a5', '000001'); select public.svc_pin_verify('30000000-0000-0000-0000-0000000000a5', '000002'); select public.svc_pin_verify('30000000-0000-0000-0000-0000000000a5', '000003'); select public.svc_pin_verify('30000000-0000-0000-0000-0000000000a5', '000004');
select is(public.svc_pin_verify('30000000-0000-0000-0000-0000000000a5', '000005')->>'code', 'LOCKED', 'fifth consecutive failure locks the PIN');
select is(public.svc_pin_verify('30000000-0000-0000-0000-0000000000a5', '135790')->>'code', 'LOCKED', 'correct PIN is refused while locked');
update app_private.user_pins set locked_until = now() - interval '1 second' where profile_id = '30000000-0000-0000-0000-0000000000a5';
select is(public.svc_pin_verify('30000000-0000-0000-0000-0000000000a5', '135790')->>'ok', 'true', 'verification works again after the lock expires');
select is(public.svc_pin_change('30000000-0000-0000-0000-0000000000a5', '999999', '480261')->>'code', 'INVALID', 'change with a wrong current PIN is refused');
select is(public.svc_pin_change('30000000-0000-0000-0000-0000000000a5', '135790', '135790')->>'code', 'PIN_SAME', 'new PIN must differ');
select is(public.svc_pin_change('30000000-0000-0000-0000-0000000000a5', '135790', '111111')->>'code', 'PIN_WEAK', 'weak new PIN refused');
select is(public.svc_pin_change('30000000-0000-0000-0000-0000000000a5', '135790', '480261')->>'ok', 'true', 'PIN change');
select is(public.svc_pin_verify('30000000-0000-0000-0000-0000000000a5', '135790')->>'code', 'INVALID', 'old PIN no longer works');
select is(public.svc_pin_verify('30000000-0000-0000-0000-0000000000a5', '480261')->>'ok', 'true', 'new PIN works');
-- cross-user isolation: another profile has no PIN and cannot use or affect A5's
select is(public.svc_pin_verify('30000000-0000-0000-0000-0000000000a6', '480261')->>'code', 'NO_PIN', 'another user cannot verify with someone else''s PIN');
select is(public.svc_pin_change('30000000-0000-0000-0000-0000000000a6', '480261', '908172')->>'code', 'NO_PIN', 'another user cannot change someone else''s PIN');
select is(public.svc_pin_set('30000000-0000-0000-0000-0000000000a6', '480261')->>'ok', 'true', 'two users may use the same PIN value independently');
select isnt((select pin_hash from app_private.user_pins where profile_id = '30000000-0000-0000-0000-0000000000a5'), (select pin_hash from app_private.user_pins where profile_id = '30000000-0000-0000-0000-0000000000a6'), 'hashes are salted (same PIN, different hash)');
-- recovery
update app_private.user_pins set locked_until = now() + interval '10 minutes', failed_attempts = 3 where profile_id = '30000000-0000-0000-0000-0000000000a5';
select is(public.svc_pin_reset('30000000-0000-0000-0000-0000000000a5', '908172')->>'ok', 'true', 'authorized reset replaces the PIN');
select is((select locked_until is null and failed_attempts = 0 from app_private.user_pins where profile_id = '30000000-0000-0000-0000-0000000000a5'), true, 'reset clears the lock');
select is(public.svc_pin_verify('30000000-0000-0000-0000-0000000000a5', '908172')->>'ok', 'true', 'reset PIN works');
select is(public.svc_pin_reset('30000000-0000-0000-0000-0000000000a5', '111111')->>'code', 'PIN_WEAK', 'reset enforces the PIN policy');
-- audit (no PIN material)
select is((select count(*)::int from public.audit_logs where action in ('pin.set','pin.changed','pin.reset','pin.locked')), 5, 'set (x2), changed, reset and locked are audited');
select is((select count(*)::int from public.audit_logs where details::text ~ '(135790|480261|908172)'), 0, 'audit details never contain a PIN');
-- client roles
set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a5');
select throws_ok($$ select * from app_private.user_pins $$, '42501', null, 'authenticated cannot read PIN records');
select throws_ok($$ select public.svc_pin_verify('30000000-0000-0000-0000-0000000000a5','908172') $$, '42501', null, 'authenticated cannot call PIN functions directly (only the Edge Function via service_role)');
select throws_ok($$ select public.svc_pin_reset('30000000-0000-0000-0000-0000000000a5','246801') $$, '42501', null, 'authenticated cannot reset a PIN directly');
select * from finish();
rollback;
