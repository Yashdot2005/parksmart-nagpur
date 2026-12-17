-- =====================================================================
-- ParkSmart Nagpur - seed.sql            *** DEMO DATA ONLY ***
--
-- Every row below is fictional demonstration data (is_demo = true).
-- These are plausible-looking side lanes for UI testing. They are NOT
-- officially verified, real-world legal parking locations and must never be
-- presented as such. Remove them before a real launch:
--     delete from public.parking_zones where is_demo;  (cascades reports/QR)
--     delete from public.zone_submissions where is_demo;
--
-- This file contains NO user accounts and NO passwords. Demo accounts are
-- created through normal sign-up, then supabase/demo_accounts.sql assigns
-- their roles (see docs/SETUP_GUIDE.md).
-- Run AFTER storage.sql.
-- =====================================================================

-- 12 demo side-lane records: 9 approved zones, 2 pending submissions, 1 rejected submission.

insert into public.parking_zones
  (id, name, area, latitude, longitude, capacity_2w, capacity_4w, allowed_from, allowed_to,
   restrictions, road_notes, photo_url, verification_status, verified_at, is_active, is_demo)
values
  ('a0000000-0000-4000-8000-000000000001', 'Modi No. 3 Side Lane', 'Sitabuldi', 21.144600, 79.086800, 40, 0, '10:00', '21:00',
   'Two-wheelers only. Keep shop entrances clear.', 'Narrow lane, one-way towards main road.', '/images/demo-lane-1.svg', 'approved', now(), true, true),
  ('a0000000-0000-4000-8000-000000000002', 'Munje Chowk Back Lane', 'Sitabuldi', 21.146200, 79.085100, 30, 6, '09:00', '22:00',
   'Cars parallel-park on the left side only.', 'Busy during evening market hours.', '/images/demo-lane-2.svg', 'approved', now(), true, true),
  ('a0000000-0000-4000-8000-000000000003', 'Variety Square Service Lane', 'Sitabuldi', 21.143100, 79.089400, 25, 8, null, null,
   'Do not block the service gate.', 'Paved, well lit.', '/images/demo-lane-3.svg', 'approved', now(), true, true),
  ('a0000000-0000-4000-8000-000000000004', 'Trikoni Park Inner Lane', 'Dharampeth', 21.139200, 79.070200, 35, 10, '08:00', '20:00',
   'No parking in front of the park gate.', 'Residential lane, keep noise low.', '/images/demo-lane-1.svg', 'approved', now(), true, true),
  ('a0000000-0000-4000-8000-000000000005', 'Shankar Nagar Night Lane', 'Dharampeth', 21.136500, 79.065100, 20, 12, '22:00', '07:00',
   'Overnight parking only. Vehicles must leave by 7 AM.', 'Shops use this lane during the day.', '/images/demo-lane-2.svg', 'approved', now(), true, true),
  ('a0000000-0000-4000-8000-000000000006', 'Law College Square Lane', 'Dharampeth', 21.141800, 79.061800, 18, 4, '10:00', '18:00',
   'Weekday office hours only.', 'Uneven surface near the drain.', '/images/demo-lane-3.svg', 'approved', now(), true, true),
  ('a0000000-0000-4000-8000-000000000007', 'Mangalwari Bazaar Lane', 'Sadar', 21.159500, 79.081100, 50, 0, '10:00', '22:00',
   'Two-wheelers only. Market lane.', 'Very busy on Tuesdays.', '/images/demo-lane-1.svg', 'approved', now(), true, true),
  ('a0000000-0000-4000-8000-000000000008', 'Residency Road Side Lane', 'Sadar', 21.162100, 79.077200, 15, 15, null, null,
   'Keep two metres clear for emergency access.', 'Wide lane with tree cover.', '/images/demo-lane-2.svg', 'approved', now(), true, true),
  ('a0000000-0000-4000-8000-000000000009', 'Gittikhadan Link Lane', 'Sadar', 21.157800, 79.074800, 22, 5, '07:00', '23:00',
   'No parking on the curve.', 'Connects to the main road; watch for turning traffic.', '/images/demo-lane-3.svg', 'approved', now(), true, true)
on conflict (id) do nothing;

insert into public.zone_submissions
  (id, contributor_id, lane_name, area, latitude, longitude, capacity_2w, capacity_4w,
   restrictions, road_notes, observations, photo_paths, status, rejection_reason, is_demo, created_at)
values
  ('b0000000-0000-4000-8000-000000000001', null, 'Jhansi Rani Square Gali', 'Sitabuldi', 21.147500, 79.083200, 20, 0,
   'Shopkeepers say two-wheelers are tolerated after 11 AM.', 'Lane is 4 m wide.', 'Usually half empty in the afternoon.',
   array['demo/b0000000-0000-4000-8000-000000000001.jpg'], 'pending', null, true, now() - interval '2 days'),
  ('b0000000-0000-4000-8000-000000000002', null, 'Ram Nagar Cross Lane', 'Dharampeth', 21.134800, 79.060400, 15, 6,
   null, 'Residential, quiet.', 'Residents park on one side only.',
   array['demo/b0000000-0000-4000-8000-000000000002.jpg'], 'pending', null, true, now() - interval '5 hours'),
  ('b0000000-0000-4000-8000-000000000003', null, 'Kasturchand Park Edge', 'Sadar', 21.158600, 79.085500, 30, 10,
   null, 'Next to the junction.', 'Looks empty most of the day.',
   array['demo/b0000000-0000-4000-8000-000000000003.jpg'], 'rejected',
   'Demo: this stretch is a no-parking zone near the junction, so it cannot be approved.', true, now() - interval '6 days')
