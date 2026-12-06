-- 0028: Store Manager Staff ID is not a login identifier.
-- STATUS: PREPARED LOCALLY. NOT APPLIED. NOT EXECUTED (no Postgres in the authoring sandbox). REQUIRES YOUR EXPLICIT APPROVAL.
-- Depends on: 0010 (svc_resolve_login; no later migration redefines it).
-- Finding: 0010 stores a profile_login_identities row for store managers too (svc_complete_invitation), so svc_resolve_login's first branch (employee Staff ID) also matched a
--   Store Manager's Staff ID. That made the Staff ID a login alias for managers, contrary to the final identity model.
-- Change: the Staff ID branch ignores profiles that currently hold an un-revoked store_manager role assignment. Nothing else changes: the Staff ID login path for regular employees
--   (an existing 0010 path) is untouched; Store ID login (second branch) is untouched; no identity / credential / invitation row is created, changed or revoked; same signature and grants.
-- Rollback: re-create svc_resolve_login from 0010.

create or replace function public.svc_resolve_login(p_login_id text) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select pli.synthetic_email from public.employees e
       join public.profiles p on p.id = e.profile_id
       join app_private.profile_login_identities pli on pli.profile_id = p.id and pli.revoked_at is null
      where lower(e.staff_id::text) = lower(btrim(p_login_id)) and e.status = 'active' and p.status = 'active'
        -- 0028: a Store Manager's Staff ID is an attendance/reporting identifier ONLY. Store Managers sign in with their Store ID (second branch below), never with a Staff ID.
        and not exists (select 1 from public.role_assignments r where r.profile_id = p.id and r.role = 'store_manager' and r.revoked_at is null)),
    (select i.synthetic_email from app_private.store_login_identities i
       join public.stores s on s.id = i.store_id join public.profiles p on p.id = i.profile_id
      where lower(s.store_code::text) = lower(btrim(p_login_id)) and i.revoked_at is null and s.status = 'active' and p.status = 'active'))
$$;

revoke all on function public.svc_resolve_login(text) from public, anon, authenticated;
grant execute on function public.svc_resolve_login(text) to service_role;
