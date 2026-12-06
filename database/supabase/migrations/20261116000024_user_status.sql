-- 0024: suspend / reactivate / remove users (soft removal; nothing is deleted).
-- STATUS: PREPARED LOCALLY. NOT APPLIED. NOT EXECUTED (no Postgres in the authoring sandbox). REQUIRES YOUR EXPLICIT APPROVAL.
-- Additive: one NEW function. Effects on the existing model:
--   suspend    : profiles.status 'active' -> 'suspended'. Every existing authorization helper requires an ACTIVE profile (app.current_profile_id, app_private.caller_profile),
--                so a suspended user is immediately cut off from every RPC, RLS-protected read and Edge Function even while a token is still valid.
--   reactivate : 'suspended' -> 'active'.
--   remove     : profiles.status -> 'deactivated', all active role assignments are revoked (revoked_at), the employee record becomes 'inactive'. History, attendance, schedules and audit rows stay.
--                This frees a store-manager slot so a replacement can be invited. It is not reversible through this function.
-- Authorization (server-side): the caller must be an active profile.
--   * never on yourself, never on the master (HR) account; unknown targets and out-of-scope targets give the same 42501 (no probing);
--   * master: any other user (including area managers);
--   * area manager: ONLY store managers and employees whose branch belongs to the caller's own area; never other area managers;
--   * store manager / employee: always denied.
-- Rollback: drop function public.rpc_set_user_status(uuid, text); (status/role changes already made are data changes and would be reversed by hand.)
create or replace function public.rpc_set_user_status(p_profile_id uuid, p_action text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := app.current_profile_id(); tgt public.profiles%rowtype; v_store uuid; v_area uuid;
begin
  if v_me is null then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_action is null or p_action not in ('suspend','reactivate','remove') then raise exception 'invalid action' using errcode = '22023'; end if;
  if p_profile_id is null or p_profile_id = v_me then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into tgt from public.profiles p where p.id = p_profile_id for update;
  if not found then raise exception 'forbidden' using errcode = '42501'; end if;
  if exists (select 1 from public.role_assignments r where r.profile_id = tgt.id and r.role = 'master' and r.revoked_at is null) then raise exception 'forbidden' using errcode = '42501'; end if;
  if not app.is_master() then
    if exists (select 1 from public.role_assignments r where r.profile_id = tgt.id and r.role = 'area_manager' and r.revoked_at is null) then raise exception 'forbidden' using errcode = '42501'; end if;
    select e.store_id into v_store from public.employees e where e.profile_id = tgt.id limit 1;
    if v_store is null then select r.store_id into v_store from public.role_assignments r where r.profile_id = tgt.id and r.store_id is not null limit 1; end if;
    select s.area_id into v_area from public.stores s where s.id = v_store;
    if v_store is null or v_area is null or not exists (select 1 from public.role_assignments r where r.profile_id = v_me and r.role = 'area_manager' and r.revoked_at is null and r.area_id = v_area) then
      raise exception 'forbidden' using errcode = '42501';
    end if;
  end if;
  if p_action = 'suspend' then
    if tgt.status <> 'active' then return jsonb_build_object('ok', false, 'code', 'INVALID_STATE'); end if;
    update public.profiles set status = 'suspended', updated_at = now() where id = tgt.id;
  elsif p_action = 'reactivate' then
    if tgt.status <> 'suspended' then return jsonb_build_object('ok', false, 'code', 'INVALID_STATE'); end if;
    update public.profiles set status = 'active', updated_at = now() where id = tgt.id;
  else
    if tgt.status = 'deactivated' then return jsonb_build_object('ok', false, 'code', 'INVALID_STATE'); end if;
    update public.profiles set status = 'deactivated', updated_at = now() where id = tgt.id;
    update public.role_assignments set revoked_at = now() where profile_id = tgt.id and revoked_at is null;
    update public.employees set status = 'inactive' where profile_id = tgt.id;
  end if;
  perform app_private.write_audit('user.' || p_action, 'profile', tgt.id::text, jsonb_build_object('from', tgt.status));
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.rpc_set_user_status(uuid, text) from public, anon;
grant execute on function public.rpc_set_user_status(uuid, text) to authenticated;
