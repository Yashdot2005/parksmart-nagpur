/**
 * DEMO DATA for the offline preview mode (used ONLY when Supabase is not
 * configured). Mirrors supabase/seed.sql. These are fictional lanes - NOT
 * officially verified real-world parking locations.
 */
const zone = (n, name, area, latitude, longitude, capacity_2w, capacity_4w, allowed_from, allowed_to, restrictions, road_notes, has_partner = false) => ({
  id: `a0000000-0000-4000-8000-00000000000${n}`,
  name,
  area,
  latitude,
  longitude,
  capacity_2w,
  capacity_4w,
  allowed_from,
  allowed_to,
  restrictions,
  road_notes,
  photo_url: `/images/demo-lane-${((n - 1) % 3) + 1}.svg`,
  verification_status: 'approved',
  verified_at: '2026-01-01T00:00:00Z',
  has_partner,
  is_active: true,
  closed_until: null,
  closure_reason: null,
  last_report_at: null,
  is_demo: true,
});

export const DEMO_ZONES = Object.freeze([
  zone(1, 'Modi No. 3 Side Lane', 'Sitabuldi', 21.1446, 79.0868, 40, 0, '10:00:00', '21:00:00', 'Two-wheelers only. Keep shop entrances clear.', 'Narrow lane, one-way towards main road.', true),
  zone(2, 'Munje Chowk Back Lane', 'Sitabuldi', 21.1462, 79.0851, 30, 6, '09:00:00', '22:00:00', 'Cars parallel-park on the left side only.', 'Busy during evening market hours.'),
  zone(3, 'Variety Square Service Lane', 'Sitabuldi', 21.1431, 79.0894, 25, 8, null, null, 'Do not block the service gate.', 'Paved, well lit.'),
  zone(4, 'Trikoni Park Inner Lane', 'Dharampeth', 21.1392, 79.0702, 35, 10, '08:00:00', '20:00:00', 'No parking in front of the park gate.', 'Residential lane, keep noise low.'),
  zone(5, 'Shankar Nagar Night Lane', 'Dharampeth', 21.1365, 79.0651, 20, 12, '22:00:00', '07:00:00', 'Overnight parking only. Vehicles must leave by 7 AM.', 'Shops use this lane during the day.'),
  zone(6, 'Law College Square Lane', 'Dharampeth', 21.1418, 79.0618, 18, 4, '10:00:00', '18:00:00', 'Weekday office hours only.', 'Uneven surface near the drain.', true),
  zone(7, 'Mangalwari Bazaar Lane', 'Sadar', 21.1595, 79.0811, 50, 0, '10:00:00', '22:00:00', 'Two-wheelers only. Market lane.', 'Very busy on Tuesdays.'),
  zone(8, 'Residency Road Side Lane', 'Sadar', 21.1621, 79.0772, 15, 15, null, null, 'Keep two metres clear for emergency access.', 'Wide lane with tree cover.'),
  zone(9, 'Gittikhadan Link Lane', 'Sadar', 21.1578, 79.0748, 22, 5, '07:00:00', '23:00:00', 'No parking on the curve.', 'Connects to the main road; watch for turning traffic.'),
]);

/** [zoneIndex, status, source, ageMinutes] - same pattern as seed.sql */
const DEMO_REPORTS = [
  [1, 'available', 'driver', 3], [1, 'available', 'partner', 6], [1, 'available', 'driver', 12], [1, 'limited', 'driver', 50],
  [2, 'limited', 'driver', 8], [2, 'full', 'driver', 14], [2, 'limited', 'driver', 22],
  [3, 'full', 'driver', 5], [3, 'full', 'contributor', 9], [3, 'full', 'driver', 18],
  [4, 'available', 'driver', 20], [4, 'available', 'driver', 27], [4, 'limited', 'driver', 90],
  [5, 'available', 'driver', 45], [5, 'limited', 'driver', 70],
  [6, 'limited', 'driver', 2], [6, 'limited', 'partner', 4], [6, 'available', 'driver', 25],
  [7, 'available', 'driver', 1], [7, 'available', 'driver', 7], [7, 'limited', 'driver', 16], [7, 'available', 'partner', 19],
  [8, 'full', 'driver', 35], [8, 'limited', 'driver', 55],
  [9, 'limited', 'driver', 11], [9, 'available', 'driver', 13], [9, 'limited', 'driver', 28],
];

/** Computes get_zone_status()-shaped rows relative to `now`, like the database would. */
export function demoZoneStatus(now = new Date()) {
  const complaintsWrongInfo = { [DEMO_ZONES[1].id]: 1 };
  return DEMO_ZONES.map((z, idx) => {
    const reports = DEMO_REPORTS.filter((r) => r[0] === idx + 1)
      .map(([, status, source, age]) => ({ status, source, at: new Date(now.getTime() - age * 60000) }))
      .sort((a, b) => b.at - a.at);
    const latest = reports[0];
    const recent = reports.filter((r) => now - r.at < 30 * 60000);
    const partner = reports.find((r) => r.source === 'partner');
    return {
      zone_id: z.id,
      latest_status: latest ? latest.status : 'unknown',
      latest_report_at: latest ? latest.at.toISOString() : null,
      latest_source: latest ? latest.source : null,
      reports_30m: recent.length,
      agreeing_30m: latest ? recent.filter((r) => r.status === latest.status).length : 0,
      last_partner_confirmed_at: partner ? partner.at.toISOString() : null,
      open_wrong_info: complaintsWrongInfo[z.id] || 0,
    };
  });
}
