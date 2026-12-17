/**
 * Public parking discovery + driver actions (reports, sessions, favourites, QR).
 * Uses Supabase when configured; otherwise serves clearly-labelled DEMO DATA
 * read-only (all writes fail with "not_configured").
 */
import { supabase, isSupabaseConfigured } from './supabaseClient';
import { callRpc, runQuery, requireClient } from './api';
import { DEMO_ZONES, demoZoneStatus } from '../data/demoData';
import { AppError } from '../utils/errorHandler';
import { QR_TOKEN_PATTERN } from '../utils/url';

/** Only non-internal columns are granted to anon/authenticated (see rls.sql). */
export const PUBLIC_ZONE_COLUMNS =
  'id,name,area,latitude,longitude,capacity_2w,capacity_4w,allowed_from,allowed_to,restrictions,road_notes,photo_url,verification_status,verified_at,has_partner,is_active,closed_until,closure_reason,last_report_at,is_demo';

const toNumberZone = (z) => ({ ...z, latitude: Number(z.latitude), longitude: Number(z.longitude) });

export async function fetchPublicZones() {
  if (!isSupabaseConfigured) return DEMO_ZONES.map(toNumberZone);
  const data = await runQuery(
    supabase
      .from('parking_zones')
      .select(PUBLIC_ZONE_COLUMNS)
      // defence in depth: RLS already restricts anon to approved + active
      .eq('verification_status', 'approved')
      .eq('is_active', true)
      .order('name'),
  );
  return (data || []).map(toNumberZone);
}

export async function fetchZone(id) {
  if (!isSupabaseConfigured) {
    const z = DEMO_ZONES.find((d) => d.id === id);
    if (!z) throw new AppError('not_found');
    return toNumberZone(z);
  }
  const data = await runQuery(
    supabase.from('parking_zones').select(PUBLIC_ZONE_COLUMNS).eq('id', id).eq('verification_status', 'approved').eq('is_active', true).maybeSingle(),
  );
  if (!data) throw new AppError('not_found');
  return toNumberZone(data);
}

/** get_zone_status() rows keyed by zone id. */
export async function fetchZoneStatus(zoneIds = null) {
  const rows = isSupabaseConfigured ? await callRpc('get_zone_status', { p_zone_ids: zoneIds }) : demoZoneStatus();
  const map = {};
  for (const row of rows || []) map[row.zone_id] = row;
  return map;
}

/** Realtime: refresh when any public zone row changes (reports touch last_report_at). */
export function subscribeToZoneChanges(onChange, onStatus) {
  if (!isSupabaseConfigured) {
    onStatus?.('DEMO');
    return () => {};
  }
  const channel = supabase
    .channel('public-zones')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'parking_zones' }, () => onChange())
    .subscribe((status) => onStatus?.(status));
  return () => {
    supabase.removeChannel(channel);
  };
}

/** Anonymous demand signal; failures are ignored (non-critical). */
export async function logSearchEvent({ area = null, query = null, vehicle = null, location = null, zoneId = null } = {}) {
  if (!isSupabaseConfigured) return;
  try {
    await callRpc(
      'log_search_event',
      {
        p_area: area,
        p_query: query ? String(query).slice(0, 80) : null,
        p_vehicle: vehicle,
        p_lat: location?.lat ?? null,
        p_lng: location?.lng ?? null,
        p_zone_id: zoneId,
      },
      { timeoutMs: 5000 },
    );
  } catch {
    /* analytics must never break the UI */
  }
}

/* ---------------- reports ---------------- */

export function reportAvailability(zoneId, status, note = '') {
  return callRpc('report_availability', { p_zone_id: zoneId, p_status: status, p_note: note || null });
}

export async function fetchMyRecentReports(userId) {
  const client = requireClient();
  return runQuery(
    client
      .from('parking_reports')
      .select('id,zone_id,status,source,created_at,expires_at')
      .eq('reporter_id', userId)
      .gte('created_at', new Date(Date.now() - 3600 * 1000).toISOString())
      .order('created_at', { ascending: false }),
  );
}

/* ---------------- sessions ---------------- */

export function checkIn({ zoneId = null, vehicle, qrToken = null }) {
  if (qrToken && !QR_TOKEN_PATTERN.test(qrToken)) throw new AppError('qr_invalid');
  return callRpc('check_in', { p_zone_id: zoneId, p_vehicle: vehicle, p_qr_token: qrToken });
}

export function checkOut() {
  return callRpc('check_out');
}

export async function fetchOpenSession(userId) {
  const client = requireClient();
  return runQuery(
    client
      .from('parking_sessions')
      .select('id,zone_id,vehicle_type,via_qr,checked_in_at,checked_out_at,parking_zones(name,area)')
      .eq('driver_id', userId)
      .is('checked_out_at', null)
      .maybeSingle(),
  );
}

export async function fetchSessionHistory(userId, limit = 50) {
  const client = requireClient();
  return runQuery(
    client
      .from('parking_sessions')
      .select('id,zone_id,vehicle_type,via_qr,checked_in_at,checked_out_at,is_demo,parking_zones(name,area)')
      .eq('driver_id', userId)
      .order('checked_in_at', { ascending: false })
      .limit(limit),
  );
}

/* ---------------- favourites ---------------- */

export async function fetchFavourites(userId) {
  const client = requireClient();
  return runQuery(client.from('favourites').select('id,zone_id,created_at').eq('user_id', userId));
}

export async function addFavourite(userId, zoneId) {
  const client = requireClient();
  return runQuery(client.from('favourites').insert({ user_id: userId, zone_id: zoneId }));
}

export async function removeFavourite(userId, zoneId) {
  const client = requireClient();
  return runQuery(client.from('favourites').delete().eq('user_id', userId).eq('zone_id', zoneId));
}

/* ---------------- QR ---------------- */

export async function resolveQrToken(token) {
  if (!QR_TOKEN_PATTERN.test(token || '')) throw new AppError('qr_invalid');
  if (!isSupabaseConfigured) throw new AppError('not_configured');
  const res = await callRpc('resolve_qr', { p_token: token });
  return res.zone_id;
}

/* ---------------- complaints ---------------- */

export function submitComplaint({ zoneId, category, description }) {
  return callRpc('submit_complaint', { p_zone_id: zoneId || null, p_category: category, p_description: description });
}

export async function fetchMyComplaints(userId) {
  const client = requireClient();
  return runQuery(
    client
      .from('complaints')
      .select('id,zone_id,category,description,status,resolution_note,resolved_at,created_at,parking_zones(name)')
      .eq('reporter_id', userId)
      .order('created_at', { ascending: false }),
  );
}
