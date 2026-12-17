-- =====================================================================
-- ParkSmart Nagpur - bootstrap_admin.sql
-- Secure initial-admin procedure (run ONCE, in the Supabase SQL editor).
--
-- 1. Register normally through the app with the email that should become
--    the first administrator, and confirm the email address.
-- 2. Replace the placeholder below with that email and run this script.
--
-- Why this is safe:
--   * public sign-up can only ever create 'driver' or 'contributor';
--   * the role-protection trigger allows a direct role change only when no
--     end-user JWT is present (SQL editor / migrations), so this cannot be
--     replayed from the browser;
--   * the script refuses unconfirmed emails and refuses to run if an admin
--     already exists (further admins are promoted in-app, with audit logs).
-- =====================================================================

do $$
declare
  v_email text := 'REPLACE_WITH_ADMIN_EMAIL';
  v_id    uuid;
begin
  if v_email = 'REPLACE_WITH_ADMIN_EMAIL' then
    raise exception 'Edit v_email first.';
  end if;
  if exists (select 1 from public.profiles where role = 'admin') then
    raise exception 'An admin already exists. Promote additional admins from Admin -> Users.';
  end if;

  select id into v_id from auth.users where lower(email) = lower(v_email) and email_confirmed_at is not null;
  if v_id is null then
    raise exception 'No confirmed user with that email.';
  end if;

  update public.profiles set role = 'admin' where id = v_id;
  insert into public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, metadata)
  values (null, 'operator', 'user.role_changed', 'profile', v_id::text,
          jsonb_build_object('to', 'admin', 'reason', 'initial admin bootstrap'));
end $$;
