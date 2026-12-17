import { describe, it, expect } from 'vitest';
import { freshnessPoints, agreementPoints, trustTier, currentAvailability, computeTrustScore, trustInputFor } from '../../src/utils/trust';

const NOW = new Date('2026-01-15T10:00:00Z');
const ago = (min) => new Date(NOW.getTime() - min * 60000).toISOString();

describe('trust score components', () => {
  it('freshness: 30 / 20 / 10 / 0', () => {
    expect(freshnessPoints(0)).toBe(30);
    expect(freshnessPoints(14.9)).toBe(30);
    expect(freshnessPoints(15)).toBe(20);
    expect(freshnessPoints(29.9)).toBe(20);
    expect(freshnessPoints(30)).toBe(10);
    expect(freshnessPoints(59)).toBe(10);
    expect(freshnessPoints(60)).toBe(0);
    expect(freshnessPoints(null)).toBe(0);
  });

  it('agreement: up to 20 points, single report = 10', () => {
    expect(agreementPoints(0, 0)).toBe(0);
    expect(agreementPoints(1, 1)).toBe(10);
    expect(agreementPoints(4, 4)).toBe(20);
    expect(agreementPoints(4, 2)).toBe(10);
    expect(agreementPoints(3, 9)).toBe(20); // agreeing capped at total
  });

  it('tiers: >=80 high, >=50 medium, else low', () => {
    expect(trustTier(80)).toBe('high');
    expect(trustTier(79)).toBe('medium');
    expect(trustTier(50)).toBe('medium');
    expect(trustTier(49)).toBe('low');
  });
});

describe('computeTrustScore', () => {
  it('scores a perfect lane at 100', () => {
    const r = computeTrustScore(
      { verified: true, latestReportAt: ago(5), reports30m: 3, agreeing30m: 3, lastPartnerConfirmedAt: ago(10), openWrongInfo: 0 },
      NOW,
    );
    expect(r).toEqual({ score: 100, tier: 'high', breakdown: { verification: 40, freshness: 30, agreement: 20, partner: 10, complaints: 0 } });
  });

  it('subtracts 10 for unresolved wrong-information complaints', () => {
    const r = computeTrustScore({ verified: true, latestReportAt: ago(20), reports30m: 1, agreeing30m: 1, openWrongInfo: 2 }, NOW);
    expect(r.breakdown.complaints).toBe(-10);
    expect(r.score).toBe(40 + 20 + 10 - 10);
    expect(r.tier).toBe('medium');
  });

  it('ignores partner confirmations older than 60 minutes', () => {
    expect(computeTrustScore({ verified: true, lastPartnerConfirmedAt: ago(61) }, NOW).breakdown.partner).toBe(0);
  });

  it('never goes below 0 or above 100', () => {
    expect(computeTrustScore({ openWrongInfo: 1 }, NOW).score).toBe(0);
  });

  it('unverified lanes cannot reach high trust', () => {
    const r = computeTrustScore({ verified: false, latestReportAt: ago(1), reports30m: 5, agreeing30m: 5, lastPartnerConfirmedAt: ago(1) }, NOW);
    expect(r.score).toBe(60);
    expect(r.tier).not.toBe('high');
  });

  it('builds input from zone + status rows', () => {
    expect(trustInputFor({ verification_status: 'approved' }, { latest_report_at: 'x', reports_30m: 2, agreeing_30m: 1, open_wrong_info: 1 })).toMatchObject({
      verified: true,
      latestReportAt: 'x',
      reports30m: 2,
      agreeing30m: 1,
      openWrongInfo: 1,
    });
  });
});

describe('report expiry (30 minutes)', () => {
  it('shows recent reports as current', () => {
    expect(currentAvailability('limited', ago(29), NOW)).toMatchObject({ status: 'limited', stale: false });
  });
  it('treats reports of 30+ minutes as unknown ("Availability not confirmed.")', () => {
    expect(currentAvailability('available', ago(30), NOW)).toMatchObject({ status: 'unknown', stale: true });
    expect(currentAvailability('full', ago(90), NOW).status).toBe('unknown');
  });
  it('treats missing or invalid reports as unknown', () => {
    expect(currentAvailability(null, null, NOW)).toMatchObject({ status: 'unknown', stale: false });
    expect(currentAvailability('bogus', ago(1), NOW).status).toBe('unknown');
  });
});
