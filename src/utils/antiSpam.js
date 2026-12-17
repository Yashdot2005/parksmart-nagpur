/**
 * Client-side mirror of the anti-spam limits enforced by the database
 * (report_availability, submit_zone, check_in). Used to give instant
 * feedback; the database remains the authority.
 */
export const LIMITS = Object.freeze({
  REPORT_ZONE_COOLDOWN_MS: 2 * 60 * 1000,
  REPORTS_PER_HOUR: 30,
  SUBMISSIONS_PER_DAY: 5,
  CHECKINS_PER_HOUR: 10,
  OPEN_SESSIONS_PER_DRIVER: 1,
});

const toMs = (t) => new Date(t).getTime();

/**
 * @param {{zone_id:string, created_at:string}[]} myReports
 * @returns {{ ok: boolean, reason?: 'zone_cooldown'|'hourly_limit', retryAfterSec?: number }}
 */
export function checkReportAllowed(myReports, zoneId, now = new Date()) {
  const nowMs = now.getTime();
  const recentSameZone = (myReports || [])
    .filter((r) => r.zone_id === zoneId)
    .map((r) => toMs(r.created_at))
    .filter((t) => nowMs - t < LIMITS.REPORT_ZONE_COOLDOWN_MS);
  if (recentSameZone.length > 0) {
    const newest = Math.max(...recentSameZone);
    return { ok: false, reason: 'zone_cooldown', retryAfterSec: Math.ceil((newest + LIMITS.REPORT_ZONE_COOLDOWN_MS - nowMs) / 1000) };
  }
  const lastHour = (myReports || []).filter((r) => nowMs - toMs(r.created_at) < 3600 * 1000);
  if (lastHour.length >= LIMITS.REPORTS_PER_HOUR) {
    const oldest = Math.min(...lastHour.map((r) => toMs(r.created_at)));
    return { ok: false, reason: 'hourly_limit', retryAfterSec: Math.ceil((oldest + 3600 * 1000 - nowMs) / 1000) };
  }
  return { ok: true };
}

export function checkSubmissionAllowed(mySubmissions, now = new Date()) {
  const nowMs = now.getTime();
  const lastDay = (mySubmissions || []).filter((s) => nowMs - toMs(s.created_at) < 24 * 3600 * 1000);
  if (lastDay.length >= LIMITS.SUBMISSIONS_PER_DAY) return { ok: false, reason: 'daily_submissions' };
  return { ok: true };
}

export function checkCheckInAllowed(sessions, now = new Date()) {
  if ((sessions || []).some((s) => !s.checked_out_at)) return { ok: false, reason: 'session_open' };
  const nowMs = now.getTime();
  const lastHour = (sessions || []).filter((s) => nowMs - toMs(s.checked_in_at) < 3600 * 1000);
  if (lastHour.length >= LIMITS.CHECKINS_PER_HOUR) return { ok: false, reason: 'checkin_limit' };
  return { ok: true };
}

/** Client-side login throttle (UX only - Supabase Auth enforces real limits). */
export function loginLockout(failures, now = Date.now()) {
  const recent = (failures || []).filter((t) => now - t < 15 * 60 * 1000);
  if (recent.length < 5) return { locked: false, retryAfterSec: 0 };
  const lockMs = Math.min(15 * 60 * 1000, 30 * 1000 * 2 ** (recent.length - 5));
  const last = Math.max(...recent);
  const remaining = last + lockMs - now;
  return remaining > 0 ? { locked: true, retryAfterSec: Math.ceil(remaining / 1000) } : { locked: false, retryAfterSec: 0 };
}
