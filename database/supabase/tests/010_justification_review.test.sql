-- pgTAP: justification review and escalation (migration 0022).
-- STATUS: NOT RUN AS pgTAP here (pgTAP is not installed in this environment).
-- The full local 0001-0022 chain is applied on an isolated PostgreSQL 16 database with auth/storage
-- stubs and this file is executed with a minimal TAP shim. Run the real suite only on a LOCAL
-- disposable Supabase stack: supabase test db
begin;
select plan(62);

-- ===== fixtures (superuser) =====
insert into auth.users(id, email, email_confirmed_at) values
 ('00000000-0000-0000-0000-0000000000b1','master@just.test',now()),
 ('00000000-0000-0000-0000-0000000000b2','am-a@just.test',now()),
 ('00000000-0000-0000-0000-0000000000b3','am-b@just.test',now()),
 ('00000000-0000-0000-0000-0000000000b4','sm-a@just.test',now()),
 ('00000000-0000-0000-0000-0000000000b5','sm-b@just.test',now()),
 ('00000000-0000-0000-0000-0000000000b6','emp-a@just.test',now()),
 ('00000000-0000-0000-0000-0000000000b7','emp-b@just.test',now()),
 ('00000000-0000-0000-0000-0000000000b8','emp-a2@just.test',now());
select app_private.bootstrap_master('00000000-0000-0000-0000-0000000000b1','Justification Master');

insert into public.areas(id, code, name) values
 ('11000000-0000-0000-0000-00000000000a','J-AREA-A','Justification Area A'),
 ('11000000-0000-0000-0000-00000000000b','J-AREA-B','Justification Area B');
insert into public.stores(id, store_code, name, area_id, latitude, longitude, radius_m) values
 ('21000000-0000-0000-0000-00000000000a','J-STORE-A','Justification Store A','11000000-0000-0000-0000-00000000000a',30.0,31.0,100),
 ('21000000-0000-0000-0000-00000000000b','J-STORE-B','Justification Store B','11000000-0000-0000-0000-00000000000b',31.0,32.0,100);
insert into public.profiles(id, auth_user_id, full_name, email, status) values
 ('31000000-0000-0000-0000-0000000000b2','00000000-0000-0000-0000-0000000000b2','AM A','am-a@just.test','active'),
 ('31000000-0000-0000-0000-0000000000b3','00000000-0000-0000-0000-0000000000b3','AM B','am-b@just.test','active'),
 ('31000000-0000-0000-0000-0000000000b4','00000000-0000-0000-0000-0000000000b4','SM A','sm-a@just.test','active'),
 ('31000000-0000-0000-0000-0000000000b5','00000000-0000-0000-0000-0000000000b5','SM B','sm-b@just.test','active'),
 ('31000000-0000-0000-0000-0000000000b6','00000000-0000-0000-0000-0000000000b6','Employee A','emp-a@just.test','active'),
 ('31000000-0000-0000-0000-0000000000b7','00000000-0000-0000-0000-0000000000b7','Employee B','emp-b@just.test','active'),
 ('31000000-0000-0000-0000-0000000000b8','00000000-0000-0000-0000-0000000000b8','Employee A2','emp-a2@just.test','active');
insert into public.employees(id, profile_id, staff_id, store_id) values
 ('41000000-0000-0000-0000-0000000000b2','31000000-0000-0000-0000-0000000000b2','J-AMA','21000000-0000-0000-0000-00000000000a'),
 ('41000000-0000-0000-0000-0000000000b4','31000000-0000-0000-0000-0000000000b4','J-SMA','21000000-0000-0000-0000-00000000000a'),
 ('41000000-0000-0000-0000-0000000000b5','31000000-0000-0000-0000-0000000000b5','J-SMB','21000000-0000-0000-0000-00000000000b'),
 ('41000000-0000-0000-0000-0000000000b6','31000000-0000-0000-0000-0000000000b6','J-EA','21000000-0000-0000-0000-00000000000a'),
 ('41000000-0000-0000-0000-0000000000b7','31000000-0000-0000-0000-0000000000b7','J-EB','21000000-0000-0000-0000-00000000000b'),
 ('41000000-0000-0000-0000-0000000000b8','31000000-0000-0000-0000-0000000000b8','J-EA2','21000000-0000-0000-0000-00000000000a');
