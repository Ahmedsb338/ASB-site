-- 0018: let a signed-in user edit ONLY their own display name and phone.
-- STATUS: PREPARED LOCALLY. NOT APPLIED. NOT EXECUTED (no Postgres available in the authoring sandbox).
-- Never writable through this function: role/assignments, status, email, full_name (legal name), auth link, language (the app keeps language locally).
-- Validation mirrors the table CHECK constraints (display_name 1-100 chars, phone ^\+?[0-9]{7,15}$). Audited. Profile photo upload is NOT implemented:
-- no secure storage path for personal photos exists (only the company-branding bucket), so it needs a separate owner decision.
-- Rollback: drop function public.rpc_update_my_profile(text, text);
create or replace function public.rpc_update_my_profile(p_display_name text, p_phone text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := app.current_profile_id(); v_name text := nullif(btrim(p_display_name), ''); v_phone text := nullif(btrim(p_phone), '');
begin
  if v_me is null then raise exception 'forbidden' using errcode = '42501'; end if;
  if v_name is not null and char_length(v_name) > 100 then raise exception 'invalid display name' using errcode = '22023'; end if;
  if v_phone is not null and v_phone !~ '^\+?[0-9]{7,15}$' then raise exception 'invalid phone' using errcode = '22023'; end if;
  update public.profiles set display_name = v_name, phone = v_phone, updated_at = now() where id = v_me;
  perform app_private.write_audit('profile.update', 'profile', v_me::text, jsonb_build_object('fields', jsonb_build_array('display_name', 'phone')));
end $$;
revoke all on function public.rpc_update_my_profile(text, text) from public, anon;
grant execute on function public.rpc_update_my_profile(text, text) to authenticated;
