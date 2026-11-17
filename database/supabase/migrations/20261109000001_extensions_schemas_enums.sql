-- 0001: extensions, private schemas, enums. Single-company model (no company_id columns).
create extension if not exists pgcrypto   with schema extensions;
create extension if not exists citext     with schema extensions;
create extension if not exists btree_gist with schema extensions;

create schema if not exists app;          -- RLS/authorization helpers (callable by authenticated, read-only helpers)
create schema if not exists app_private;  -- privileged internals; never granted to API roles
revoke all on schema app, app_private from public, anon, authenticated;
grant usage on schema app to authenticated;   -- required so RLS policies can call app.* helpers

create type public.app_role       as enum ('master','area_manager','store_manager','employee');
create type public.record_status  as enum ('active','inactive','suspended');
create type public.profile_status as enum ('invited','active','suspended','deactivated');

create or replace function app_private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
revoke all on function app_private.touch_updated_at() from public;
