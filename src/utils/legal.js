/**
 * Legal parking hours, always evaluated in Asia/Kolkata (IST) - never in the
 * visitor's browser time zone. Mirrors private.is_legal_at() in the database.
 *
 * allowed_from / allowed_to:
 *   - both null            -> legal all day
 *   - from < to            -> same-day window, e.g. 10:00-21:00
 *   - from > to            -> overnight window, e.g. 22:00-07:00 (wraps midnight)
 * The end time is exclusive.
 */
export const NAGPUR_TIME_ZONE = 'Asia/Kolkata';

const MINUTES_PER_DAY = 24 * 60;

const kolkataFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: NAGPUR_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** Minutes since midnight in Asia/Kolkata for the given instant. */
export function kolkataMinutes(date = new Date()) {
  const parts = kolkataFormatter.formatToParts(date);
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? 0);
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
  return (hour % 24) * 60 + minute;
}

/** Parses 'HH:MM' or 'HH:MM:SS' to minutes since midnight; null for empty/invalid. */
export function parseTimeToMinutes(value) {
  if (value === null || value === undefined || value === '') return null;
  const match = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/.exec(String(value));
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

/** 'HH:MM' from minutes. */
export function minutesToHHMM(minutes) {
  const m = ((minutes % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** Human 12-hour label: 18:00 -> '6 PM', 18:30 -> '6:30 PM', 00:00 -> '12 AM'. */
export function formatTime12(value) {
  const minutes = typeof value === 'number' ? value : parseTimeToMinutes(value);
  if (minutes === null) return '';
  const h24 = Math.floor(minutes / 60);
  const mm = minutes % 60;
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return mm === 0 ? `${h12} ${suffix}` : `${h12}:${String(mm).padStart(2, '0')} ${suffix}`;
}

/**
 * @returns {{
 *   state: 'all_day' | 'legal' | 'not_legal' | 'invalid',
 *   legalNow: boolean,
 *   until: string | null,      // 'HH:MM' when the current legal window ends
 *   opensAt: string | null,    // 'HH:MM' when the next legal window starts
 *   minutesUntilChange: number | null,
 *   overnight: boolean
 * }}
 */
export function getLegalStatus(allowedFrom, allowedTo, now = new Date()) {
  const from = parseTimeToMinutes(allowedFrom);
  const to = parseTimeToMinutes(allowedTo);

  if (from === null && to === null) {
    return { state: 'all_day', legalNow: true, until: null, opensAt: null, minutesUntilChange: null, overnight: false };
  }
  // Fail closed: incomplete or zero-length windows are treated as not legal.
  if (from === null || to === null || from === to) {
    return { state: 'invalid', legalNow: false, until: null, opensAt: null, minutesUntilChange: null, overnight: false };
  }

  const current = kolkataMinutes(now);
  const overnight = from > to;
  const legalNow = overnight ? current >= from || current < to : current >= from && current < to;

  if (legalNow) {
    const minutesUntilChange = (to - current + MINUTES_PER_DAY) % MINUTES_PER_DAY;
    return { state: 'legal', legalNow: true, until: minutesToHHMM(to), opensAt: null, minutesUntilChange, overnight };
  }
  const minutesUntilChange = (from - current + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  return { state: 'not_legal', legalNow: false, until: null, opensAt: minutesToHHMM(from), minutesUntilChange, overnight };
}

/** Convenience: is the zone legal right now (Asia/Kolkata)? */
export function isLegalNow(zone, now = new Date()) {
  if (!zone) return false;
  return getLegalStatus(zone.allowed_from, zone.allowed_to, now).legalNow;
}

/** i18n descriptor for the legal badge: { key, params, tone }. */
export function legalLabel(status) {
  switch (status.state) {
    case 'all_day':
      return { key: 'legal.allDay', params: {}, tone: 'ok' };
    case 'legal':
      return { key: 'legal.until', params: { time: formatTime12(status.until) }, tone: 'ok' };
    case 'not_legal':
      return { key: 'legal.opensAt', params: { time: formatTime12(status.opensAt) }, tone: 'danger' };
    default:
      return { key: 'legal.notLegalNow', params: {}, tone: 'danger' };
  }
}

/** Is the zone temporarily closed by its partner/admin at `now`? */
export function isTemporarilyClosed(zone, now = new Date()) {
  if (!zone?.closed_until) return false;
  const until = new Date(zone.closed_until);
  return !Number.isNaN(until.getTime()) && until > now;
}
