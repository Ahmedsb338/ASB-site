-- 0031: Passkey revocation hardening (same signature as 0012; no WebAuthn / RP ID / challenge logic is touched).
-- STATUS: PREPARED LOCALLY. NOT APPLIED. NOT EXECUTED. REQUIRES YOUR EXPLICIT APPROVAL.
-- Change to rpc_revoke_my_passkey: (a) refuses callers without a profile (42501); (b) raises 22023 when the credential is not the caller's ACTIVE credential (unknown, someone else's, or already revoked)
-- instead of silently succeeding; (c) writes the audit event only when a credential was really revoked. Revocation stays own-credentials-only; revoked credentials are already excluded from
-- svc_list_passkeys / svc_get_passkey / svc_get_passkey_for_login, so they can no longer authenticate. Credentials are never deleted.
-- Rollback: re-create the function from 0012.
create or replace function public.rpc_revoke_my_passkey(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_p uuid := app.current_profile_id(); n int;
begin
  if v_p is null then raise exception 'forbidden' using errcode = '42501'; end if;
  update app_private.passkey_credentials set revoked_at = now() where id = p_id and profile_id = v_p and revoked_at is null;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'passkey not found' using errcode = '22023'; end if;
  perform app_private.write_audit('passkey.revoked', 'profile', v_p::text, jsonb_build_object('credential', p_id));
end $$;
