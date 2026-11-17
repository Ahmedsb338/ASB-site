-- POST-DEPLOY VERIFICATION (read-only). Every row must show status OK. Fingerprints are md5(pg_proc.prosrc) of the final migration files.
-- 1) deployed function bodies must be byte-identical to the migration files
with expected(fn, md5) as (values
  ('app.can_view_employee_schedule','1b334c6a7aad507e8d5859f7968a859a'),
  ('app.can_view_store_schedule','d477c5ef794a6387a35131b5fb874d73'),
  ('app.manages_store_schedule','bc9d1eb19387d65421faac7e10b77721'),
  ('app_private.caller_can_view_employee_schedule','04b6818e2aa7712a0b93cc9451675ba2'),
  ('app_private.caller_can_view_store_schedule','a552aa93023b5c70761849b14e947036'),
  ('app_private.caller_is_master','b7f9d5058a846d8a6223c07cdea4b286'),
  ('app_private.caller_manages_store_schedule','98504c1c2b8a41689cbeefb8543b156b'),
  ('app_private.normalize_schedule_code','f3d814042f55e569d106eaa43daa02c9'),
  ('app_private.schedule_history_immutable','7cc1fa11bfe0af71c177bf5b4033683b'),
  ('public.rpc_attendance_report','f829b30ad7cadd98d1e33097fb320aac'),
  ('public.rpc_dashboard_summary','a015eae9a7be5999ac82eb048df24ce6'),
  ('public.rpc_list_schedule_uploads','0c5d52a66827107353d585dc450fd6f1'),
  ('public.rpc_schedule_month','32d6bcf3c06b59a3a47c90c5ff4e0066'),
  ('public.rpc_set_attendance_policy','488e50bc90d494318a65f6734ed101f0'),
  ('public.rpc_set_schedule_cell','9888157047875c7e16e59a81878c8e88'),
  ('public.rpc_update_my_profile','e53ef6ce4fe176dc867f3a642eb78b83'),
  ('public.svc_cancel_schedule_upload','74baf694be5520e1304db7a5d4e46245'),
  ('public.svc_confirm_schedule_upload','c2e4470c76b6f495dd27d69b374a7410'),
  ('public.svc_create_schedule_upload','9b5cd79e388eed0a827e32686fb9af02'),
  ('public.svc_store_roster','97278f8e27c14a80e350ce25f87836a9'))
select e.fn, case when p.oid is null then 'MISSING' when md5(p.prosrc)=e.md5 then 'OK' else 'DIFFERENT' end as status
from expected e left join pg_namespace n on n.nspname=split_part(e.fn,'.',1)
left join pg_proc p on p.pronamespace=n.oid and p.proname=split_part(e.fn,'.',2) order by 1;

-- 2) schedule RLS policies must use the schedule helpers (not can_access_employee / can_access_store)
select policyname, tablename, case when qual like '%can_view_%schedule%' then 'OK' else 'UNEXPECTED: '||qual end as status
from pg_policies where schemaname='public' and policyname in ('schedule_select','uploads_select','history_select');

-- 3) history trigger and columns
select 'trigger' as item, case when exists (select 1 from pg_trigger where tgname='trg_sched_history_append_only') then 'OK' else 'MISSING' end as status
union all select 'history columns', case when (select count(*) from information_schema.columns where table_schema='public' and table_name='schedule_entry_history' and column_name in ('change_kind','new_shift_id','new_leave_status'))=3 then 'OK' else 'MISSING' end;

-- 4) ACL: rpc_* executable by authenticated and not anon; svc_* only service_role
select p.proname, has_function_privilege('authenticated', p.oid, 'execute') as authenticated, has_function_privilege('anon', p.oid, 'execute') as anon, has_function_privilege('service_role', p.oid, 'execute') as service_role
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.proname in ('rpc_set_schedule_cell','rpc_schedule_month','rpc_dashboard_summary','rpc_attendance_report','rpc_update_my_profile','rpc_set_attendance_policy','svc_store_roster','svc_create_schedule_upload','svc_confirm_schedule_upload','svc_cancel_schedule_upload','rpc_list_schedule_uploads') order by 1;
