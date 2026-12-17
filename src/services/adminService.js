import { callRpc, runQuery, requireClient } from './api';

export const fetchDashboardStats = () => callRpc('admin_dashboard_stats');

export async function fetchHeatmapPoints(days = 30) {
  const res = await callRpc('admin_heatmap_points', { p_days: days });
  return res.points || [];
}

export async function fetchAllZones() {
  const res = await callRpc('admin_list_zones');
  return (res.zones || []).map((z) => ({ ...z, latitude: Number(z.latitude), longitude: Number(z.longitude) }));
}

const hhmm = (t) => (t ? `${t}:00`.slice(0, 8) : null);

export function updateZone(zoneId, v) {
  return callRpc('admin_update_zone', {
    p_zone_id: zoneId,
    p_name: v.name,
    p_area: v.area,
    p_latitude: Number(v.latitude),
    p_longitude: Number(v.longitude),
    p_capacity_2w: Number(v.capacity2w),
    p_capacity_4w: Number(v.capacity4w),
    p_allowed_from: v.legalAllDay ? null : hhmm(v.allowedFrom),
    p_allowed_to: v.legalAllDay ? null : hhmm(v.allowedTo),
    p_restrictions: v.restrictions || null,
    p_road_notes: v.roadNotes || null,
    p_is_active: v.isActive,
    p_verification_status: v.verificationStatus,
  });
}

export async function fetchSubmissionQueue(statuses = ['pending', 'under_review', 'needs_info']) {
  const client = requireClient();
  return runQuery(
    client
      .from('zone_submissions')
      .select('id,lane_name,area,latitude,longitude,capacity_2w,capacity_4w,photo_paths,status,is_demo,created_at,updated_at,contributor_response,profiles!zone_submissions_contributor_id_fkey(full_name)')
      .in('status', statuses)
      .order('created_at', { ascending: true })
      .limit(200),
  );
}

export const startReview = (id) => callRpc('admin_review_submission', { p_id: id, p_action: 'start_review', p_note: null });
export const requestInfo = (id, note) => callRpc('admin_review_submission', { p_id: id, p_action: 'request_info', p_note: note });
export const rejectSubmission = (id, reason) => callRpc('admin_reject_submission', { p_id: id, p_reason: reason });

export function approveSubmission(id, v) {
  return callRpc('admin_approve_submission', {
    p_id: id,
    p_name: v.name,
    p_area: v.area,
    p_latitude: Number(v.latitude),
    p_longitude: Number(v.longitude),
    p_capacity_2w: Number(v.capacity2w),
    p_capacity_4w: Number(v.capacity4w),
    p_allowed_from: v.legalAllDay ? null : hhmm(v.allowedFrom),
    p_allowed_to: v.legalAllDay ? null : hhmm(v.allowedTo),
    p_restrictions: v.restrictions || null,
  });
}

export async function fetchComplaints(status = null) {
  const client = requireClient();
  let q = client
    .from('complaints')
    .select('id,zone_id,category,description,status,resolution_note,resolved_at,is_demo,created_at,parking_zones(name,area),profiles!complaints_reporter_id_fkey(full_name)')
    .order('created_at', { ascending: false })
    .limit(200);
  if (status) q = q.eq('status', status);
  return runQuery(q);
}

export const updateComplaint = (id, status, note) => callRpc('admin_update_complaint', { p_id: id, p_status: status, p_note: note || null });

export async function fetchUsers({ search = '', role = '' } = {}) {
  const res = await callRpc('admin_list_users', { p_search: search || null, p_role: role || null, p_limit: 100, p_offset: 0 });
  return res.users || [];
}

export const setUserRole = (userId, role, reason) => callRpc('admin_set_user_role', { p_user_id: userId, p_role: role, p_reason: reason });
export const setUserDisabled = (userId, disabled, reason) =>
  callRpc('admin_set_user_disabled', { p_user_id: userId, p_disabled: disabled, p_reason: reason });

export async function fetchClaims(status = null) {
  const client = requireClient();
  let q = client
    .from('partner_claims')
    .select('id,zone_id,partner_id,shop_name,contact_phone,relationship,message,status,decision_reason,created_at,decided_at,is_demo,parking_zones(name,area),profiles!partner_claims_partner_id_fkey(full_name)')
    .order('created_at', { ascending: false })
    .limit(200);
  if (status) q = q.eq('status', status);
  return runQuery(q);
}

export const decideClaim = (claimId, approve, reason) =>
  callRpc('admin_decide_claim', { p_claim_id: claimId, p_approve: approve, p_reason: reason || null });
export const revokePartner = (zoneId, reason) => callRpc('admin_revoke_partner', { p_zone_id: zoneId, p_reason: reason });

export async function fetchQrOverview() {
  const res = await callRpc('admin_qr_overview');
  return res.zones || [];
}

/** Returns [{ zone_id, token }]. Tokens exist only in memory - never stored client-side. */
export async function generateQrCodes(zoneIds) {
  const res = await callRpc('admin_generate_qr', { p_zone_ids: zoneIds }, { timeoutMs: 30000 });
  return res.codes || [];
}

export const revokeQr = (zoneId, reason) => callRpc('admin_revoke_qr', { p_zone_id: zoneId, p_reason: reason });

export async function fetchAuditLogs({ action = '', limit = 200 } = {}) {
  const client = requireClient();
  let q = client
    .from('audit_logs')
    .select('id,actor_id,actor_role,action,entity_type,entity_id,metadata,created_at')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (action) q = q.like('action', `${action.replace(/[%_\\]/g, '')}%`);
  return runQuery(q);
}
