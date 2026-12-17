import { haversineMeters, formatDistance } from './distance';
import { getLegalStatus, isTemporarilyClosed } from './legal';
import { computeTrustScore, currentAvailability, trustInputFor } from './trust';

/** "Best Near Me" weights (sum = 1). */
export const RECOMMENDATION_WEIGHTS = Object.freeze({
  legal: 0.3,
  distance: 0.25,
  trust: 0.2,
  availability: 0.15,
  vehicle: 0.1,
});

export const AVAILABILITY_SCORES = Object.freeze({ available: 1, limited: 0.5, full: 0, unknown: 0.3 });

export function distanceScore(metres) {
  if (metres === null || metres === undefined || !Number.isFinite(metres)) return 0;
  return Math.max(0, 1 - metres / 800);
}

export function vehicleCompatible(zone, vehicle) {
  if (vehicle === '4w') return Number(zone?.capacity_4w) > 0;
  if (vehicle === '2w') return Number(zone?.capacity_2w) > 0;
  return Number(zone?.capacity_2w) > 0 || Number(zone?.capacity_4w) > 0;
}

/** Only approved + active zones can ever be recommended as legal parking. */
export function isRecommendable(zone) {
  return zone?.verification_status === 'approved' && zone?.is_active === true;
}

export function scoreZone(zone, { userLocation = null, vehicle = '2w', status = null, now = new Date() } = {}) {
  const legal = getLegalStatus(zone.allowed_from, zone.allowed_to, now);
  const closed = isTemporarilyClosed(zone, now);
  const distanceM = userLocation ? haversineMeters(userLocation, { lat: zone.latitude, lng: zone.longitude }) : null;
  const trust = computeTrustScore(trustInputFor(zone, status), now);
  const availability = currentAvailability(status?.latest_status, status?.latest_report_at, now);
  const compatible = vehicleCompatible(zone, vehicle);

  const components = {
    legal: legal.legalNow && !closed ? 1 : 0,
    distance: distanceScore(distanceM),
    trust: trust.score / 100,
    availability: AVAILABILITY_SCORES[availability.status] ?? AVAILABILITY_SCORES.unknown,
    vehicle: compatible ? 1 : 0,
  };
  const score = Object.entries(RECOMMENDATION_WEIGHTS).reduce((sum, [k, w]) => sum + w * components[k], 0);
  const usable = legal.legalNow && !closed;

  return {
    zone,
    score: Math.round(score * 1000) / 1000,
    usable,
    compatible,
    closed,
    legal,
    trust,
    availability,
    distanceM,
    components,
    explanation: buildExplanation({ usable, closed, distanceM, availability, compatible, verified: isRecommendable(zone) }),
  };
}

/** One-line explanation as i18n parts, e.g. "Verified, 300 m away, availability reported 8 minutes ago." */
export function buildExplanation({ usable, closed, distanceM, availability, compatible, verified }) {
  const parts = [];
  if (closed) parts.push({ key: 'rec.closed' });
  else if (!usable) parts.push({ key: 'rec.notLegalNow' });
  else if (verified) parts.push({ key: 'rec.verified' });
  if (distanceM !== null && distanceM !== undefined) parts.push({ key: 'rec.away', params: { distance: formatDistance(distanceM) } });
  if (availability.status !== 'unknown' && availability.ageMinutes !== null) {
    parts.push({ key: 'rec.reportedAgo', params: { count: Math.max(1, Math.round(availability.ageMinutes)) } });
  } else {
    parts.push({ key: 'rec.notConfirmed' });
  }
  if (!compatible) parts.push({ key: 'rec.vehicleNotAllowed' });
  return parts;
}

/**
 * Ranks zones: legally usable lanes first (by score), lanes that are not legal
 * now (or temporarily closed) are always pushed to the bottom.
 */
export function rankZones(zones, { userLocation = null, vehicle = '2w', statusById = {}, now = new Date() } = {}) {
  return (zones || [])
    .filter(isRecommendable)
    .map((zone) => scoreZone(zone, { userLocation, vehicle, status: statusById[zone.id], now }))
    .sort((a, b) => {
      if (a.usable !== b.usable) return a.usable ? -1 : 1;
      if (a.compatible !== b.compatible) return a.compatible ? -1 : 1;
      if (b.score !== a.score) return b.score - a.score;
      return (a.distanceM ?? Infinity) - (b.distanceM ?? Infinity);
    });
}

export function recommendTop(zones, options = {}, limit = 3) {
  return rankZones(zones, options).slice(0, limit);
}
