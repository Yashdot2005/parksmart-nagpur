import { describe, it, expect } from 'vitest';
import { can, canManageZone, validateRoleChange, homePathForRole, PUBLIC_SIGNUP_ROLES } from '../../src/utils/permissions';
import { canTransitionSubmission, canTransitionComplaint, canTransitionClaim, isSubmissionEditableByContributor } from '../../src/utils/transitions';
import { checkReportAllowed, checkSubmissionAllowed, checkCheckInAllowed, loginLockout, LIMITS } from '../../src/utils/antiSpam';
import { normalizeError, errorMessageKey, serverFieldError, AppError } from '../../src/utils/errorHandler';
import { safeInternalPath, buildDirectionsUrl, parseScannedQr } from '../../src/utils/url';

const NOW = new Date('2026-01-15T10:00:00Z');
const ago = (min) => new Date(NOW.getTime() - min * 60000).toISOString();

describe('role permissions', () => {
  it('guests can only view', () => {
    expect(can(null, 'zone.view')).toBe(true);
    expect(can(null, 'zone.report')).toBe(false);
    expect(can(undefined, 'admin.access')).toBe(false);
  });
  it('drivers cannot submit lanes or access admin', () => {
    expect(can('driver', 'session.checkIn')).toBe(true);
    expect(can('driver', 'submission.create')).toBe(false);
    expect(can('driver', 'admin.access')).toBe(false);
  });
  it('contributors submit but are not admins', () => {
    expect(can('contributor', 'submission.create')).toBe(true);
    expect(can('contributor', 'admin.verify')).toBe(false);
    expect(can('contributor', 'partner.dashboard')).toBe(false);
  });
  it('partners have the partner dashboard; admins have everything', () => {
    expect(can('partner', 'partner.dashboard')).toBe(true);
    expect(can('partner', 'admin.users')).toBe(false);
    expect(can('admin', 'admin.users')).toBe(true);
    expect(can('admin', 'admin.qr')).toBe(true);
  });
  it('unknown permissions are denied (fail closed)', () => {
    expect(can('admin', 'does.not.exist')).toBe(false);
  });
  it('public sign-up can only request driver or contributor', () => {
    expect(PUBLIC_SIGNUP_ROLES).toEqual(['driver', 'contributor']);
  });
  it('home paths per role', () => {
    expect(homePathForRole('admin')).toBe('/admin');
    expect(homePathForRole('partner')).toBe('/partner');
    expect(homePathForRole(null)).toBe('/');
  });
});

describe('lane partner assignments', () => {
  const partner = { id: 'p1', role: 'partner', is_disabled: false };
  it('partners manage only their assigned lanes', () => {
    expect(canManageZone(partner, { partner_id: 'p1' })).toBe(true);
    expect(canManageZone(partner, { partner_id: 'p2' })).toBe(false);
    expect(canManageZone(partner, { partner_id: null })).toBe(false);
  });
  it('disabled partners and other roles cannot manage lanes; admins can', () => {
    expect(canManageZone({ ...partner, is_disabled: true }, { partner_id: 'p1' })).toBe(false);
    expect(canManageZone({ id: 'p1', role: 'driver' }, { partner_id: 'p1' })).toBe(false);
    expect(canManageZone({ id: 'a', role: 'admin' }, { partner_id: 'p1' })).toBe(true);
  });
});

describe('role change rules', () => {
  const admin = { id: 'a', role: 'admin' };
  it('blocks non-admins, self changes and no-op changes', () => {
    expect(validateRoleChange({ actor: { id: 'x', role: 'contributor' }, target: { id: 'y', role: 'driver' }, newRole: 'admin' })).toBe('validation.roleChangeNotAllowed');
    expect(validateRoleChange({ actor: admin, target: admin, newRole: 'driver' })).toBe('validation.cannotChangeOwnRole');
    expect(validateRoleChange({ actor: admin, target: { id: 'y', role: 'driver' }, newRole: 'driver' })).toBe('validation.roleUnchanged');
    expect(validateRoleChange({ actor: admin, target: { id: 'y', role: 'driver' }, newRole: 'superuser' })).toBe('validation.roleRequired');
  });
  it('allows a valid change', () => {
    expect(validateRoleChange({ actor: admin, target: { id: 'y', role: 'driver' }, newRole: 'partner' })).toBeNull();
  });
});

describe('submission / complaint / claim transitions', () => {
  it('submissions', () => {
    expect(canTransitionSubmission('pending', 'under_review')).toBe(true);
    expect(canTransitionSubmission('needs_info', 'pending')).toBe(true);
    expect(canTransitionSubmission('approved', 'rejected')).toBe(false);
    expect(canTransitionSubmission('rejected', 'approved')).toBe(false);
    expect(canTransitionSubmission('nope', 'approved')).toBe(false);
    expect(isSubmissionEditableByContributor('pending')).toBe(true);
    expect(isSubmissionEditableByContributor('under_review')).toBe(false);
  });
  it('complaints and claims', () => {
    expect(canTransitionComplaint('open', 'resolved')).toBe(true);
    expect(canTransitionComplaint('resolved', 'open')).toBe(false);
    expect(canTransitionClaim('pending', 'approved')).toBe(true);
    expect(canTransitionClaim('approved', 'revoked')).toBe(true);
    expect(canTransitionClaim('rejected', 'approved')).toBe(false);
  });
});

