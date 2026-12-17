import { describe, it, expect } from 'vitest';
import {
  kolkataMinutes,
  parseTimeToMinutes,
  formatTime12,
  getLegalStatus,
  isLegalNow,
  legalLabel,
  isTemporarilyClosed,
} from '../../src/utils/legal';

/** A Date whose wall-clock time in Asia/Kolkata (UTC+5:30) is hh:mm. */
const ist = (hh, mm = 0) => new Date(Date.UTC(2026, 0, 15, hh, mm) - 330 * 60 * 1000);

describe('Asia/Kolkata time', () => {
  it('converts UTC instants to IST minutes regardless of the machine time zone', () => {
    expect(kolkataMinutes(ist(0, 0))).toBe(0);
    expect(kolkataMinutes(ist(9, 15))).toBe(9 * 60 + 15);
    expect(kolkataMinutes(new Date('2026-01-15T18:30:00Z'))).toBe(0); // 00:00 IST next day
    expect(kolkataMinutes(new Date('2026-01-15T00:00:00Z'))).toBe(5 * 60 + 30);
  });

  it('parses HH:MM and HH:MM:SS, rejects invalid times', () => {
    expect(parseTimeToMinutes('07:30')).toBe(450);
    expect(parseTimeToMinutes('21:00:00')).toBe(1260);
    expect(parseTimeToMinutes('24:00')).toBeNull();
    expect(parseTimeToMinutes('7:30')).toBeNull();
    expect(parseTimeToMinutes('')).toBeNull();
    expect(parseTimeToMinutes(null)).toBeNull();
  });

  it('formats 12-hour labels', () => {
    expect(formatTime12('00:00')).toBe('12 AM');
    expect(formatTime12('12:00')).toBe('12 PM');
    expect(formatTime12('18:30')).toBe('6:30 PM');
    expect(formatTime12('07:00:00')).toBe('7 AM');
  });
});

describe('legal parking status (same-day window 10:00-21:00)', () => {
  const s = (h, m) => getLegalStatus('10:00', '21:00', ist(h, m));
  it('is not legal before the window and reports the opening time', () => {
    expect(s(9, 59)).toMatchObject({ state: 'not_legal', legalNow: false, opensAt: '10:00', minutesUntilChange: 1 });
  });
  it('is legal from the start time (inclusive)', () => {
    expect(s(10, 0)).toMatchObject({ state: 'legal', legalNow: true, until: '21:00' });
  });
  it('is not legal at the end time (exclusive)', () => {
    expect(s(21, 0).legalNow).toBe(false);
    expect(s(20, 59).legalNow).toBe(true);
  });
});

describe('legal parking status (overnight window 21:00-07:00)', () => {
  const s = (h, m) => getLegalStatus('21:00', '07:00:00', ist(h, m));
  it('is legal late evening and after midnight', () => {
    expect(s(21, 0)).toMatchObject({ legalNow: true, overnight: true, until: '07:00' });
    expect(s(23, 59).legalNow).toBe(true);
    expect(s(0, 0).legalNow).toBe(true);
    expect(s(6, 59).legalNow).toBe(true);
  });
  it('is not legal during the day', () => {
    expect(s(7, 0)).toMatchObject({ legalNow: false, opensAt: '21:00' });
    expect(s(12, 0).legalNow).toBe(false);
    expect(s(20, 59).legalNow).toBe(false);
  });
  it('computes minutes until the window ends across midnight', () => {
    expect(s(23, 0).minutesUntilChange).toBe(8 * 60);
  });
});

describe('special cases', () => {
  it('null hours mean legal all day', () => {
    expect(getLegalStatus(null, null, ist(3, 0))).toMatchObject({ state: 'all_day', legalNow: true });
  });
  it('fails closed for incomplete or zero-length windows', () => {
    expect(getLegalStatus('10:00', null).legalNow).toBe(false);
    expect(getLegalStatus('10:00', '10:00').state).toBe('invalid');
    expect(getLegalStatus('bad', '11:00').legalNow).toBe(false);
  });
  it('isLegalNow handles missing zones', () => {
    expect(isLegalNow(null)).toBe(false);
    expect(isLegalNow({ allowed_from: null, allowed_to: null })).toBe(true);
  });
  it('legalLabel returns i18n descriptors', () => {
    expect(legalLabel(getLegalStatus(null, null))).toEqual({ key: 'legal.allDay', params: {}, tone: 'ok' });
    expect(legalLabel(getLegalStatus('10:00', '21:00', ist(12, 0)))).toMatchObject({ key: 'legal.until', params: { time: '9 PM' } });
    expect(legalLabel(getLegalStatus('10:00', '21:00', ist(8, 0)))).toMatchObject({ key: 'legal.opensAt', params: { time: '10 AM' } });
  });
  it('detects temporary closures', () => {
    const now = new Date('2026-01-15T10:00:00Z');
    expect(isTemporarilyClosed({ closed_until: '2026-01-15T11:00:00Z' }, now)).toBe(true);
    expect(isTemporarilyClosed({ closed_until: '2026-01-15T09:00:00Z' }, now)).toBe(false);
    expect(isTemporarilyClosed({ closed_until: null }, now)).toBe(false);
  });
});