insert into public.role_assignments(profile_id, role, area_id, store_id) values
 ('31000000-0000-0000-0000-0000000000b2','area_manager','11000000-0000-0000-0000-00000000000a',null),
 ('31000000-0000-0000-0000-0000000000b3','area_manager','11000000-0000-0000-0000-00000000000b',null),
 ('31000000-0000-0000-0000-0000000000b4','store_manager',null,'21000000-0000-0000-0000-00000000000a'),
 ('31000000-0000-0000-0000-0000000000b5','store_manager',null,'21000000-0000-0000-0000-00000000000b'),
 ('31000000-0000-0000-0000-0000000000b6','employee',null,null),
 ('31000000-0000-0000-0000-0000000000b7','employee',null,null),
 ('31000000-0000-0000-0000-0000000000b8','employee',null,null);

-- j1 pending employee A (store A): Store Manager rejects.
-- j2 pending employee A2 (store A): Store Manager escalates, Area Manager approves.
-- j3 pending Store Manager A: Area Manager approves.
-- j4 pending employee B (store B): cross-store/area negative tests.
-- j5 pending Store Manager B: cross-area negative test.
-- j6 pending Area Manager A: no reviewer path (also a self-review target).
-- j7/j8 legacy approved/rejected rows with no reviewer metadata.
-- j9 pending employee A2 (store A): remains pending for capability assertions.
-- j10 pending employee A2 (store A): Store Manager escalates, Area Manager rejects.
insert into public.business_justifications(id, employee_id, store_id, kind, reason, status) values
 ('71000000-0000-0000-0000-000000000001','41000000-0000-0000-0000-0000000000b6','21000000-0000-0000-0000-00000000000a','late_arrival','employee A late','pending'),
 ('71000000-0000-0000-0000-000000000002','41000000-0000-0000-0000-0000000000b8','21000000-0000-0000-0000-00000000000a','early_departure','employee A2 early','pending'),
 ('71000000-0000-0000-0000-000000000003','41000000-0000-0000-0000-0000000000b4','21000000-0000-0000-0000-00000000000a','late_arrival','store manager A late','pending'),
 ('71000000-0000-0000-0000-000000000004','41000000-0000-0000-0000-0000000000b7','21000000-0000-0000-0000-00000000000b','late_arrival','employee B late','pending'),
 ('71000000-0000-0000-0000-000000000005','41000000-0000-0000-0000-0000000000b5','21000000-0000-0000-0000-00000000000b','late_arrival','store manager B late','pending'),
 ('71000000-0000-0000-0000-000000000006','41000000-0000-0000-0000-0000000000b2','21000000-0000-0000-0000-00000000000a','late_arrival','area manager A late','pending'),
 ('71000000-0000-0000-0000-000000000007','41000000-0000-0000-0000-0000000000b6','21000000-0000-0000-0000-00000000000a','late_arrival','legacy approved','approved'),
 ('71000000-0000-0000-0000-000000000008','41000000-0000-0000-0000-0000000000b6','21000000-0000-0000-0000-00000000000a','late_arrival','legacy rejected','rejected'),
 ('71000000-0000-0000-0000-000000000009','41000000-0000-0000-0000-0000000000b8','21000000-0000-0000-0000-00000000000a','missed_check_in','still pending','pending'),
 ('71000000-0000-0000-0000-000000000010','41000000-0000-0000-0000-0000000000b8','21000000-0000-0000-0000-00000000000a','missed_check_out','to be escalated and rejected','pending');

-- ===== authenticated callers =====
create or replace function pg_temp.as_user(uid uuid) returns void language plpgsql as $f$
begin perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true); end $f$;
set local role authenticated;

