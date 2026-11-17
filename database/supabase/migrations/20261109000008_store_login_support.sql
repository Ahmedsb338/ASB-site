-- 0008: Store ID login support (rate limiting, server-side identity resolution, audit wrapper). service_role only.
create table app_private.rate_limits (
  key text primary key, window_start timestamptz not null, hits integer not null check (hits >= 0));
alter table app_private.rate_limits enable row level security;
revoke all on app_private.rate_limits from public, anon, authenticated;

create or replace function app_private.rate_limit_hit(p_key text, p_limit integer, p_window_seconds integer)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_hits integer;
begin
  insert into app_private.rate_limits as rl (key, window_start, hits) values (p_key, now(), 1)
  on conflict (key) do update set
    window_start = case when rl.window_start < now() - make_interval(secs => p_window_seconds) then now() else rl.window_start end,
    hits         = case when rl.window_start < now() - make_interval(secs => p_window_seconds) then 1 else rl.hits + 1 end
  returning rl.hits into v_hits;
  return v_hits <= p_limit;
end $$;

create or replace function public.svc_rate_limit_hit(p_key text, p_limit integer, p_window_seconds integer)
returns boolean language sql security definer set search_path = '' as $$
  select app_private.rate_limit_hit(p_key, p_limit, p_window_seconds) $$;

-- NOTE: with search_path = '' the citext '=' operator is not visible and comparison silently becomes case-sensitive text.
-- Always compare lower(x::text) explicitly inside SECURITY DEFINER functions.
create or replace function public.svc_resolve_store_login(p_store_code text)
returns text language sql stable security definer set search_path = '' as $$
  select i.synthetic_email
  from app_private.store_login_identities i
  join public.stores s on s.id = i.store_id
  join public.profiles p on p.id = i.profile_id
  where lower(s.store_code::text) = lower(btrim(p_store_code))
    and i.revoked_at is null and s.status = 'active' and p.status = 'active'
$$;

create or replace function public.svc_audit_event(p_action text, p_entity_type text, p_entity_id text, p_details jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = '' as $$
  select app_private.write_audit(p_action, p_entity_type, p_entity_id, p_details) $$;

revoke all on function app_private.rate_limit_hit(text,integer,integer) from public, anon, authenticated;
revoke all on function public.svc_rate_limit_hit(text,integer,integer), public.svc_resolve_store_login(text),
  public.svc_audit_event(text,text,text,jsonb) from public, anon, authenticated;
grant execute on function public.svc_rate_limit_hit(text,integer,integer), public.svc_resolve_store_login(text),
  public.svc_audit_event(text,text,text,jsonb) to service_role;
