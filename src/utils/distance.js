const EARTH_RADIUS_M = 6371008.8;
const toRad = (deg) => (deg * Math.PI) / 180;

function isFiniteNumber(n) {
  return typeof n === 'number' && Number.isFinite(n);
}

/** Great-circle (haversine) distance in metres between {lat,lng} points; null if invalid. */
export function haversineMeters(a, b) {
  if (!a || !b) return null;
  const lat1 = Number(a.lat);
  const lng1 = Number(a.lng);
  const lat2 = Number(b.lat);
  const lng2 = Number(b.lng);
  if (![lat1, lng1, lat2, lng2].every(isFiniteNumber)) return null;
  if (Math.abs(lat1) > 90 || Math.abs(lat2) > 90 || Math.abs(lng1) > 180 || Math.abs(lng2) > 180) return null;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** '300 m', '1.2 km' */
export function formatDistance(metres) {
  if (metres === null || metres === undefined || !Number.isFinite(metres)) return '';
  if (metres < 1000) return `${Math.max(10, Math.round(metres / 10) * 10)} m`;
  return `${(metres / 1000).toFixed(metres < 10000 ? 1 : 0)} km`;
}

/** Nagpur service-area bounds used for every coordinate validation. */
export const NAGPUR_BOUNDS = Object.freeze({ minLat: 20.9, maxLat: 21.3, minLng: 78.9, maxLng: 79.3 });
export const NAGPUR_CENTER = Object.freeze({ lat: 21.1458, lng: 79.0882 });

export function isWithinNagpur(lat, lng) {
  const la = Number(lat);
  const ln = Number(lng);
  return (
    Number.isFinite(la) &&
    Number.isFinite(ln) &&
    la >= NAGPUR_BOUNDS.minLat &&
    la <= NAGPUR_BOUNDS.maxLat &&
    ln >= NAGPUR_BOUNDS.minLng &&
    ln <= NAGPUR_BOUNDS.maxLng
  );
}
