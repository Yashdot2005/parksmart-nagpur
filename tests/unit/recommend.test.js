import { describe, it, expect } from 'vitest';
import { RECOMMENDATION_WEIGHTS, distanceScore, vehicleCompatible, isRecommendable, scoreZone, rankZones, recommendTop } from '../../src/utils/recommend';
import { haversineMeters, formatDistance, isWithinNagpur } from '../../src/utils/distance';

const NOW = new Date('2026-01-15T06:30:00Z'); // 12:00 IST
const ago = (min) => new Date(NOW.getTime() - min * 60000).toISOString();
const USER = { lat: 21.1458, lng: 79.0882 };

const zone = (over = {}) => ({
  id: over.id || 'z',
  name: 'Z',
  latitude: 21.1458,
  longitude: 79.0882,
  capacity_2w: 10,
  capacity_4w: 4,
  allowed_from: null,
  allowed_to: null,
  verification_status: 'approved',
  is_active: true,
  closed_until: null,
  ...over,
});

describe('haversine distance', () => {
  it('is 0 for the same point and symmetric', () => {
    expect(haversineMeters(USER, USER)).toBe(0);
    const a = { lat: 21.14, lng: 79.08 };
    const b = { lat: 21.15, lng: 79.09 };
    expect(haversineMeters(a, b)).toBeCloseTo(haversineMeters(b, a), 6);
  });
  it('matches a known distance (~1.11 km per 0.01 deg latitude)', () => {
    expect(haversineMeters({ lat: 21.14, lng: 79.08 }, { lat: 21.15, lng: 79.08 })).toBeGreaterThan(1105);
    expect(haversineMeters({ lat: 21.14, lng: 79.08 }, { lat: 21.15, lng: 79.08 })).toBeLessThan(1115);
  });
  it('rejects invalid coordinates', () => {
    expect(haversineMeters({ lat: 'x', lng: 1 }, USER)).toBeNull();
    expect(haversineMeters({ lat: 95, lng: 1 }, USER)).toBeNull();
    expect(haversineMeters(null, USER)).toBeNull();
  });
  it('formats distances and checks Nagpur bounds', () => {
    expect(formatDistance(347)).toBe('350 m');
    expect(formatDistance(1234)).toBe('1.2 km');
    expect(isWithinNagpur(21.1458, 79.0882)).toBe(true);
    expect(isWithinNagpur(19.07, 72.87)).toBe(false);
  });
});

describe('recommendation scoring', () => {
  it('weights sum to 1 and match the specification', () => {
    expect(RECOMMENDATION_WEIGHTS).toEqual({ legal: 0.3, distance: 0.25, trust: 0.2, availability: 0.15, vehicle: 0.1 });
    expect(Object.values(RECOMMENDATION_WEIGHTS).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
  });
  it('distance score = max(0, 1 - m/800)', () => {
    expect(distanceScore(0)).toBe(1);
    expect(distanceScore(400)).toBe(0.5);
    expect(distanceScore(800)).toBe(0);
    expect(distanceScore(2000)).toBe(0);
    expect(distanceScore(null)).toBe(0);
  });
  it('vehicle compatibility uses capacities', () => {
    expect(vehicleCompatible(zone({ capacity_4w: 0 }), '4w')).toBe(false);
    expect(vehicleCompatible(zone({ capacity_2w: 0 }), '2w')).toBe(false);
    expect(vehicleCompatible(zone(), '2w')).toBe(true);
  });
  it('only approved + active zones are recommendable', () => {
    expect(isRecommendable(zone())).toBe(true);
    expect(isRecommendable(zone({ verification_status: 'pending' }))).toBe(false);
    expect(isRecommendable(zone({ is_active: false }))).toBe(false);
  });
  it('computes the weighted score with availability mapping', () => {
    const status = { latest_status: 'available', latest_report_at: ago(5), reports_30m: 1, agreeing_30m: 1 };
    const r = scoreZone(zone(), { userLocation: USER, vehicle: '2w', status, now: NOW });
    // trust = 40 + 30 + 10 = 80
    expect(r.components).toEqual({ legal: 1, distance: 1, trust: 0.8, availability: 1, vehicle: 1 });
    expect(r.score).toBeCloseTo(0.3 + 0.25 + 0.16 + 0.15 + 0.1, 3);
    expect(r.explanation.map((p) => p.key)).toEqual(['rec.verified', 'rec.away', 'rec.reportedAgo']);
  });
  it('maps limited=0.5, full=0, unknown/expired=0.3', () => {
    const score = (st, age) => scoreZone(zone(), { status: { latest_status: st, latest_report_at: ago(age) }, now: NOW }).components.availability;
    expect(score('limited', 1)).toBe(0.5);
    expect(score('full', 1)).toBe(0);
    expect(score('available', 45)).toBe(0.3);
  });
});

describe('ranking', () => {
  const zones = [
    zone({ id: 'far', latitude: 21.152, longitude: 79.0882 }),
    zone({ id: 'near', latitude: 21.146, longitude: 79.0882 }),
    zone({ id: 'illegal', allowed_from: '20:00', allowed_to: '23:00' }),
    zone({ id: 'closed', closed_until: ago(-60) }),
    zone({ id: 'pending', verification_status: 'pending' }),
    zone({ id: 'no4w', capacity_4w: 0 }),
  ];
  it('never recommends unverified lanes and pushes not-legal/closed lanes to the bottom', () => {
    const ids = rankZones(zones, { userLocation: USER, vehicle: '4w', now: NOW }).map((r) => r.zone.id);
    expect(ids).not.toContain('pending');
    expect(ids.slice(-2).sort()).toEqual(['closed', 'illegal']);
    expect(ids.indexOf('near')).toBeLessThan(ids.indexOf('far'));
    expect(ids.indexOf('no4w')).toBeGreaterThan(ids.indexOf('far')); // incompatible after compatible
  });
  it('recommendTop returns at most `limit` items', () => {
    expect(recommendTop(zones, { userLocation: USER, now: NOW }, 3)).toHaveLength(3);
  });
});