-- Legacy rows remain valid and readable (no reviewer metadata requirement).
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select is((select count(*)::int from public.business_justifications where id in ('71000000-0000-0000-0000-000000000007','71000000-0000-0000-0000-000000000008') and reviewed_by is null and reviewed_at is null and review_comment is null), 2, 'legacy approved/rejected rows survive without reviewer metadata');

-- Direct client updates are impossible; only the audited RPCs may mutate review state.
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b6');
select throws_ok($test$ update public.business_justifications set status = 'approved' where id = '71000000-0000-0000-0000-000000000001' $test$, '42501', null, 'employee cannot update justifications directly');

-- Employee sees own history only and cannot review/escalate.
select is((public.rpc_list_justifications()->>'total')::int, 3, 'employee lists own three justifications only');
select is((select count(*)::int from jsonb_array_elements(public.rpc_list_justifications()->'rows') r where r->>'employee_id' = '41000000-0000-0000-0000-0000000000b6'), 3, 'employee list contains only own employee id');
select throws_ok($test$ select public.rpc_list_justifications(p_employee_id => '41000000-0000-0000-0000-0000000000b8') $test$, '42501', null, 'employee cannot filter another employee');
select throws_ok($test$ select public.rpc_review_justification('71000000-0000-0000-0000-000000000001','approved',null) $test$, '42501', null, 'employee cannot review');
select throws_ok($test$ select public.rpc_escalate_justification('71000000-0000-0000-0000-000000000001','please') $test$, '42501', null, 'employee cannot escalate');

-- Store Manager A: own store only, ordinary employees only.
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b4');
select is((public.rpc_list_justifications()->>'total')::int, 8, 'store manager A lists own-store justifications only');
select is((select count(*)::int from jsonb_array_elements(public.rpc_list_justifications()->'rows') r where r->>'store_id' = '21000000-0000-0000-0000-00000000000b'), 0, 'store manager A list has no store B rows');
select throws_ok($test$ select public.rpc_list_justifications(p_store_id => '21000000-0000-0000-0000-00000000000b') $test$, '42501', null, 'store manager A cannot filter store B');
select throws_ok($test$ select public.rpc_review_justification('71000000-0000-0000-0000-000000000004','approved',null) $test$, '42501', null, 'store manager A cannot review a store B employee');
select throws_ok($test$ select public.rpc_review_justification('71000000-0000-0000-0000-000000000003','approved',null) $test$, '42501', null, 'store manager cannot review a Store Manager justification');
select throws_ok($test$ select public.rpc_review_justification('71000000-0000-0000-0000-000000000006','approved',null) $test$, '42501', null, 'store manager cannot review an Area Manager justification');
select throws_ok($test$ select public.rpc_review_justification('71000000-0000-0000-0000-000000000001','rejected','   ') $test$, '22023', null, 'rejection requires a nonempty comment');
select is((public.rpc_review_justification('71000000-0000-0000-0000-000000000001','rejected','Repeated lateness'))->>'status', 'rejected', 'store manager rejects a pending employee justification');
select throws_ok($test$ select public.rpc_review_justification('71000000-0000-0000-0000-000000000001','approved',null) $test$, '42501', null, 'a terminal justification cannot be reviewed again');
select throws_ok($test$ select public.rpc_escalate_justification('71000000-0000-0000-0000-000000000002','   ') $test$, '22023', null, 'escalation requires a nonempty explanation');
select is((public.rpc_escalate_justification('71000000-0000-0000-0000-000000000002','Needs Area Manager review'))->>'status', 'escalated', 'store manager escalates a pending employee justification');
select is((public.rpc_escalate_justification('71000000-0000-0000-0000-000000000010','Escalated for rejection'))->>'status', 'escalated', 'store manager escalates a second employee justification');
select throws_ok($test$ select public.rpc_escalate_justification('71000000-0000-0000-0000-000000000002','Again') $test$, '42501', null, 'an escalated justification cannot be escalated again');
select throws_ok($test$ select public.rpc_review_justification('71000000-0000-0000-0000-000000000002','approved',null) $test$, '42501', null, 'store manager cannot decide an escalated justification');

