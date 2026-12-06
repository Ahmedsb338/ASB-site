-- 0025: HR Areas / Branches administration (New Area fields, Edit Area, Edit Branch, Suspend Branch).
-- STATUS: PREPARED LOCALLY. NOT APPLIED. NOT EXECUTED (no Postgres in the authoring sandbox). REQUIRES YOUR EXPLICIT APPROVAL.
-- Exact changes
--  1. areas: new NULLABLE columns phone, email, location, latitude, longitude (+ CHECK constraints). Existing rows and all existing columns are untouched.
--  2. stores: new NULLABLE column address.
--  3. rpc_create_area: signature extended (p_phone, p_email, both default null). The old 4-argument signature is dropped (same name, no parallel RPC).
--     Authorization unchanged (master only). Code uniqueness / format rules unchanged (areas.code UNIQUE + CHECK).
--  4. rpc_update_area (new): master only. Updates name, phone, email, description, location, latitude/longitude and, only when an active area manager
--     is assigned, that manager's profile full_name. The area code is NOT editable. Audited.
--  5. rpc_create_store: signature extended (p_address default null). Old signature dropped. Authorization (app.manages_area) and area-active check unchanged.
--  6. rpc_update_store (new): master, or the area manager of the branch's own area (same rule as rpc_create_store). Updates store_code (Store ID / Login ID,
--     UNIQUE + format CHECK + login-namespace trigger still enforced), name, address, latitude, longitude, radius (existing CHECK 20..2000). Audited.
--     rpc_update_store_manager (new, same authorization, active branch only): the manager's full_name and Staff ID ONLY. Never touches public.stores or any login-identity/invitation row. Audited.
--  7. rpc_suspend_store (new): HR (master) ONLY. Sets stores.status 'active' -> 'suspended' (existing record_status value). Nothing is deleted. Existing logic that filters on
--     status = 'active' (Store ID login resolution, attendance recording, schedule edits, dashboards, report pickers) therefore stops using the branch. Audited.
--     There is no un-suspend function because none was requested.
-- Rollback: drop the three new functions; re-create the two old signatures from 0006; alter table ... drop column for the six new columns.

alter table public.areas
  add column if not exists phone     text,
  add column if not exists email     text,
  add column if not exists location  text,
  add column if not exists latitude  numeric(9,6),
  add column if not exists longitude numeric(9,6);
