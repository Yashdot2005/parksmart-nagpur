import { supabase, PHOTO_BUCKET } from './supabaseClient';
import { callRpc, runQuery, requireClient } from './api';
import { AppError, normalizeError } from '../utils/errorHandler';
import { sniffImageType, validateImageFile, ALLOWED_IMAGE_TYPES } from '../utils/validation';

/**
 * Uploads new photos into the caller's own folder with random UUID names.
 * Content is verified by magic bytes first. On any failure, files uploaded in
 * this batch are removed again (no partial state is left behind).
 * @returns {Promise<string[]>} storage paths
 */
export async function uploadPhotos(userId, files) {
  const client = requireClient();
  const uploaded = [];
  try {
    for (const file of files) {
      const key = validateImageFile(file);
      if (key) throw new AppError('invalid_input', { field: 'photos' });
      const sniffed = await sniffImageType(file);
      if (!sniffed || sniffed !== ALLOWED_IMAGE_TYPES[file.type]) throw new AppError('invalid_input', { field: 'photo_content' });
      const path = `${userId}/${crypto.randomUUID()}.${sniffed}`;
      const { error } = await client.storage.from(PHOTO_BUCKET).upload(path, file, {
        contentType: file.type,
        upsert: false,
        cacheControl: '3600',
      });
      if (error) throw new AppError('upload_failed', { cause: error });
      uploaded.push(path);
    }
    return uploaded;
  } catch (err) {
    if (uploaded.length) await client.storage.from(PHOTO_BUCKET).remove(uploaded).catch(() => {});
    throw normalizeError(err);
  }
}

export async function removePhotos(paths) {
  if (!paths?.length) return;
  const client = requireClient();
  await client.storage.from(PHOTO_BUCKET).remove(paths);
}

/** Short-lived signed URLs (bucket is private). Local demo images pass through. */
export async function signedPhotoUrls(paths, expiresIn = 3600) {
  const result = {};
  const remote = [];
  for (const p of paths || []) {
    if (typeof p !== 'string') continue;
    if (/^\/images\/[a-z0-9-]+\.svg$/.test(p)) result[p] = p;
    else if (!p.startsWith('demo/')) remote.push(p);
  }
  if (remote.length && supabase) {
    const { data } = await supabase.storage.from(PHOTO_BUCKET).createSignedUrls(remote, expiresIn);
    for (const row of data || []) if (row.signedUrl && !row.error) result[row.path] = row.signedUrl;
  }
  return result;
}

function toArgs(values, photoPaths) {
  return {
    p_lane_name: values.laneName,
    p_area: values.area,
    p_latitude: Number(values.latitude),
    p_longitude: Number(values.longitude),
    p_capacity_2w: Number(values.capacity2w),
    p_capacity_4w: Number(values.capacity4w),
    p_restrictions: values.restrictions || null,
    p_road_notes: values.roadNotes || null,
    p_observations: values.observations || null,
    p_photo_paths: photoPaths,
  };
}

/** Upload photos, then create the submission; roll back uploads if the RPC fails. */
export async function createSubmission(userId, values) {
  const files = values.photos.filter((p) => p.kind === 'new').map((p) => p.file);
  const paths = await uploadPhotos(userId, files);
  try {
    return await callRpc('submit_zone', toArgs(values, paths));
  } catch (err) {
    await removePhotos(paths).catch(() => {});
    throw err;
  }
}

export async function updateSubmission(userId, id, values, previousPaths = []) {
  const keep = values.photos.filter((p) => p.kind === 'existing').map((p) => p.path);
  const files = values.photos.filter((p) => p.kind === 'new').map((p) => p.file);
  const added = await uploadPhotos(userId, files);
  try {
    const res = await callRpc('update_submission', {
      p_id: id,
      ...toArgs(values, [...keep, ...added]),
      p_response: values.response || null,
    });
    const removed = previousPaths.filter((p) => !keep.includes(p));
    if (removed.length) await removePhotos(removed).catch(() => {});
    return res;
  } catch (err) {
    await removePhotos(added).catch(() => {});
    throw err;
  }
}

export function withdrawSubmission(id) {
  return callRpc('withdraw_submission', { p_id: id });
}

export async function fetchMySubmissions(userId) {
  const client = requireClient();
  return runQuery(
    client
      .from('zone_submissions')
      .select('id,lane_name,area,latitude,longitude,capacity_2w,capacity_4w,restrictions,road_notes,observations,photo_paths,status,rejection_reason,info_request,contributor_response,approved_zone_id,is_demo,created_at,updated_at')
      .eq('contributor_id', userId)
      .order('created_at', { ascending: false }),
  );
}

export async function fetchSubmission(id) {
  const client = requireClient();
  const data = await runQuery(
    client
      .from('zone_submissions')
      .select('id,contributor_id,lane_name,area,latitude,longitude,capacity_2w,capacity_4w,restrictions,road_notes,observations,photo_paths,status,rejection_reason,info_request,contributor_response,approved_zone_id,reviewed_at,is_demo,created_at,updated_at,profiles!zone_submissions_contributor_id_fkey(full_name)')
      .eq('id', id)
      .maybeSingle(),
  );
  if (!data) throw new AppError('not_found');
  return data;
}

/* ---------------- partner ---------------- */

export async function fetchMyPartnerZones() {
  const res = await callRpc('get_my_partner_zones');
  return (res.zones || []).map((z) => ({ ...z, latitude: Number(z.latitude), longitude: Number(z.longitude) }));
}

export function submitPartnerClaim(values) {
  return callRpc('submit_partner_claim', {
    p_zone_id: values.zoneId,
    p_shop_name: values.shopName,
    p_contact_phone: values.contactPhone,
    p_relationship: values.relationship,
    p_message: values.message || null,
  });
}

export async function fetchMyClaims(userId) {
  const client = requireClient();
  return runQuery(
    client
      .from('partner_claims')
      .select('id,zone_id,shop_name,relationship,status,decision_reason,created_at,decided_at,parking_zones(name,area)')
      .eq('partner_id', userId)
      .order('created_at', { ascending: false }),
  );
}

export async function fetchPartnerReports(zoneIds) {
  if (!zoneIds.length) return [];
  const client = requireClient();
  return runQuery(
    client
      .from('parking_reports')
      .select('id,zone_id,status,source,note,created_at,expires_at')
      .in('zone_id', zoneIds)
      .order('created_at', { ascending: false })
      .limit(100),
  );
}

export async function fetchPartnerComplaints(zoneIds) {
  if (!zoneIds.length) return [];
  const client = requireClient();
  return runQuery(
    client
      .from('complaints')
      .select('id,zone_id,category,description,status,created_at')
      .in('zone_id', zoneIds)
      .order('created_at', { ascending: false })
      .limit(50),
  );
}

export function setZoneClosure(zoneId, closedUntil, reason) {
  return callRpc('partner_set_closure', {
    p_zone_id: zoneId,
    p_closed_until: closedUntil ? closedUntil.toISOString() : null,
    p_reason: reason || null,
  });
}
