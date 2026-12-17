import L from 'leaflet';
import { NAGPUR_BOUNDS, NAGPUR_CENTER } from '../../utils/distance';
import { AVAILABILITY_COLORS } from '../parking/Badges';

export const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const TILE_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
export const DEFAULT_CENTER = [NAGPUR_CENTER.lat, NAGPUR_CENTER.lng];
export const DEFAULT_ZOOM = 14;
export const MAX_BOUNDS = [
  [NAGPUR_BOUNDS.minLat, NAGPUR_BOUNDS.minLng],
  [NAGPUR_BOUNDS.maxLat, NAGPUR_BOUNDS.maxLng],
];

const iconCache = new Map();

/**
 * Marker icon built from a FIXED template - no user-provided text is ever
 * placed in the HTML (labels are rendered by React tooltips instead).
 */
export function markerIcon(status, { selected = false, notLegal = false } = {}) {
  const key = `${status}-${selected}-${notLegal}`;
  if (iconCache.has(key)) return iconCache.get(key);
  const color = (AVAILABILITY_COLORS[status] || AVAILABILITY_COLORS.unknown).hex;
  const size = selected ? 40 : 32;
  const ring = notLegal ? '#6B7C75' : '#FFFFFF';
  const icon = L.divIcon({
    className: 'ps-marker',
    iconSize: [size, size + 8],
    iconAnchor: [size / 2, size + 6],
    popupAnchor: [0, -size],
    html:
      `<svg width="${size}" height="${size + 8}" viewBox="0 0 32 40" aria-hidden="true">` +
      `<path d="M16 39s13-12.4 13-22.5C29 8.9 23.2 3 16 3S3 8.9 3 16.5C3 26.6 16 39 16 39z" fill="${color}" stroke="${ring}" stroke-width="${selected ? 3 : 2.2}"/>` +
      `<path d="M12 11h4.6c2.6 0 4.3 1.5 4.3 3.9s-1.7 3.9-4.3 3.9h-2.1V23H12V11zm2.5 2.2v3.4h1.9c1.1 0 1.8-.7 1.8-1.7s-.7-1.7-1.8-1.7h-1.9z" fill="#fff"/>` +
      (notLegal ? '<circle cx="25" cy="7" r="5" fill="#172B26"/><path d="M22.5 7h5" stroke="#fff" stroke-width="1.6"/>' : '') +
      '</svg>',
  });
  iconCache.set(key, icon);
  return icon;
}

export const userLocationIcon = L.divIcon({
  className: 'ps-user-marker',
  iconSize: [22, 22],
  iconAnchor: [11, 11],
  html: '<span class="ps-user-dot" aria-hidden="true"></span>',
});

export const pickerIcon = L.divIcon({
  className: 'ps-marker',
  iconSize: [36, 46],
  iconAnchor: [18, 44],
  html:
    '<svg width="36" height="46" viewBox="0 0 32 40" aria-hidden="true">' +
    '<path d="M16 39s13-12.4 13-22.5C29 8.9 23.2 3 16 3S3 8.9 3 16.5C3 26.6 16 39 16 39z" fill="#123C35" stroke="#fff" stroke-width="2.2"/>' +
    '<circle cx="16" cy="16" r="5" fill="#18A999"/></svg>',
});
