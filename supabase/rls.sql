-- =====================================================================
-- ParkSmart Nagpur - rls.sql
-- Row Level Security + table/column privileges. Run AFTER functions.sql.
--
-- Principles
--   * RLS is enabled on EVERY application table.
--   * All default privileges for anon/authenticated are revoked first, then
--     only the minimum table/column privileges are granted back.
--   * Every write of a protected record goes through a SECURITY DEFINER RPC
--     in functions.sql (rate limits, state transitions, audit logging).
--     Direct INSERT/UPDATE/DELETE from the browser is only allowed for
--     favourites, notification read-state and the caller's own profile fields.
-- =====================================================================

do $$
declare t text;
begin
  foreach t in array array[
    'profiles', 'parking_zones', 'parking_reports', 'parking_sessions', 'zone_submissions',
    'zone_qr_codes', 'favourites', 'complaints', 'partner_claims', 'search_events',
    'audit_logs', 'notifications']
  loop
    -- ENABLE (not FORCE): the table owner, which owns the trusted SECURITY DEFINER
    -- functions, must still be able to write; API roles are always subject to RLS.
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from anon, authenticated', t);
  end loop;
end $$;

-- Drop existing policies so this file can be re-run safely.
do $$
declare r record;
begin
  for r in select policyname, tablename from pg_policies where schemaname = 'public' loop
    execute format('drop policy if exists %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- profiles: own row (+ admins). Users may edit only harmless columns;
-- role / is_disabled are additionally protected by a trigger.
-- ---------------------------------------------------------------------
grant select on public.profiles to authenticated;
grant update (full_name, phone, preferred_vehicle, preferred_language) on public.profiles to authenticated;

create policy profiles_select_own on public.profiles
  for select to authenticated
  using (id = auth.uid() or private.is_admin());

create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = auth.uid() and private.is_active_user())
  with check (id = auth.uid());

-- ---------------------------------------------------------------------
-- parking_zones: public read of APPROVED + ACTIVE zones only.
-- Internal columns (partner_id, verified_by, submission_id) are not granted;
-- partners and admins use dedicated RPCs. No direct writes.
-- ---------------------------------------------------------------------
grant select (id, name, area, latitude, longitude, capacity_2w, capacity_4w, allowed_from, allowed_to,
              restrictions, road_notes, photo_url, verification_status, verified_at, has_partner,
              is_active, closed_until, closure_reason, last_report_at, is_demo, created_at, updated_at)
  on public.parking_zones to anon, authenticated;

create policy zones_public_read on public.parking_zones
  for select to anon, authenticated
  using (verification_status = 'approved' and is_active);

create policy zones_admin_read on public.parking_zones
  for select to authenticated
  using (private.is_admin());

create policy zones_partner_read on public.parking_zones
  for select to authenticated
  using (partner_id = auth.uid() and private.is_active_user());

-- ---------------------------------------------------------------------
-- parking_reports: inserted only via report_availability() (anti-spam).
-- Readers: the reporter, the zone's partner, admins. Never editable.
-- ---------------------------------------------------------------------
grant select (id, zone_id, reporter_id, status, source, note, is_demo, created_at, expires_at)
  on public.parking_reports to authenticated;

create policy reports_read_own on public.parking_reports
  for select to authenticated
  using (reporter_id = auth.uid());

create policy reports_read_partner on public.parking_reports
  for select to authenticated
  using (private.is_zone_partner(zone_id));

create policy reports_read_admin on public.parking_reports
  for select to authenticated
  using (private.is_admin());

-- ---------------------------------------------------------------------
-- parking_sessions: owner + admin read. Writes only via check_in()/check_out().
-- ---------------------------------------------------------------------
grant select on public.parking_sessions to authenticated;

create policy sessions_read_own on public.parking_sessions
  for select to authenticated
  using (driver_id = auth.uid());

create policy sessions_read_admin on public.parking_sessions
  for select to authenticated
  using (private.is_admin());