-- Store Manager B cannot cross stores either.
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b5');
select is((public.rpc_list_justifications()->>'total')::int, 2, 'store manager B lists own-store justifications only');
select throws_ok($test$ select public.rpc_review_justification('71000000-0000-0000-0000-000000000009','approved',null) $test$, '42501', null, 'store manager B cannot review a store A employee');
select throws_ok($test$ select public.rpc_escalate_justification('71000000-0000-0000-0000-000000000009','cross-store') $test$, '42501', null, 'store manager B cannot escalate a store A employee');

-- Area Manager A: Store Manager rows and escalated employee rows in the assigned area.
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b2');
select throws_ok($test$ select public.rpc_review_justification('71000000-0000-0000-0000-000000000009','approved',null) $test$, '42501', null, 'area manager cannot review a pending employee justification');
select is((public.rpc_review_justification('71000000-0000-0000-0000-000000000002','approved','Escalation reviewed'))->>'status', 'approved', 'area manager approves an escalated employee justification');
select throws_ok($test$ select public.rpc_review_justification('71000000-0000-0000-0000-000000000010','rejected','   ') $test$, '22023', null, 'rejecting an escalated justification requires a nonempty comment');
select is((public.rpc_review_justification('71000000-0000-0000-0000-000000000010','rejected','Not accepted'))->>'status', 'rejected', 'area manager rejects an escalated employee justification');
select is((public.rpc_review_justification('71000000-0000-0000-0000-000000000003','approved',null))->>'status', 'approved', 'area manager approves a pending Store Manager justification');
select throws_ok($test$ select public.rpc_review_justification('71000000-0000-0000-0000-000000000006','approved',null) $test$, '42501', null, 'area manager cannot review their own Area Manager justification');
select throws_ok($test$ select public.rpc_escalate_justification('71000000-0000-0000-0000-000000000009','area escalation') $test$, '42501', null, 'area manager cannot escalate');

-- Area Manager B cannot cross areas.
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b3');
select throws_ok($test$ select public.rpc_review_justification('71000000-0000-0000-0000-000000000003','approved',null) $test$, '42501', null, 'area manager B cannot review a Store Manager outside the area');
select is((public.rpc_list_justifications()->>'total')::int, 2, 'area manager B lists own-area justifications only');
select throws_ok($test$ select public.rpc_list_justifications(p_store_id => '21000000-0000-0000-0000-00000000000a') $test$, '42501', null, 'area manager B cannot filter store A');
select throws_ok($test$ select public.rpc_escalate_justification('71000000-0000-0000-0000-000000000004','area escalation') $test$, '42501', null, 'area manager cannot escalate pending employee justifications');

-- Master is read-only across all scopes.
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select is((public.rpc_list_justifications()->>'total')::int, 10, 'master lists all justifications');
select is((select count(distinct r->>'store_id')::int from jsonb_array_elements(public.rpc_list_justifications()->'rows') r), 2, 'master list spans both stores');
select throws_ok($test$ select public.rpc_review_justification('71000000-0000-0000-0000-000000000004','approved',null) $test$, '42501', null, 'master cannot approve');
select throws_ok($test$ select public.rpc_review_justification('71000000-0000-0000-0000-000000000004','rejected','no') $test$, '42501', null, 'master cannot reject');
select throws_ok($test$ select public.rpc_escalate_justification('71000000-0000-0000-0000-000000000004','no') $test$, '42501', null, 'master cannot escalate');

