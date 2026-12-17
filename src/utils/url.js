import { isWithinNagpur } from './distance';

/** Only same-origin relative paths are accepted as post-login redirects (open-redirect protection). */
export function safeInternalPath(value, fallback = '/') {
  if (typeof value !== 'string') return fallback;
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return fallback;
  // Reject control characters (CR/LF/NUL etc.) that could smuggle a different target.
  if ([...value].some((ch) => ch.charCodeAt(0) < 0x20)) return fallback;
  try {
    const url = new URL(value, 'https://parksmart.invalid');
    if (url.origin !== 'https://parksmart.invalid') return fallback;
    return url.pathname + url.search + url.hash;
  } catch {
    return fallback;
  }
}

/** Google Maps directions link built only from validated numeric coordinates. */
export function buildDirectionsUrl(lat, lng, vehicle = '2w') {
  if (!isWithinNagpur(lat, lng)) return null;
  const url = new URL('https://www.google.com/maps/dir/');
  url.searchParams.set('api', '1');
  url.searchParams.set('destination', `${Number(lat).toFixed(6)},${Number(lng).toFixed(6)}`);
  url.searchParams.set('travelmode', vehicle === '2w' ? 'two-wheeler' : 'driving');
  return url.toString();
}

export const QR_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function publicSiteUrl() {
  const configured = import.meta.env?.VITE_PUBLIC_SITE_URL;
  if (configured && /^https?:\/\/[^\s]+$/.test(configured)) return configured.replace(/\/+$/, '');
  return typeof window !== 'undefined' ? window.location.origin : '';
}

export function qrUrlForToken(token) {
  if (!QR_TOKEN_PATTERN.test(token)) throw new Error('invalid token');
  return `${publicSiteUrl()}/q/${token}`;
}

/**
 * Extracts a lane QR token from scanned text. Accepts only our own /q/<token>
 * URLs (same configured origin) or a bare token - never navigates to
 * arbitrary scanned URLs.
 */
export function parseScannedQr(text, allowedOrigins = [publicSiteUrl()]) {
  if (typeof text !== 'string') return null;
  const value = text.trim();
  if (QR_TOKEN_PATTERN.test(value)) return value;
  try {
    const url = new URL(value);
    if (!['https:', 'http:'].includes(url.protocol)) return null;
    if (!allowedOrigins.filter(Boolean).includes(url.origin)) return null;
    const match = /^\/q\/([A-Za-z0-9_-]{43})\/?$/.exec(url.pathname);
    return match ? match[1] : null;
  } catch {
    return null;
  }
}
