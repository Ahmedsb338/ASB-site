-- 0007: company branding RPCs, employee-safe my_store RPC (no coordinates), branding storage bucket + policies.
create or replace function public.rpc_set_company_profile(p_name text, p_name_ar text default null, p_logo_path text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_master() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_logo_path is not null and p_logo_path !~ '^company/[A-Za-z0-9_-]{1,64}\.(png|jpg|jpeg|webp)$' then
    raise exception 'invalid logo path' using errcode = '22023'; end if;
  insert into public.company_profile(id, name, name_ar, logo_path) values (true, p_name, p_name_ar, p_logo_path)
  on conflict (id) do update set name = excluded.name, name_ar = excluded.name_ar,
     logo_path = coalesce(excluded.logo_path, public.company_profile.logo_path);
  perform app_private.write_audit('company.update', 'company_profile', 'singleton',
     jsonb_build_object('name', p_name, 'logo_changed', p_logo_path is not null));
end $$;

create or replace function public.rpc_public_branding() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((select jsonb_build_object('name', c.name, 'name_ar', c.name_ar, 'logo_path', c.logo_path)
                   from public.company_profile c), '{}'::jsonb)
$$;

create or replace function public.rpc_my_store() returns table(store_id uuid, store_code text, store_name text, store_name_ar text, area_name text, staff_id text)
language sql stable security definer set search_path = '' as $$
  select s.id, s.store_code::text, s.name, s.name_ar, a.name, e.staff_id::text
  from public.employees e
  join public.stores s on s.id = e.store_id
  join public.areas a on a.id = s.area_id
  where e.profile_id = app.current_profile_id() and e.status = 'active'
$$;

revoke all on function public.rpc_set_company_profile(text,text,text), public.rpc_public_branding(), public.rpc_my_store() from public, anon;
grant execute on function public.rpc_set_company_profile(text,text,text), public.rpc_my_store() to authenticated;
grant execute on function public.rpc_public_branding() to anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('company-branding', 'company-branding', true, 2097152, array['image/png','image/jpeg','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 2097152, allowed_mime_types = array['image/png','image/jpeg','image/webp'];

create policy branding_master_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'company-branding' and app.is_master() and name like 'company/%');
create policy branding_master_update on storage.objects for update to authenticated
  using (bucket_id = 'company-branding' and app.is_master()) with check (bucket_id = 'company-branding' and app.is_master() and name like 'company/%');
create policy branding_master_delete on storage.objects for delete to authenticated
  using (bucket_id = 'company-branding' and app.is_master());
