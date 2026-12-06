-- 0030: Notification preferences and push device tokens.
-- STATUS: PREPARED LOCALLY. NOT APPLIED. NOT EXECUTED (no Postgres in the authoring sandbox). REQUIRES YOUR EXPLICIT APPROVAL.
-- Evidence (static review): the repository has NO notification backend, NO push provider and NO device-token table; the only existing notification code is the unit-tested planner
--   src/utils/reminders.ts (local check-in / check-out reminders) and the uninstalled adapter integration-pending/reminders.expo.ts. Those reminders are the only existing optional category.
-- Design
--  * public.notification_preferences: one row per profile, readable only by its owner (RLS), written only through rpc_set_notification_preference. Missing row = defaults (reminders ON).
--  * Optional category (toggleable): attendance_reminders. Reserved MANDATORY categories (cannot be stored or disabled, always deliverable): security_alerts, account_notices.
--    (Names reserved for future senders; no mandatory notification exists in the repo yet. OWNER TO CONFIRM the category list.)
--  * svc_notification_targets(profile, category) is the ONLY supported way for a sender to obtain device tokens: it returns nothing when the user disabled that optional category.
--  * app_private.device_tokens: token bound to exactly one profile at a time. Registering a token that another profile holds MOVES it to the caller (account switching on a device) and is audited;
--    clients can only register / unregister tokens for THEIR OWN profile (derived from the JWT). At most 10 active tokens per profile (older ones are invalidated).
--  * Push provider is NOT determined by the repo (no expo-notifications / FCM code): tokens are stored provider-neutral. Delivery itself is BLOCKED (no provider, no sender).
-- Rollback: drop the functions and tables created here.

create table public.notification_preferences (
  profile_id uuid primary key references public.profiles(id),
  attendance_reminders boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table public.notification_preferences enable row level security;
revoke all on public.notification_preferences from public, anon, authenticated;
grant select on public.notification_preferences to authenticated;
create policy np_select_own on public.notification_preferences for select to authenticated using (profile_id = app.current_profile_id());

create or replace function public.rpc_get_notification_preferences() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'optional', jsonb_build_object('attendance_reminders', coalesce((select n.attendance_reminders from public.notification_preferences n where n.profile_id = app.current_profile_id()), true)),
    'mandatory', jsonb_build_array('security_alerts', 'account_notices')) $$;

create or replace function public.rpc_set_notification_preference(p_category text, p_enabled boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v_p uuid := app.current_profile_id();
begin
  if v_p is null then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_category is distinct from 'attendance_reminders' or p_enabled is null then raise exception 'unknown or mandatory category' using errcode = '22023'; end if;
  insert into public.notification_preferences(profile_id, attendance_reminders) values (v_p, p_enabled)
  on conflict (profile_id) do update set attendance_reminders = excluded.attendance_reminders, updated_at = now();
  perform app_private.write_audit('notification.preference_changed', 'profile', v_p::text, jsonb_build_object('category', p_category, 'enabled', p_enabled));
end $$;

create or replace function public.svc_notification_allowed(p_profile uuid, p_category text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case when p_category in ('security_alerts', 'account_notices') then true
              when p_category = 'attendance_reminders' then coalesce((select n.attendance_reminders from public.notification_preferences n where n.profile_id = p_profile), true)
              else false end $$;

create table app_private.device_tokens (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id),
  token text not null unique check (char_length(token) between 20 and 4096 and token !~ '\s'),
  platform text not null check (platform in ('android', 'ios')),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  invalidated_at timestamptz,
  invalid_reason text
);
create index device_tokens_profile_idx on app_private.device_tokens(profile_id) where invalidated_at is null;
alter table app_private.device_tokens enable row level security;
revoke all on app_private.device_tokens from public, anon, authenticated;

create or replace function public.rpc_register_device_token(p_token text, p_platform text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_p uuid := app.current_profile_id(); v_prev uuid;
begin
  if v_p is null or not exists (select 1 from public.profiles p where p.id = v_p and p.status = 'active') then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_token is null or char_length(p_token) not between 20 and 4096 or p_token ~ '\s' or p_platform not in ('android', 'ios') then raise exception 'invalid token' using errcode = '22023'; end if;
  select profile_id into v_prev from app_private.device_tokens where token = p_token;
  insert into app_private.device_tokens(profile_id, token, platform) values (v_p, p_token, p_platform)
  on conflict (token) do update set profile_id = excluded.profile_id, platform = excluded.platform, last_seen_at = now(), invalidated_at = null, invalid_reason = null;
  if v_prev is not null and v_prev <> v_p then
    perform app_private.write_audit('device_token.reassigned', 'profile', v_p::text, jsonb_build_object('from_profile', v_prev));
  end if;
  update app_private.device_tokens set invalidated_at = now(), invalid_reason = 'limit'
   where profile_id = v_p and invalidated_at is null and id not in (select id from app_private.device_tokens where profile_id = v_p and invalidated_at is null order by last_seen_at desc limit 10);
end $$;

create or replace function public.rpc_unregister_device_token(p_token text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- own tokens only; a token held by someone else is silently ignored (no existence oracle)
  update app_private.device_tokens set invalidated_at = now(), invalid_reason = 'logout' where token = p_token and profile_id = app.current_profile_id() and invalidated_at is null;
end $$;

create or replace function public.svc_invalidate_device_token(p_token text, p_reason text) returns void
language sql security definer set search_path = '' as $$
  update app_private.device_tokens set invalidated_at = now(), invalid_reason = left(coalesce(p_reason, 'rejected'), 100) where token = p_token and invalidated_at is null $$;

-- Delivery gate: tokens are returned only for an ACTIVE profile and only when the category is allowed for that user.
create or replace function public.svc_notification_targets(p_profile uuid, p_category text) returns table(token text, platform text)
language sql stable security definer set search_path = '' as $$
  select t.token, t.platform from app_private.device_tokens t
  join public.profiles p on p.id = t.profile_id and p.status = 'active'
  where t.profile_id = p_profile and t.invalidated_at is null and public.svc_notification_allowed(p_profile, p_category) $$;

revoke all on function public.rpc_get_notification_preferences(), public.rpc_set_notification_preference(text, boolean), public.rpc_register_device_token(text, text), public.rpc_unregister_device_token(text) from public, anon;
grant execute on function public.rpc_get_notification_preferences(), public.rpc_set_notification_preference(text, boolean), public.rpc_register_device_token(text, text), public.rpc_unregister_device_token(text) to authenticated;
revoke all on function public.svc_notification_allowed(uuid, text), public.svc_invalidate_device_token(text, text), public.svc_notification_targets(uuid, text) from public, anon, authenticated;
grant execute on function public.svc_notification_allowed(uuid, text), public.svc_invalidate_device_token(text, text), public.svc_notification_targets(uuid, text) to service_role;
