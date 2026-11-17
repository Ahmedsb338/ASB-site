-- 0014: fix public.rpc_set_attendance_policy (Attendance Policy save defect).
-- STATUS: PREPARED LOCALLY. NOT APPLIED. NOT PRODUCTION-READY until the live function body is compared (see "Live comparison").
--
-- Root cause (evidence): the function body from 0012 runs `update public.attendance_policy set ...` with no WHERE clause.
-- On Supabase the PostgREST session runs the pg-safeupdate guard, which rejects it with "UPDATE requires a WHERE clause".
-- Live Postgres logs (2026-11-12 23:06-23:07 UTC) show this error 4 times and no `attendance_policy.update` audit row exists.
--
-- Scope of this migration: ONE function, same signature. Nothing else.
--   * unchanged: signature, SECURITY DEFINER, search_path = '', master-only authorization, audit action/payload.
--   * unchanged: table CHECK constraints (value ranges) still reject invalid input; no default and no range is changed.
--   * unchanged: ACL. CREATE OR REPLACE on an existing signature keeps its grants (revoke-all + execute to authenticated from 0012).
--   * changed: singleton predicate `where id` (public.attendance_policy.id is `boolean primary key default true check (id)`),
--              and a row-count check so a missing singleton row fails loudly instead of silently updating nothing.
--
-- Live comparison (REQUIRED before applying; requires owner approval for read-only SQL):
--   select pg_get_functiondef('public.rpc_set_attendance_policy(integer,integer,integer,integer)'::regprocedure);
--   Compare against 20261110000012_attendance_engine_core.sql lines 277-284. Two live-only migrations exist
--   (fix_store_login_case_insensitive, fix_complete_invitation_switch_time); they are unrelated to this function but prove the
--   repo can drift, so this function's live definition is UNVERIFIED until compared.
--
-- Rollback: re-apply the 0012 definition (defective: saves will fail again) or drop nothing. No data is touched by this migration.

create or replace function public.rpc_set_attendance_policy(p_late_after_min integer, p_max_accuracy_m integer, p_checkin_before_min integer, p_checkout_after_min integer) returns void
language plpgsql security definer set search_path = '' as $$
declare v_rows integer;
begin
  if not app.is_master() then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.attendance_policy
     set late_justification_after_min = p_late_after_min,
         max_accuracy_m = p_max_accuracy_m,
         checkin_open_before_min = p_checkin_before_min,
         checkout_open_after_min = p_checkout_after_min,
         updated_at = now()
   where id;
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then raise exception 'attendance policy singleton row missing' using errcode = 'P0002'; end if;
  perform app_private.write_audit('attendance_policy.update', 'attendance_policy', 'singleton', jsonb_build_object('late_after_min', p_late_after_min, 'max_accuracy_m', p_max_accuracy_m, 'checkin_before_min', p_checkin_before_min, 'checkout_after_min', p_checkout_after_min));
end $$;
