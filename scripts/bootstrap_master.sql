-- ONE-TIME Master provisioning. Run as database admin (postgres) ONLY. Never expose to the mobile app.
-- 1) Supabase Dashboard -> Authentication -> Users -> Create User (tick "Auto Confirm User").
-- 2) Copy the user's UUID (NOT the email). 3) Run:
--    psql "$SUPABASE_DB_URL" -v auth_user_id='<UUID>' -v full_name='<Full Name>' -f scripts/bootstrap_master.sql
begin;
select app_private.bootstrap_master(:'auth_user_id'::uuid, :'full_name');
select p.id, p.email, r.role from public.profiles p join public.role_assignments r on r.profile_id = p.id
 where p.auth_user_id = :'auth_user_id'::uuid and r.revoked_at is null;   -- verification
commit;
