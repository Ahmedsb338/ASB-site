-- 0006: one-time Master bootstrap (DB-admin only) + first audited org RPCs.

create or replace function app_private.bootstrap_master(p_auth_user_id uuid, p_full_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_email text; v_confirmed timestamptz; v_profile uuid;
begin
  perform pg_advisory_xact_lock(hashtext('asb_bootstrap_master'));
  if p_auth_user_id is null then raise exception 'auth user id required'; end if;
  select u.email, u.email_confirmed_at into v_email, v_confirmed from auth.users u where u.id = p_auth_user_id;
  if not found then raise exception 'auth user % does not exist', p_auth_user_id; end if;
  if v_email is null or v_confirmed is null then raise exception 'auth user must have a confirmed email'; end if;
  if exists (select 1 from public.role_assignments where role = 'master' and revoked_at is null) then
    raise exception 'a primary Master already exists; bootstrap refused';
  end if;
  insert into public.profiles(auth_user_id, full_name, email, status)
  values (p_auth_user_id, p_full_name, v_email, 'active') returning id into v_profile;
  insert into public.role_assignments(profile_id, role) values (v_profile, 'master');
  perform app_private.write_audit('master.bootstrap', 'profile', v_profile::text,
          jsonb_build_object('auth_user_id', p_auth_user_id, 'source', 'bootstrap_script'));
  return v_profile;
end $$;
revoke all on function app_private.bootstrap_master(uuid, text) from public, anon, authenticated, service_role;

create or replace function public.rpc_create_area(p_code text, p_name text, p_name_ar text default null, p_description text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not app.is_master() then raise exception 'forbidden' using errcode = '42501'; end if;
  insert into public.areas(code, name, name_ar, description) values (p_code, p_name, p_name_ar, p_description) returning id into v_id;
  perform app_private.write_audit('area.create', 'area', v_id::text, jsonb_build_object('code', p_code));
  return v_id;
end $$;

create or replace function public.rpc_create_store(p_store_code text, p_name text, p_latitude numeric, p_longitude numeric,
                                                    p_radius_m integer, p_area_id uuid, p_name_ar text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not app.manages_area(p_area_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  if not exists (select 1 from public.areas a where a.id = p_area_id and a.status = 'active') then
    raise exception 'area not found or inactive' using errcode = '22023'; end if;
  insert into public.stores(store_code, name, name_ar, area_id, latitude, longitude, radius_m)
  values (p_store_code, p_name, p_name_ar, p_area_id, p_latitude, p_longitude, p_radius_m) returning id into v_id;
  perform app_private.write_audit('store.create', 'store', v_id::text, jsonb_build_object('store_code', p_store_code, 'area_id', p_area_id));
  return v_id;
end $$;

revoke all on function public.rpc_create_area(text,text,text,text), public.rpc_create_store(text,text,numeric,numeric,integer,uuid,text) from public, anon;
grant execute on function public.rpc_create_area(text,text,text,text), public.rpc_create_store(text,text,numeric,numeric,integer,uuid,text) to authenticated;