-- ---------------------------------------------------------------------
-- zone_submissions: contributor sees own, admin sees all.
-- Writes only via submit_zone()/update_submission()/withdraw_submission()/admin RPCs.
-- ---------------------------------------------------------------------
grant select on public.zone_submissions to authenticated;

create policy submissions_read_own on public.zone_submissions
  for select to authenticated
  using (contributor_id = auth.uid());

create policy submissions_read_admin on public.zone_submissions
  for select to authenticated
  using (private.is_admin());

-- ---------------------------------------------------------------------
-- zone_qr_codes: NO privileges for API roles. Hashes are never readable;
-- admins use admin_qr_overview() / admin_generate_qr().
-- (RLS enabled with no policies = deny all.)
-- ---------------------------------------------------------------------

-- ---------------------------------------------------------------------
-- favourites: fully owned by the user.
-- ---------------------------------------------------------------------
grant select, delete on public.favourites to authenticated;
grant insert (user_id, zone_id) on public.favourites to authenticated;

create policy favourites_select_own on public.favourites
  for select to authenticated
  using (user_id = auth.uid());

create policy favourites_insert_own on public.favourites
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and private.is_active_user()
    and exists (select 1 from public.parking_zones z where z.id = zone_id and z.verification_status = 'approved' and z.is_active)
  );

create policy favourites_delete_own on public.favourites
  for delete to authenticated
  using (user_id = auth.uid());

-- ---------------------------------------------------------------------
-- complaints: reporter + admin; a zone partner sees complaints about
-- their lane except partner-conduct complaints. Writes via RPC only.
-- ---------------------------------------------------------------------
grant select (id, reporter_id, zone_id, category, description, status, resolution_note, resolved_at,
              is_demo, created_at, updated_at)
  on public.complaints to authenticated;

create policy complaints_read_own on public.complaints
  for select to authenticated
  using (reporter_id = auth.uid());

create policy complaints_read_admin on public.complaints
  for select to authenticated
  using (private.is_admin());

create policy complaints_read_partner on public.complaints
  for select to authenticated
  using (zone_id is not null and category <> 'partner_conduct' and private.is_zone_partner(zone_id));

-- ---------------------------------------------------------------------
-- partner_claims: claimant + admin. Writes via RPC only.
-- ---------------------------------------------------------------------
grant select on public.partner_claims to authenticated;

create policy claims_read_own on public.partner_claims
  for select to authenticated
  using (partner_id = auth.uid());

create policy claims_read_admin on public.partner_claims
  for select to authenticated
  using (private.is_admin());

-- ---------------------------------------------------------------------
-- search_events: write via log_search_event(); admins read aggregates.
-- ---------------------------------------------------------------------
grant select on public.search_events to authenticated;

create policy search_events_admin_read on public.search_events
  for select to authenticated
  using (private.is_admin());

-- ---------------------------------------------------------------------
-- audit_logs: admins read; nobody writes directly (trusted functions only);
-- update/delete additionally blocked by trigger.
-- ---------------------------------------------------------------------
grant select on public.audit_logs to authenticated;

create policy audit_logs_admin_read on public.audit_logs
  for select to authenticated
  using (private.is_admin());

-- ---------------------------------------------------------------------
-- notifications: owner reads, marks read, deletes.
-- ---------------------------------------------------------------------
grant select, delete on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

create policy notifications_select_own on public.notifications
  for select to authenticated
  using (user_id = auth.uid());

create policy notifications_update_own on public.notifications
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy notifications_delete_own on public.notifications
  for delete to authenticated
  using (user_id = auth.uid());

-- ---------------------------------------------------------------------
-- Sequences: none are used by API roles (UUID keys / identity in RPCs).
-- ---------------------------------------------------------------------
revoke all on all sequences in schema public from anon, authenticated;

-- ---------------------------------------------------------------------
-- Realtime: zone rows (public, RLS-filtered) and own notifications.
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.parking_zones;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.notifications;
    exception when duplicate_object then null;
    end;
  end if;
end $$;
