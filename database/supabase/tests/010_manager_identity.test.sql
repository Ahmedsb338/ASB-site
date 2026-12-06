-- pgTAP: Store ID is the manager's login identity; Staff ID is attendance/reporting only (migrations 0025 + 0028).
-- STATUS: NOT EXECUTED (no local Postgres/Supabase stack in the authoring sandbox; remote SQL is not authorized). Run only against a LOCAL stack: supabase test db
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

insert into public.store_manager_assignments(store_id, profile_id, employee_id) values ('20000000-0000-0000-0000-00000000000a','30000000-0000-0000-0000-0000000000a3','40000000-0000-0000-0000-0000000000a3');
insert into public.shift_definitions(id, code, name, start_time, end_time) values ('50000000-0000-0000-0000-00000000000f','AM','All day','00:00','23:59');
insert into public.schedule_entries(employee_id, work_date, shift_id) values ('40000000-0000-0000-0000-0000000000a3', (now() at time zone 'Africa/Cairo')::date, '50000000-0000-0000-0000-00000000000f');
insert into app_private.passkey_credentials(profile_id, credential_id, public_key) values ('30000000-0000-0000-0000-0000000000a3','cred-a3','k');
-- login identities as created by svc_complete_invitation (0010): a manager has BOTH a store login identity and a profile login identity; an employee only the profile one
insert into app_private.store_login_identities(store_id, profile_id, auth_user_id, synthetic_email) values ('20000000-0000-0000-0000-00000000000a','30000000-0000-0000-0000-0000000000a3','00000000-0000-0000-0000-0000000000a3','sm-a-int@internal.test');
insert into app_private.profile_login_identities(profile_id, auth_user_id, synthetic_email) values ('30000000-0000-0000-0000-0000000000a3','00000000-0000-0000-0000-0000000000a3','sm-a-int@internal.test'),
                                                                                                  ('30000000-0000-0000-0000-0000000000a5','00000000-0000-0000-0000-0000000000a5','emp-a-int@internal.test');
insert into app_private.invitations(kind, profile_id, store_id, token_hash, expires_at, accepted_at) values ('store_manager','30000000-0000-0000-0000-0000000000a3','20000000-0000-0000-0000-00000000000a',repeat('b',64), now() + interval '1 day', now());
create or replace function pg_temp.chal(p uuid, purpose text) returns uuid language sql as $$
  insert into app_private.passkey_challenges(profile_id, purpose, challenge, expires_at, used_at) values (p, purpose, 'c', now() + interval '5 min', now()) returning id $$;
-- fingerprint of everything that must NOT change when a manager's name / Staff ID is edited (identity, credentials, invitation, auth link, Store ID)
create or replace function pg_temp.fp() returns text language sql as $$
  select md5(coalesce((select string_agg(t::text, '|' order by t::text) from app_private.store_login_identities t),'') || '#' ||
             coalesce((select string_agg(t::text, '|' order by t::text) from app_private.profile_login_identities t),'') || '#' ||
             coalesce((select string_agg(t::text, '|' order by t::text) from app_private.invitations t),'') || '#' ||
             coalesce((select string_agg(t::text, '|' order by t::text) from app_private.passkey_credentials t),'') || '#' ||
             (select auth_user_id::text || email::text from public.profiles where id = '30000000-0000-0000-0000-0000000000a3') || '#' ||
             (select store_code::text from public.stores where id = '20000000-0000-0000-0000-00000000000a')) $$;
create or replace function pg_temp.as_user(uid uuid) returns void language plpgsql as $f$
begin perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true); end $f$;
create temp table fp0 as select pg_temp.fp() as v;

-- 1/2: login resolution (svc_resolve_login is service_role only, so these run as the table owner)
select is(public.svc_resolve_login('STORE-A'), 'sm-a-int@internal.test', 'manager logs in with the Store ID');
select is(public.svc_resolve_login('S-SMA'), null, 'manager Staff ID is NOT accepted as a login identifier');
select is(public.svc_resolve_login('S-EA'), 'emp-a-int@internal.test', 'regular employee Staff ID login (existing approved path) is unchanged');
-- the manager checks in (becomes attendance/report data keyed by Staff ID)
select is((select (public.svc_record_attendance('30000000-0000-0000-0000-0000000000a3','check_in',30.0,31.0,10,'idem-in-a3-0001','cred-a3',pg_temp.chal('30000000-0000-0000-0000-0000000000a3','check_in'),'late justification'))->>'status'), 'recorded', 'manager attendance is recorded');

-- 3: HR edits manager name + Staff ID
set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select lives_ok($$ select public.rpc_update_store_manager('20000000-0000-0000-0000-00000000000a','SM A Renamed','S-SMA9') $$, 'HR edits the manager name and Staff ID');
select is((select count(*)::int from public.rpc_attendance_report((now() at time zone 'Africa/Cairo')::date,(now() at time zone 'Africa/Cairo')::date,'20000000-0000-0000-0000-00000000000a') r where r.staff_id = 'S-SMA9'), 1, 'attendance/punctuality report shows the UPDATED Staff ID');
select is((select count(*)::int from public.rpc_attendance_report((now() at time zone 'Africa/Cairo')::date,(now() at time zone 'Africa/Cairo')::date,'20000000-0000-0000-0000-00000000000a') r where r.staff_id = 'S-SMA'), 0, 'old Staff ID no longer appears in the report');
reset role;
select is(public.svc_resolve_login('S-SMA9'), null, 'the new Staff ID is not a login identifier either');
select is(public.svc_resolve_login('STORE-A'), 'sm-a-int@internal.test', 'Store ID still resolves to the same login identity');
select is(pg_temp.fp(), (select v from fp0), 'Store ID, login identities, passkey credential, invitation and auth link are unchanged');

select * from finish();
rollback;