describe('anti-spam rules', () => {
  it('2-minute cooldown per lane', () => {
    const r = checkReportAllowed([{ zone_id: 'z', created_at: ago(1) }], 'z', NOW);
    expect(r).toMatchObject({ ok: false, reason: 'zone_cooldown' });
    expect(r.retryAfterSec).toBe(60);
    expect(checkReportAllowed([{ zone_id: 'z', created_at: ago(3) }], 'z', NOW).ok).toBe(true);
    expect(checkReportAllowed([{ zone_id: 'other', created_at: ago(1) }], 'z', NOW).ok).toBe(true);
  });
  it('hourly report limit', () => {
    const reports = Array.from({ length: LIMITS.REPORTS_PER_HOUR }, (_, i) => ({ zone_id: `z${i}`, created_at: ago(5 + i) }));
    expect(checkReportAllowed(reports, 'new', NOW)).toMatchObject({ ok: false, reason: 'hourly_limit' });
  });
  it('daily submission limit', () => {
    const subs = Array.from({ length: 5 }, () => ({ created_at: ago(60) }));
    expect(checkSubmissionAllowed(subs, NOW)).toEqual({ ok: false, reason: 'daily_submissions' });
    expect(checkSubmissionAllowed(subs.slice(0, 4), NOW).ok).toBe(true);
  });
  it('one open session per driver and hourly check-in limit', () => {
    expect(checkCheckInAllowed([{ checked_in_at: ago(10), checked_out_at: null }], NOW)).toEqual({ ok: false, reason: 'session_open' });
    const many = Array.from({ length: 10 }, () => ({ checked_in_at: ago(10), checked_out_at: ago(5) }));
    expect(checkCheckInAllowed(many, NOW)).toEqual({ ok: false, reason: 'checkin_limit' });
    expect(checkCheckInAllowed([], NOW).ok).toBe(true);
  });
  it('login lockout after 5 recent failures with backoff', () => {
    const now = NOW.getTime();
    expect(loginLockout([now - 1000, now - 2000], now).locked).toBe(false);
    const five = [1, 2, 3, 4, 5].map((s) => now - s * 1000);
    expect(loginLockout(five, now)).toEqual({ locked: true, retryAfterSec: 29 });
    expect(loginLockout(five, now + 60_000).locked).toBe(false);
  });
});

describe('error handling', () => {
  it('maps RPC business errors without leaking details', () => {
    const err = { code: 'P0001', message: 'rate_limited', details: 'zone_cooldown' };
    expect(normalizeError(err)).toBeInstanceOf(AppError);
    expect(errorMessageKey(err)).toBe('errors.reportCooldown');
    expect(errorMessageKey({ code: '42501', message: 'permission denied for table profiles' })).toBe('errors.forbidden');
    expect(errorMessageKey(new Error('relation "x" does not exist'))).toBe('errors.unknown');
    expect(errorMessageKey({ code: 'invalid_credentials', message: 'Invalid login credentials' })).toBe('auth.invalidCredentials');
  });
  it('maps field errors to form fields', () => {
    expect(serverFieldError({ code: 'P0001', message: 'invalid_input', details: 'lane_name' }, { lane_name: 'laneName' })).toEqual({
      field: 'laneName',
      messageKey: 'errors.fieldRejected',
    });
    expect(serverFieldError({ code: 'P0001', message: 'duplicate', details: 'location' }, { location: 'latitude' })).toEqual({
      field: 'latitude',
      messageKey: 'validation.duplicateLocation',
    });
    expect(serverFieldError({ code: 'P0001', message: 'forbidden' }, {})).toBeNull();
  });
});

describe('URL safety', () => {
  it('accepts only same-origin relative redirect paths', () => {
    expect(safeInternalPath('/admin?x=1#h')).toBe('/admin?x=1#h');
    expect(safeInternalPath('https://evil.example')).toBe('/');
    expect(safeInternalPath('//evil.example')).toBe('/');
    expect(safeInternalPath('/\\evil.example')).toBe('/');
    expect(safeInternalPath('/ok\r\nLocation: x')).toBe('/');
    expect(safeInternalPath(null, '/home')).toBe('/home');
  });
  it('builds directions links only for Nagpur coordinates', () => {
    expect(buildDirectionsUrl(21.14, 79.08)).toMatch(/^https:\/\/www\.google\.com\/maps\/dir\/\?api=1&destination=21\.140000%2C79\.080000/);
    expect(buildDirectionsUrl(0, 0)).toBeNull();
  });
  it('accepts only our own QR URLs or bare tokens', () => {
    const token = 'A'.repeat(43);
    expect(parseScannedQr(token)).toBe(token);
    expect(parseScannedQr(`https://parksmart.example/q/${token}`, ['https://parksmart.example'])).toBe(token);
    expect(parseScannedQr(`https://evil.example/q/${token}`, ['https://parksmart.example'])).toBeNull();
    // eslint-disable-next-line no-script-url -- deliberate malicious input for this security test
    expect(parseScannedQr('javascript:alert(1)')).toBeNull();
    expect(parseScannedQr('short')).toBeNull();
  });
});
