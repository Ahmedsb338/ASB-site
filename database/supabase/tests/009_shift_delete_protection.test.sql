-- pgTAP: shift create / delete protection (migration 0026).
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


insert into public.shift_definitions(id, code, name, start_time, end_time) values
 ('50000000-0000-0000-0000-0000000000a1','AM','AM','08:00','16:00'),   -- referenced by a schedule entry
 ('50000000-0000-0000-0000-0000000000a2','PM','PM','14:00','22:00'),   -- referenced only by an upload row
 ('50000000-0000-0000-0000-0000000000a3','NIGHT','Night','22:00','06:00'), -- referenced only by history (shift_id)
 ('50000000-0000-0000-0000-0000000000a4','SUPPORT_AM','S AM','09:00','17:00'), -- referenced only by history (new_shift_id)
 ('50000000-0000-0000-0000-0000000000a5','SUPPORT_PM','S PM','13:00','21:00'); -- unused
insert into public.schedule_entries(employee_id, work_date, shift_id) values ('40000000-0000-0000-0000-0000000000a5', current_date + 3, '50000000-0000-0000-0000-0000000000a1');
insert into public.schedule_uploads(id, store_id, uploaded_by, file_name, file_sha256, month, row_count) values ('60000000-0000-0000-0000-0000000000a1','20000000-0000-0000-0000-00000000000a','30000000-0000-0000-0000-0000000000a2','f.xlsx',repeat('a',64),date_trunc('month',current_date)::date,1);
insert into public.schedule_upload_rows(upload_id, employee_id, work_date, shift_id) values ('60000000-0000-0000-0000-0000000000a1','40000000-0000-0000-0000-0000000000a5', current_date + 4, '50000000-0000-0000-0000-0000000000a2');
insert into public.schedule_entry_history(entry_id, employee_id, work_date, shift_id) values (gen_random_uuid(),'40000000-0000-0000-0000-0000000000a5', current_date + 5, '50000000-0000-0000-0000-0000000000a3');
insert into public.schedule_entry_history(entry_id, employee_id, work_date, new_shift_id) values (gen_random_uuid(),'40000000-0000-0000-0000-0000000000a5', current_date + 6, '50000000-0000-0000-0000-0000000000a4');
create or replace function pg_temp.as_user(uid uuid) returns void language plpgsql as $f$
begin perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true); end $f$;
set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select is((select (public.rpc_delete_shift('AM'))->>'code'), 'SHIFT_IN_USE', 'shift with a scheduled entry cannot be deleted');
select is((select (public.rpc_delete_shift('PM'))->>'code'), 'SHIFT_IN_USE', 'shift referenced by an uploaded schedule row cannot be deleted');
select is((select (public.rpc_delete_shift('NIGHT'))->>'code'), 'SHIFT_IN_USE', 'shift referenced by schedule history (shift_id) cannot be deleted');
select is((select (public.rpc_delete_shift('SUPPORT_AM'))->>'code'), 'SHIFT_IN_USE', 'shift referenced by schedule history (new_shift_id) cannot be deleted');
select is((select count(*)::int from public.shift_definitions where code in ('AM','PM','NIGHT','SUPPORT_AM')), 4, 'protected shifts still exist');
select is((select (public.rpc_delete_shift('SUPPORT_PM'))->>'ok'), 'true', 'an unused shift can be deleted');
select is((select (public.rpc_delete_shift('SUPPORT_PM'))->>'code'), 'NOT_FOUND', 'deleting a missing shift reports NOT_FOUND');
select throws_ok($$ select public.rpc_upsert_shift('AM','Dup','09:00','17:00',0,true,true) $$, '23505', null, 'create refuses an existing code');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select throws_ok($$ select public.rpc_delete_shift('SUPPORT_AM') $$, '42501', null, 'area manager cannot delete a shift');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a5');
select throws_ok($$ select public.rpc_upsert_shift('FULL','F','09:00','17:00',0,true,true) $$, '42501', null, 'employee cannot create a shift');

select * from finish();
rollback;