on conflict (id) do nothing;

update public.zone_submissions
set reviewed_at = now() - interval '5 days'
where id = 'b0000000-0000-4000-8000-000000000003' and reviewed_at is null;

-- Sample complaints (anonymous demo reporters)
insert into public.complaints (id, reporter_id, zone_id, category, description, status, is_demo, created_at)
values
  ('c0000000-0000-4000-8000-000000000001', null, 'a0000000-0000-4000-8000-000000000002', 'wrong_info',
   'Demo complaint: lane was marked available but was completely full.', 'open', true, now() - interval '3 hours'),
  ('c0000000-0000-4000-8000-000000000002', null, 'a0000000-0000-4000-8000-000000000007', 'blocked_lane',
   'Demo complaint: a delivery van blocked the lane entrance for an hour.', 'in_review', true, now() - interval '1 day'),
  ('c0000000-0000-4000-8000-000000000003', null, null, 'app_issue',
   'Demo complaint: the map took long to load on a slow connection.', 'open', true, now() - interval '2 days')
on conflict (id) do nothing;

-- ---------------------------------------------------------------------
-- Demo availability reports with varied ages (~30 rows). Because reports
-- expire after 30 minutes, re-run this any time to refresh the demo:
--     select private.refresh_demo_reports();
-- ---------------------------------------------------------------------
create or replace function private.refresh_demo_reports()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  delete from public.parking_reports where is_demo;
  insert into public.parking_reports (zone_id, reporter_id, status, source, note, is_demo, created_at, expires_at)
  select z.zone_id::uuid, null, z.status::public.availability_status, z.source::public.report_source, null, true,
         now() - make_interval(mins => z.age_min),
         now() - make_interval(mins => z.age_min) + interval '30 minutes'
  from (values
    ('a0000000-0000-4000-8000-000000000001', 'available', 'driver', 3),
    ('a0000000-0000-4000-8000-000000000001', 'available', 'partner', 6),
    ('a0000000-0000-4000-8000-000000000001', 'available', 'driver', 12),
    ('a0000000-0000-4000-8000-000000000001', 'limited', 'driver', 50),
    ('a0000000-0000-4000-8000-000000000002', 'limited', 'driver', 8),
    ('a0000000-0000-4000-8000-000000000002', 'full', 'driver', 14),
    ('a0000000-0000-4000-8000-000000000002', 'limited', 'driver', 22),
    ('a0000000-0000-4000-8000-000000000003', 'full', 'driver', 5),
    ('a0000000-0000-4000-8000-000000000003', 'full', 'contributor', 9),
    ('a0000000-0000-4000-8000-000000000003', 'full', 'driver', 18),
    ('a0000000-0000-4000-8000-000000000004', 'available', 'driver', 20),
    ('a0000000-0000-4000-8000-000000000004', 'available', 'driver', 27),
    ('a0000000-0000-4000-8000-000000000004', 'limited', 'driver', 90),
    ('a0000000-0000-4000-8000-000000000005', 'available', 'driver', 45),
    ('a0000000-0000-4000-8000-000000000005', 'limited', 'driver', 70),
    ('a0000000-0000-4000-8000-000000000006', 'limited', 'driver', 2),
    ('a0000000-0000-4000-8000-000000000006', 'limited', 'partner', 4),
    ('a0000000-0000-4000-8000-000000000006', 'available', 'driver', 25),
    ('a0000000-0000-4000-8000-000000000007', 'available', 'driver', 1),
    ('a0000000-0000-4000-8000-000000000007', 'available', 'driver', 7),
    ('a0000000-0000-4000-8000-000000000007', 'limited', 'driver', 16),
    ('a0000000-0000-4000-8000-000000000007', 'available', 'partner', 19),
    ('a0000000-0000-4000-8000-000000000008', 'full', 'driver', 35),
    ('a0000000-0000-4000-8000-000000000008', 'limited', 'driver', 55),
    ('a0000000-0000-4000-8000-000000000008', 'full', 'driver', 120),
    ('a0000000-0000-4000-8000-000000000009', 'limited', 'driver', 11),
    ('a0000000-0000-4000-8000-000000000009', 'available', 'driver', 13),
    ('a0000000-0000-4000-8000-000000000009', 'limited', 'driver', 28),
    ('a0000000-0000-4000-8000-000000000009', 'unknown', 'driver', 200),
    ('a0000000-0000-4000-8000-000000000005', 'full', 'driver', 300)
  ) as z (zone_id, status, source, age_min)
  where z.age_min < 1440;

  get diagnostics v_count = row_count;
  update public.parking_zones set last_report_at = now() where is_demo;
  return v_count;
end;
$$;
revoke all on function private.refresh_demo_reports() from public;

select private.refresh_demo_reports();

-- Demo demand signals for the analytics charts and heatmap (coarse grid only).
insert into public.search_events (area, query, vehicle_type, grid_lat, grid_lng, zone_id, is_demo, created_at)
select (array['Sitabuldi', 'Dharampeth', 'Sadar'])[1 + (g % 3)],
       null,
       (array['2w', '4w'])[1 + (g % 2)]::public.vehicle_type,
       round((case g % 3 when 0 then 21.145 when 1 then 21.139 else 21.160 end + ((g * 7) % 9 - 4) * 0.001)::numeric, 3),
       round((case g % 3 when 0 then 79.087 when 1 then 79.067 else 79.079 end + ((g * 5) % 9 - 4) * 0.001)::numeric, 3),
       null,
       true,
       now() - make_interval(hours => (g * 5) % 330)
from generate_series(1, 90) as g
where not exists (select 1 from public.search_events where is_demo);
