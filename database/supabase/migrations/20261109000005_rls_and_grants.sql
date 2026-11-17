-- 0005: RLS. Clients get SELECT only. All writes go through audited RPCs / Edge Functions (service role, server side).
do $$ declare t text; begin
  foreach t in array array['company_profile','profiles','areas','stores','employees','role_assignments','store_manager_assignments','audit_logs'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;
alter table app_private.store_login_identities enable row level security;  -- no policies, no grants: service role only
revoke all on all tables in schema app_private from public, anon, authenticated;

create policy company_select on public.company_profile for select to authenticated using (app.current_profile_id() is not null);
create policy areas_select   on public.areas   for select to authenticated using (app.can_see_area(id));
create policy stores_select  on public.stores  for select to authenticated using (app.can_access_store(id));
create policy profiles_select on public.profiles for select to authenticated using (app.can_access_profile(id));
create policy employees_select on public.employees for select to authenticated using (app.can_access_employee(id));
create policy roles_select on public.role_assignments for select to authenticated
  using (profile_id = app.current_profile_id() or app.is_master());
create policy sma_select on public.store_manager_assignments for select to authenticated
  using (profile_id = app.current_profile_id() or app.can_access_store(store_id));
create policy audit_select on public.audit_logs for select to authenticated using (app.is_master());
-- NOTE: employees have no direct SELECT on stores (coordinates must not be exposed); a scoped rpc_my_store() arrives in Phase 4.
