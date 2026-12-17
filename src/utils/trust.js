/**
 * Parking Trust Score (0-100): reliability of the INFORMATION, not a guarantee
 * of a free space.
 *
 *   Official verification ............ 40
 *   Report freshness ................. 30 (<15 min) / 20 (<30) / 10 (<60) / 0
 *   Agreement between recent reports . up to 20
 *   Recent partner confirmation ...... 10 (within 60 min)
 *   Unresolved wrong-info complaints . -10
 */
export const REPORT_TTL_MINUTES = 30;
export const PARTNER_CONFIRMATION_WINDOW_MINUTES = 60;

export function minutesSince(timestamp, now = new Date()) {
  if (!timestamp) return null;
  const t = new Date(timestamp).getTime();
  if (Number.isNaN(t)) return null;
  return Math.max(0, (now.getTime() - t) / 60000);
}

export function freshnessPoints(ageMinutes) {
  if (ageMinutes === null || ageMinutes === undefined || !Number.isFinite(ageMinutes)) return 0;
  if (ageMinutes < 15) return 30;
  if (ageMinutes < 30) return 20;
  if (ageMinutes < 60) return 10;
  return 0;
}

export function agreementPoints(total, agreeing) {
  const n = Number(total) || 0;
  const a = Math.min(Number(agreeing) || 0, n);
  if (n <= 0) return 0;
  if (n === 1) return 10; // a single source cannot show agreement yet
  return Math.round((20 * a) / n);
}

export function trustTier(score) {
  if (score >= 80) return 'high';
  if (score >= 50) return 'medium';
  return 'low';
}

/**
 * Availability that may be presented as CURRENT. Reports older than 30 minutes
 * are never shown as current availability -> 'unknown'.
 */
export function currentAvailability(status, latestReportAt, now = new Date()) {
  const age = minutesSince(latestReportAt, now);
  const valid = ['available', 'limited', 'full', 'unknown'].includes(status);
  if (!valid || age === null || age >= REPORT_TTL_MINUTES) {
    return { status: 'unknown', stale: age !== null, ageMinutes: age };
  }
  return { status, stale: false, ageMinutes: age };
}

/**
 * @param {object} input
 * @param {boolean} input.verified
 * @param {string|null} input.latestReportAt
 * @param {number} input.reports30m
 * @param {number} input.agreeing30m
 * @param {string|null} input.lastPartnerConfirmedAt
 * @param {number} input.openWrongInfo
 */
export function computeTrustScore(input = {}, now = new Date()) {
  const verification = input.verified ? 40 : 0;
  const freshness = freshnessPoints(minutesSince(input.latestReportAt, now));
  const agreement = agreementPoints(input.reports30m, input.agreeing30m);
  const partnerAge = minutesSince(input.lastPartnerConfirmedAt, now);
  const partner = partnerAge !== null && partnerAge < PARTNER_CONFIRMATION_WINDOW_MINUTES ? 10 : 0;
  const complaints = (Number(input.openWrongInfo) || 0) > 0 ? -10 : 0;
  const score = Math.max(0, Math.min(100, verification + freshness + agreement + partner + complaints));
  return {
    score,
    tier: trustTier(score),
    breakdown: { verification, freshness, agreement, partner, complaints },
  };
}

/** Builds the trust input from a zone row + get_zone_status() row. */
export function trustInputFor(zone, status) {
  return {
    verified: zone?.verification_status === 'approved',
    latestReportAt: status?.latest_report_at ?? null,
    reports30m: status?.reports_30m ?? 0,
    agreeing30m: status?.agreeing_30m ?? 0,
    lastPartnerConfirmedAt: status?.last_partner_confirmed_at ?? null,
    openWrongInfo: status?.open_wrong_info ?? 0,
  };
}
