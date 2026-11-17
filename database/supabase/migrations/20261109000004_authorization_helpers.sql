-- 0004: authorization helpers. SECURITY DEFINER so they read role tables regardless of caller RLS.
-- Every helper derives identity from auth.uid(); no caller-supplied identity is trusted.

create or replace function app.current_profile_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select p.id from public.profiles p where p.auth_user_id = auth.uid() and p.status = 'active' limit 1
$$;

create or replace function app.is_master() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.role_assignments r
                 where r.profile_id = app.current_profile_id() and r.role = 'master' and r.revoked_at is null)
$$;

create or replace function app.manages_area(p_area_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.is_master() or exists (select 1 from public.role_assignments r
                 where r.profile_id = app.current_profile_id() and r.role = 'area_manager'
                   and r.area_id = p_area_id and r.revoked_at is null)
$$;

create or replace function app.can_access_store(p_store_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.is_master()
      or exists (select 1 from public.role_assignments r join public.stores s on s.area_id = r.area_id
                 where r.profile_id = app.current_profile_id() and r.role = 'area_manager'
                   and r.revoked_at is null and s.id = p_store_id)
      or exists (select 1 from public.role_assignments r
                 where r.profile_id = app.current_profile_id() and r.role = 'store_manager'
                   and r.store_id = p_store_id and r.revoked_at is null)
$$;

create or replace function app.can_see_area(p_area_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.manages_area(p_area_id)
      or exists (select 1 from public.stores s where s.area_id = p_area_id and app.can_access_store(s.id))
$$;

create or replace function app.can_access_employee(p_employee_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.employees e
                 where e.id = p_employee_id
                   and (e.profile_id = app.current_profile_id() or app.can_access_store(e.store_id)))
$$;

create or replace function app.can_access_profile(p_profile_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_profile_id = app.current_profile_id()
      or app.is_master()
      or exists (select 1 from public.employees e where e.profile_id = p_profile_id and app.can_access_store(e.store_id))
$$;

-- Internal audit writer. Not callable by API roles.
create or replace function app_private.write_audit(p_action text, p_entity_type text, p_entity_id text, p_details jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.audit_logs(actor_profile_id, actor_auth_uid, action, entity_type, entity_id, details)
  values (app.current_profile_id(), auth.uid(), p_action, p_entity_type, p_entity_id, coalesce(p_details, '{}'::jsonb))
$$;

revoke all on function app_private.write_audit(text,text,text,jsonb) from public, anon, authenticated;
revoke all on function app.current_profile_id(), app.is_master(), app.manages_area(uuid), app.can_access_store(uuid),
  app.can_see_area(uuid), app.can_access_employee(uuid), app.can_access_profile(uuid) from public, anon;
grant execute on function app.current_profile_id(), app.is_master(), app.manages_area(uuid), app.can_access_store(uuid),
  app.can_see_area(uuid), app.can_access_employee(uuid), app.can_access_profile(uuid) to authenticated;
