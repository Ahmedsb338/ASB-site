-- POST-DEPLOY VERIFICATION, BATCH 2 (read-only). Every row must show OK. md5 of pg_proc.prosrc must equal the migration files.
with expected(fn, md5) as (values
  ('app_private.att_evaluate','fa787f0d3ce07de8f11840eb1319a388'),
  ('app_private.excuse_can_decide','b274cac6ea91bf2cc9f6d7289edbf4d3'),
  ('app_private.excuse_can_escalate','2189402f2f3502b1bda0b027ccd886d0'),
  ('app_private.excuse_can_view','f533df5db30f20984a2df1f02218827b'),
  ('app_private.excuse_employee_is_manager','780f5a8147c36f5827bfa4187931489c'),
  ('app_private.justification_events_immutable','307eb59746b5f6069775eb1ac0d2ba01'),
  ('public.rpc_dashboard_segments','6a820b6380ba7d16c15ee84eda509f38'),
  ('public.rpc_dashboard_summary','fb38096e271bdb26b93d80834758904c'),
  ('public.rpc_decide_excuse','3f6e29724f1a176c48cdd26383f40504'),
  ('public.rpc_escalate_excuse','50887d9d29127099f556f25ff57aa5f9'),
  ('public.rpc_excuse_history','ac710ee36157786b4cddd5384acc3abb'),
  ('public.rpc_list_excuses','c0c5087850379416d40267d751fa1d22'),
  ('public.rpc_report_excuses','dba73e067419f884f49ebeb0198a4d1d'),
  ('public.rpc_set_schedule_cell','b6f9fd4889be7eaf06c528ae17b7d3b9'),
  ('public.rpc_set_user_status','a24bdf167550afa177d19db952241dde'),
  ('public.rpc_submit_excuse','f6540b24dfa39b61eb7515e530b8c183'),
  ('public.svc_consume_login_challenge','b01bb6c8a2567cd3f441b23df48da8b7'),
  ('public.svc_create_login_challenge','d20e8113d30524d933ad23a50972635f'),
  ('public.svc_create_schedule_upload','81c4453c783872888d00e2bdca1943ec'),
  ('public.svc_get_login_challenge','9d715738fd4d7917c4b81fd12ca1d5da'),
  ('public.svc_get_passkey_for_login','041b1032282c4b5b0236f5fb5e2b90a2'))
select e.fn, case when p.oid is null then 'MISSING' when md5(p.prosrc)=e.md5 then 'OK' else 'DIFFERENT' end as status
from expected e left join pg_namespace n on n.nspname=split_part(e.fn,'.',1)
left join pg_proc p on p.pronamespace=n.oid and p.proname=split_part(e.fn,'.',2) order by 1;
select 'leave constraint includes OFF' as item, case when (select count(*) from pg_constraint c where c.contype='c' and c.conrelid in ('public.schedule_entries'::regclass,'public.schedule_upload_rows'::regclass) and pg_get_constraintdef(c.oid) like '%OFF%')=2 then 'OK' else 'MISSING' end as status
union all select 'justification_events table + trigger', case when to_regclass('public.justification_events') is not null and exists (select 1 from pg_trigger where tgname='trg_justification_events_append_only') then 'OK' else 'MISSING' end
union all select 'passkey_login_challenges table', case when to_regclass('app_private.passkey_login_challenges') is not null then 'OK' else 'MISSING' end;
select p.proname, has_function_privilege('authenticated', p.oid, 'execute') as authenticated, has_function_privilege('anon', p.oid, 'execute') as anon, has_function_privilege('service_role', p.oid, 'execute') as service_role
from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('rpc_dashboard_segments','rpc_submit_excuse','rpc_list_excuses','rpc_decide_excuse','rpc_escalate_excuse','rpc_excuse_history','rpc_report_excuses','rpc_set_user_status','svc_create_login_challenge','svc_get_login_challenge','svc_consume_login_challenge','svc_get_passkey_for_login') order by 1;