alter table public.areas
  add constraint areas_phone_fmt check (phone is null or phone ~ '^\+?[0-9]{7,15}$'),
  add constraint areas_email_fmt check (email is null or email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  add constraint areas_lat_range check (latitude is null or latitude between -90 and 90),
  add constraint areas_lng_range check (longitude is null or longitude between -180 and 180),
  add constraint areas_coords_together check ((latitude is null) = (longitude is null));
alter table public.stores add column if not exists address text check (address is null or char_length(btrim(address)) between 1 and 300);

drop function if exists public.rpc_create_area(text, text, text, text);
create or replace function public.rpc_create_area(p_code text, p_name text, p_name_ar text default null, p_description text default null,
                                                   p_phone text default null, p_email text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not app.is_master() then raise exception 'forbidden' using errcode = '42501'; end if;
  insert into public.areas(code, name, name_ar, description, phone, email)
  values (p_code, p_name, p_name_ar, p_description, nullif(btrim(p_phone), ''), nullif(btrim(p_email), '')) returning id into v_id;
  perform app_private.write_audit('area.create', 'area', v_id::text, jsonb_build_object('code', p_code));
  return v_id;
end $$;

create or replace function public.rpc_update_area(p_area_id uuid, p_name text, p_phone text default null, p_email text default null, p_description text default null,
                                                  p_location text default null, p_latitude numeric default null, p_longitude numeric default null,
                                                  p_manager_name text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_mgr uuid;
begin
  if not app.is_master() then raise exception 'forbidden' using errcode = '42501'; end if;
  if not exists (select 1 from public.areas a where a.id = p_area_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.areas set name = p_name, phone = nullif(btrim(p_phone), ''), email = nullif(btrim(p_email), ''), description = nullif(btrim(p_description), ''),
         location = nullif(btrim(p_location), ''), latitude = p_latitude, longitude = p_longitude where id = p_area_id;
  if p_manager_name is not null then
    if char_length(btrim(p_manager_name)) not between 2 and 200 then raise exception 'invalid manager name' using errcode = '22023'; end if;
    select r.profile_id into v_mgr from public.role_assignments r where r.area_id = p_area_id and r.role = 'area_manager' and r.revoked_at is null limit 1;
    if v_mgr is null then raise exception 'no area manager assigned' using errcode = '22023'; end if;
    update public.profiles set full_name = btrim(p_manager_name) where id = v_mgr;
  end if;
  perform app_private.write_audit('area.update', 'area', p_area_id::text, jsonb_build_object('manager_name_changed', p_manager_name is not null));
  return jsonb_build_object('ok', true);
end $$;

drop function if exists public.rpc_create_store(text, text, numeric, numeric, integer, uuid, text);
create or replace function public.rpc_create_store(p_store_code text, p_name text, p_latitude numeric, p_longitude numeric,
                                                    p_radius_m integer, p_area_id uuid, p_name_ar text default null, p_address text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not app.manages_area(p_area_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  if not exists (select 1 from public.areas a where a.id = p_area_id and a.status = 'active') then
    raise exception 'area not found or inactive' using errcode = '22023'; end if;
  insert into public.stores(store_code, name, name_ar, area_id, latitude, longitude, radius_m, address)
  values (p_store_code, p_name, p_name_ar, p_area_id, p_latitude, p_longitude, p_radius_m, nullif(btrim(p_address), '')) returning id into v_id;
  perform app_private.write_audit('store.create', 'store', v_id::text, jsonb_build_object('store_code', p_store_code, 'area_id', p_area_id));
  return v_id;
end $$;

create or replace function public.rpc_update_store(p_store_id uuid, p_store_code text, p_name text, p_address text, p_latitude numeric, p_longitude numeric, p_radius_m integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare st public.stores%rowtype;
begin
  select * into st from public.stores s where s.id = p_store_id for update;
  if not found or not app.manages_area(st.area_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  if st.status <> 'active' then raise exception 'branch is not active' using errcode = '22023'; end if;
  update public.stores set store_code = p_store_code, name = p_name, address = nullif(btrim(p_address), ''), latitude = p_latitude, longitude = p_longitude, radius_m = p_radius_m
   where id = p_store_id;
  perform app_private.write_audit('store.update', 'store', p_store_id::text, jsonb_build_object('store_code_from', st.store_code, 'store_code_to', p_store_code));
  return jsonb_build_object('ok', true);
end $$;

-- Manager details are edited by a SEPARATE function that never touches public.stores (Store ID / branch Login ID is therefore unaffected by manager edits).
-- It changes only profiles.full_name and employees.staff_id of the CURRENT store manager. Authentication identity rows (app_private.store_login_identities / profile_login_identities,
-- auth_user_id, synthetic_email) and invitations are not touched. staff_id keeps its UNIQUE + format CHECK + login-namespace trigger (0010).
create or replace function public.rpc_update_store_manager(p_store_id uuid, p_manager_name text, p_manager_staff_id text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare st public.stores%rowtype; v_mgr uuid; v_emp uuid; v_old text;
begin
  select * into st from public.stores s where s.id = p_store_id;
  if not found or not app.manages_area(st.area_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  if st.status <> 'active' then raise exception 'branch is not active' using errcode = '22023'; end if;
  if char_length(btrim(coalesce(p_manager_name, ''))) not between 2 and 200 then raise exception 'invalid manager name' using errcode = '22023'; end if;
  select a.profile_id, a.employee_id into v_mgr, v_emp from public.store_manager_assignments a where a.store_id = p_store_id and a.ends_at is null limit 1;
  if v_mgr is null then raise exception 'no store manager assigned' using errcode = '22023'; end if;
  select e.staff_id::text into v_old from public.employees e where e.id = v_emp;
  update public.profiles set full_name = btrim(p_manager_name) where id = v_mgr;
  update public.employees set staff_id = btrim(p_manager_staff_id) where id = v_emp;
  perform app_private.write_audit('store.manager_update', 'store', p_store_id::text, jsonb_build_object('staff_id_from', v_old, 'staff_id_to', btrim(p_manager_staff_id)));
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.rpc_suspend_store(p_store_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare st public.stores%rowtype;
begin
  select * into st from public.stores s where s.id = p_store_id for update;
  if not app.is_master() or not found then raise exception 'forbidden' using errcode = '42501'; end if; -- HR (master) ONLY: area managers, store managers and employees are refused
  if st.status <> 'active' then return jsonb_build_object('ok', false, 'code', 'INVALID_STATE'); end if;
  update public.stores set status = 'suspended' where id = p_store_id;
  perform app_private.write_audit('store.suspend', 'store', p_store_id::text, jsonb_build_object('store_code', st.store_code));
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.rpc_create_area(text,text,text,text,text,text), public.rpc_update_area(uuid,text,text,text,text,text,numeric,numeric,text),
  public.rpc_create_store(text,text,numeric,numeric,integer,uuid,text,text), public.rpc_update_store(uuid,text,text,text,numeric,numeric,integer), public.rpc_update_store_manager(uuid,text,text),
  public.rpc_suspend_store(uuid) from public, anon;
grant execute on function public.rpc_create_area(text,text,text,text,text,text), public.rpc_update_area(uuid,text,text,text,text,text,numeric,numeric,text),
  public.rpc_create_store(text,text,numeric,numeric,integer,uuid,text,text), public.rpc_update_store(uuid,text,text,text,numeric,numeric,integer), public.rpc_update_store_manager(uuid,text,text),
  public.rpc_suspend_store(uuid) to authenticated;
