-- =====================================================================
-- ParkSmart Nagpur - demo_accounts.sql          *** DEMO DATA ONLY ***
--
-- Run in the Supabase SQL editor AFTER you have created these four users
-- through the app's Register page (or Authentication -> Users -> Add user,
-- with "Auto confirm" ticked). Choose your OWN strong passwords; no password
-- is stored in this repository.
--
--   driver.demo@parksmart.test       (register as Driver)
--   contributor.demo@parksmart.test  (register as Contributor)
--   partner.demo@parksmart.test      (register as Driver - promoted below)
--   admin.demo@parksmart.test        (register as Driver - promoted below)
--
-- The SQL editor runs without an end-user JWT (auth.uid() is null), which is
-- the only context where the role-protection trigger allows a direct role
-- change. Never run this in production.
-- =====================================================================

do $$
declare
  v_driver      uuid := (select id from auth.users where email = 'driver.demo@parksmart.test');
  v_contributor uuid := (select id from auth.users where email = 'contributor.demo@parksmart.test');
  v_partner     uuid := (select id from auth.users where email = 'partner.demo@parksmart.test');
  v_admin       uuid := (select id from auth.users where email = 'admin.demo@parksmart.test');
begin
  if v_driver is null or v_contributor is null or v_partner is null or v_admin is null then
    raise exception 'Create all four demo users first (see header of this file).';
  end if;

  update public.profiles set role = 'driver',      full_name = 'Demo Driver'      where id = v_driver;
  update public.profiles set role = 'contributor', full_name = 'Demo Contributor' where id = v_contributor;
  update public.profiles set role = 'partner',     full_name = 'Demo Lane Partner' where id = v_partner;
  update public.profiles set role = 'admin',       full_name = 'Demo Admin'       where id = v_admin;

  -- Partner is assigned to two demo lanes (approved claim) and has one pending claim.
  update public.parking_zones set partner_id = v_partner
  where id in ('a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000006');

  insert into public.partner_claims (partner_id, zone_id, shop_name, contact_phone, relationship, message, status, decided_by, decided_at, is_demo)
  values
    (v_partner, 'a0000000-0000-4000-8000-000000000001', 'Demo Mobile Store', '9876500001', 'owner',
     'Demo claim: my shop faces this lane.', 'approved', v_admin, now() - interval '3 days', true),
    (v_partner, 'a0000000-0000-4000-8000-000000000006', 'Demo Stationery', '9876500001', 'manager',
     'Demo claim: I manage the shop at the lane entrance.', 'approved', v_admin, now() - interval '2 days', true),
    (v_partner, 'a0000000-0000-4000-8000-000000000009', 'Demo Tea Stall', '9876500001', 'owner',
     'Demo claim awaiting review.', 'pending', null, null, true)
  on conflict do nothing;

  -- Pending demo submissions belong to the demo contributor.
  update public.zone_submissions set contributor_id = v_contributor where is_demo;

  -- Sample closed parking sessions for the demo driver (history).
  insert into public.parking_sessions (driver_id, zone_id, vehicle_type, via_qr, checked_in_at, checked_out_at, is_demo)
  values
    (v_driver, 'a0000000-0000-4000-8000-000000000001', '2w', true,  now() - interval '3 days 2 hours', now() - interval '3 days 1 hour', true),
    (v_driver, 'a0000000-0000-4000-8000-000000000004', '2w', false, now() - interval '2 days 5 hours', now() - interval '2 days 3 hours', true),
    (v_driver, 'a0000000-0000-4000-8000-000000000008', '4w', true,  now() - interval '1 day 4 hours',  now() - interval '1 day 2 hours', true);

  insert into public.favourites (user_id, zone_id)
  values (v_driver, 'a0000000-0000-4000-8000-000000000001'), (v_driver, 'a0000000-0000-4000-8000-000000000007')
  on conflict do nothing;

  update public.complaints set reporter_id = v_driver where is_demo and reporter_id is null;
end $$;

-- Re-attribute demo partner reports to the demo partner account.
update public.parking_reports r
set reporter_id = (select id from auth.users where email = 'partner.demo@parksmart.test')
where r.is_demo and r.source = 'partner'
  and r.zone_id in ('a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000006');
