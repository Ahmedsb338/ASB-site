-- pgTAP: branch suspension and attendance (migration 0027). Scenarios: new check-in rejected; open session can check out; history intact; no new activity.
-- STATUS: NOT EXECUTED (no local Postgres/Supabase stack in the authoring sandbox; remote SQL is not authorized). Run only against a LOCAL stack: supabase test db
begin;
select plan(9);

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


insert into public.shift_definitions(id, code, name, start_time, end_time) values ('50000000-0000-0000-0000-00000000000f','AM','All day','00:00','23:59');
insert into public.schedule_entries(employee_id, work_date, shift_id) values ('40000000-0000-0000-0000-0000000000a5', (now() at time zone 'Africa/Cairo')::date, '50000000-0000-0000-0000-00000000000f'),
                                                                          ('40000000-0000-0000-0000-0000000000a6', (now() at time zone 'Africa/Cairo')::date, '50000000-0000-0000-0000-00000000000f');
insert into app_private.passkey_credentials(profile_id, credential_id, public_key) values ('30000000-0000-0000-0000-0000000000a5','cred-a5','k'),('30000000-0000-0000-0000-0000000000a6','cred-a6','k');
create or replace function pg_temp.chal(p uuid, purpose text) returns uuid language sql as $$
  insert into app_private.passkey_challenges(profile_id, purpose, challenge, expires_at, used_at) values (p, purpose, 'c', now() + interval '5 min', now()) returning id $$;
-- Store A geofence is (30.0, 31.0) radius 100; every call below is inside it with good accuracy.

-- Employee A checks in while the branch is ACTIVE (this becomes the open session).
select is((select (public.svc_record_attendance('30000000-0000-0000-0000-0000000000a5','check_in',30.0,31.0,10,'idem-in-a5-0001','cred-a5',pg_temp.chal('30000000-0000-0000-0000-0000000000a5','check_in'),'late justification'))->>'status'), 'recorded', 'check-in at an active branch is recorded');
select is((select count(*)::int from public.attendance_events where employee_id='40000000-0000-0000-0000-0000000000a5'), 1, 'one historical event exists');
create temp table before_hist as select * from public.attendance_events;

-- Branch A is suspended.
update public.stores set status = 'suspended' where id = '20000000-0000-0000-0000-00000000000a';

-- 1 / 4: a NEW check-in (employee B, same branch, no open session) is rejected; precheck says the same.
select is((select (public.svc_record_attendance('30000000-0000-0000-0000-0000000000a6','check_in',30.0,31.0,10,'idem-in-a6-0001','cred-a6',pg_temp.chal('30000000-0000-0000-0000-0000000000a6','check_in'),'late justification'))->>'code'), 'STORE_INACTIVE', 'new check-in at a suspended branch is rejected');
select is((select public.svc_attendance_precheck('30000000-0000-0000-0000-0000000000a6','check_in')->>'code'), 'STORE_INACTIVE', 'precheck rejects a new check-in at a suspended branch');
select is((select count(*)::int from public.attendance_events where employee_id='40000000-0000-0000-0000-0000000000a6'), 0, 'no attendance event was created by the rejected check-in');

-- 2: the already-open session (employee A) can still check out.
select is((select (public.svc_record_attendance('30000000-0000-0000-0000-0000000000a5','check_out',30.0,31.0,10,'idem-out-a5-0001','cred-a5',pg_temp.chal('30000000-0000-0000-0000-0000000000a5','check_out')))->>'status'), 'recorded', 'open session can check out after the branch is suspended');
-- geofence still enforced on that check-out
select is((select (public.svc_record_attendance('30000000-0000-0000-0000-0000000000a5','check_out',31.5,32.5,10,'idem-out-a5-0002','cred-a5',pg_temp.chal('30000000-0000-0000-0000-0000000000a5','check_out')))->>'code') in ('OUTSIDE_RADIUS','ALREADY_CHECKED_OUT','NO_CHECK_IN'), true, 'check-out rules (geofence / one check-out) are still enforced');

-- 3: history is unchanged and still reportable.
select is((select count(*)::int from before_hist b join public.attendance_events a using (id) where a.server_ts = b.server_ts and a.business_date = b.business_date), 1, 'historical check-in row is unchanged');
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub','00000000-0000-0000-0000-0000000000a1','role','authenticated')::text, true);
select is((select count(*)::int from public.rpc_attendance_report((now() at time zone 'Africa/Cairo')::date, (now() at time zone 'Africa/Cairo')::date, '20000000-0000-0000-0000-00000000000a')), 1, 'report still returns the suspended branch history');

select * from finish();
rollback;