-- Area Manager A listing/capability flags (j9 is still pending).
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b2');
select is((public.rpc_list_justifications()->>'total')::int, 8, 'area manager A lists own-area justifications only');
select is((select (r->>'can_review')::boolean from jsonb_array_elements(public.rpc_list_justifications(p_employee_id => '41000000-0000-0000-0000-0000000000b8')->'rows') r where r->>'id' = '71000000-0000-0000-0000-000000000009'), false, 'area manager capability flag denies pending employee review');
select throws_ok($test$ select public.rpc_list_justifications(p_status => 'bogus') $test$, '22023', null, 'invalid status filter is rejected');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000b4');
select is((select (r->>'can_review')::boolean from jsonb_array_elements(public.rpc_list_justifications(p_employee_id => '41000000-0000-0000-0000-0000000000b8')->'rows') r where r->>'id' = '71000000-0000-0000-0000-000000000009'), true, 'store manager capability flag allows eligible employee review');
select is((select (r->>'can_escalate')::boolean from jsonb_array_elements(public.rpc_list_justifications(p_employee_id => '41000000-0000-0000-0000-0000000000b8')->'rows') r where r->>'id' = '71000000-0000-0000-0000-000000000009'), true, 'store manager capability flag allows eligible escalation');

reset role;

-- ===== persisted state, metadata and audit (superuser) =====
select is((select status from public.business_justifications where id = '71000000-0000-0000-0000-000000000001'), 'rejected', 'pending to rejected transition persisted');
select is((select status from public.business_justifications where id = '71000000-0000-0000-0000-000000000002'), 'approved', 'escalated to approved transition persisted');
select is((select status from public.business_justifications where id = '71000000-0000-0000-0000-000000000003'), 'approved', 'pending to approved transition persisted');
select is((select status from public.business_justifications where id = '71000000-0000-0000-0000-000000000010'), 'rejected', 'escalated to rejected transition persisted');
select is((select status from public.business_justifications where id = '71000000-0000-0000-0000-000000000009'), 'pending', 'untouched pending row stays pending');
select is((select reviewed_by from public.business_justifications where id = '71000000-0000-0000-0000-000000000001'), '31000000-0000-0000-0000-0000000000b4'::uuid, 'rejection records the Store Manager as reviewer');
select is((select review_comment from public.business_justifications where id = '71000000-0000-0000-0000-000000000001'), 'Repeated lateness', 'rejection comment persisted');
select is((select reviewed_by from public.business_justifications where id = '71000000-0000-0000-0000-000000000002'), '31000000-0000-0000-0000-0000000000b2'::uuid, 'escalated approval records the Area Manager as reviewer');
select is((select escalated_by from public.business_justifications where id = '71000000-0000-0000-0000-000000000002'), '31000000-0000-0000-0000-0000000000b4'::uuid, 'escalation records the Store Manager');
select is((select escalation_reason from public.business_justifications where id = '71000000-0000-0000-0000-000000000002'), 'Needs Area Manager review', 'escalation explanation persisted');
select is((select reviewed_by from public.business_justifications where id = '71000000-0000-0000-0000-000000000003'), '31000000-0000-0000-0000-0000000000b2'::uuid, 'Store Manager justification approval records the Area Manager');
select ok((select reviewed_by is null and reviewed_at is null and review_comment is null from public.business_justifications where id = '71000000-0000-0000-0000-000000000007'), 'legacy approved row still has no reviewer metadata');
select ok((select reviewed_by is null and reviewed_at is null and review_comment is null from public.business_justifications where id = '71000000-0000-0000-0000-000000000008'), 'legacy rejected row still has no reviewer metadata');
select is((select count(*)::int from public.audit_logs where action = 'justification.rejected' and entity_id in ('71000000-0000-0000-0000-000000000001','71000000-0000-0000-0000-000000000010')), 2, 'two rejection audit records');
select is((select count(*)::int from public.audit_logs where action = 'justification.escalated' and entity_id in ('71000000-0000-0000-0000-000000000002','71000000-0000-0000-0000-000000000010')), 2, 'two escalation audit records');
select is((select count(*)::int from public.audit_logs where action = 'justification.approved' and entity_id in ('71000000-0000-0000-0000-000000000002','71000000-0000-0000-0000-000000000003')), 2, 'two approval audit records');
select is((select count(*)::int from public.audit_logs where action like 'justification.%' and entity_id like '71000000-0000-0000-0000-0000000000%'), 6, 'exactly six review/escalation audit records');

select * from finish();
rollback;
