-- 0002: company, areas, stores, profiles, employees, role assignments, manager assignments.
-- Identifier separation: profiles.auth_user_id (Supabase Auth) != areas.code != stores.store_code (Store ID / Login ID)
-- != employees.staff_id (personal Staff ID, also used by Store Managers for their OWN attendance).

create table public.company_profile (
  id          boolean primary key default true check (id),      -- singleton: exactly one company row
  name        text not null check (char_length(btrim(name)) between 2 and 200),
  name_ar     text check (name_ar is null or char_length(btrim(name_ar)) between 2 and 200),
  logo_path   text,                                              -- private storage path; never replaces product logo
  timezone    text not null default 'Africa/Cairo' check (timezone = 'Africa/Cairo'),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.profiles (
  id            uuid primary key default gen_random_uuid(),
  auth_user_id  uuid unique references auth.users(id) on delete restrict,
  full_name     text not null check (char_length(btrim(full_name)) between 2 and 200),
  display_name  text check (display_name is null or char_length(btrim(display_name)) between 1 and 100),
  email         extensions.citext not null unique,
  phone         text check (phone is null or phone ~ '^\+?[0-9]{7,15}$'),
  language      text not null default 'ar' check (language in ('ar','en')),
  status        public.profile_status not null default 'invited',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table public.areas (
  id           uuid primary key default gen_random_uuid(),
  code         extensions.citext not null unique check (code::text ~ '^[A-Za-z0-9_-]{2,32}$'),
  name         text not null check (char_length(btrim(name)) between 2 and 150),
  name_ar      text,
  description  text,
  status       public.record_status not null default 'active',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table public.stores (
  id          uuid primary key default gen_random_uuid(),
  store_code  extensions.citext not null unique check (store_code::text ~ '^[A-Za-z0-9_-]{3,32}$'), -- Store ID / Login ID
  name        text not null check (char_length(btrim(name)) between 2 and 150),
  name_ar     text,
  area_id     uuid not null references public.areas(id),
  latitude    numeric(9,6) not null check (latitude  between -90  and 90),
  longitude   numeric(9,6) not null check (longitude between -180 and 180),
  radius_m    integer      not null check (radius_m between 20 and 2000),
  status      public.record_status not null default 'active',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index stores_area_idx on public.stores(area_id);

create table public.employees (
  id          uuid primary key default gen_random_uuid(),
  profile_id  uuid not null unique references public.profiles(id),
  staff_id    extensions.citext not null unique check (staff_id::text ~ '^[A-Za-z0-9_-]{1,32}$'),
  store_id    uuid not null references public.stores(id),
  status      public.record_status not null default 'active',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index employees_store_idx on public.employees(store_id) where status = 'active';

create table public.role_assignments (
  id          uuid primary key default gen_random_uuid(),
  profile_id  uuid not null references public.profiles(id),
  role        public.app_role not null,
  area_id     uuid references public.areas(id),
  store_id    uuid references public.stores(id),
  granted_at  timestamptz not null default now(),
  revoked_at  timestamptz,
  check ( (role = 'master'        and area_id is null     and store_id is null)
       or (role = 'area_manager'  and area_id is not null and store_id is null)
       or (role = 'store_manager' and store_id is not null and area_id is null)
       or (role = 'employee'      and area_id is null     and store_id is null) )
);
-- Exactly one active Master; one active Store Manager role per store; no duplicate active grants.
create unique index role_single_active_master on public.role_assignments ((role)) where role = 'master' and revoked_at is null;
create unique index role_single_store_manager on public.role_assignments (store_id) where role = 'store_manager' and revoked_at is null;
create unique index role_no_duplicate_active on public.role_assignments
  (profile_id, role, coalesce(area_id, '00000000-0000-0000-0000-000000000000'::uuid), coalesce(store_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where revoked_at is null;
create index role_assign_profile_idx on public.role_assignments(profile_id) where revoked_at is null;

-- Manager assignment history. employee_id = the manager's PERSONAL employee record (personal Staff ID).
create table public.store_manager_assignments (
  id           uuid primary key default gen_random_uuid(),
  store_id     uuid not null references public.stores(id),
  profile_id   uuid not null references public.profiles(id),
  employee_id  uuid not null references public.employees(id),
  starts_at    timestamptz not null default now(),
  ends_at      timestamptz,
  ended_reason text,
  created_at   timestamptz not null default now(),
  check (ends_at is null or ends_at > starts_at),
  exclude using gist (store_id with =, tstzrange(starts_at, coalesce(ends_at, 'infinity'::timestamptz), '[)') with &&)
);

-- Store ID login resolution (server-side only; never granted to API roles). See documentation/STORE_ID_LOGIN_DESIGN.md
create table app_private.store_login_identities (
  id              uuid primary key default gen_random_uuid(),
  store_id        uuid not null references public.stores(id),
  profile_id      uuid not null references public.profiles(id),
  auth_user_id    uuid not null unique references auth.users(id) on delete restrict,
  synthetic_email text not null unique,
  created_at      timestamptz not null default now(),
  revoked_at      timestamptz
);
create unique index store_login_one_active on app_private.store_login_identities(store_id) where revoked_at is null;

do $$ declare t text; begin
  foreach t in array array['company_profile','profiles','areas','stores','employees'] loop
    execute format('create trigger trg_%1$s_touch before update on public.%1$s for each row execute function app_private.touch_updated_at()', t);
  end loop;
end $$;
