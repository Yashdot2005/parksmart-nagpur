/**
 * Client-side permission map. This only decides what the UI SHOWS - every
 * sensitive operation is re-authorised in the database (RLS + RPC role checks).
 */
export const ROLES = Object.freeze({
  DRIVER: 'driver',
  CONTRIBUTOR: 'contributor',
  PARTNER: 'partner',
  ADMIN: 'admin',
});

export const ALL_ROLES = Object.freeze(['driver', 'contributor', 'partner', 'admin']);

/** The only roles a browser may request at public sign-up. */
export const PUBLIC_SIGNUP_ROLES = Object.freeze(['driver', 'contributor']);

const SIGNED_IN = ALL_ROLES;

export const PERMISSIONS = Object.freeze({
  'zone.view': ['guest', ...SIGNED_IN],
  'zone.report': SIGNED_IN,
  'zone.reportIncorrect': SIGNED_IN,
  'session.checkIn': SIGNED_IN,
  'session.history': SIGNED_IN,
  'favourite.manage': SIGNED_IN,
  'complaint.submit': SIGNED_IN,
  'profile.manage': SIGNED_IN,
  'notification.view': SIGNED_IN,
  'partner.claim': SIGNED_IN,
  'submission.create': ['contributor', 'partner', 'admin'],
  'submission.track': ['contributor', 'partner', 'admin'],
  'partner.dashboard': ['partner', 'admin'],
  'admin.access': ['admin'],
  'admin.verify': ['admin'],
  'admin.users': ['admin'],
  'admin.qr': ['admin'],
});

/** @param {string|null|undefined} role  null/undefined = guest */
export function can(role, permission) {
  const allowed = PERMISSIONS[permission];
  if (!allowed) return false; // unknown permission -> deny (fail closed)
  return allowed.includes(role || 'guest');
}

export function hasAnyRole(role, roles) {
  return Boolean(role) && roles.includes(role);
}

/** Partner may act only on lanes assigned to them; admins on all lanes. */
export function canManageZone(profile, zone) {
  if (!profile || !zone || profile.is_disabled) return false;
  if (profile.role === 'admin') return true;
  return profile.role === 'partner' && Boolean(zone.partner_id) && zone.partner_id === profile.id;
}

/** Validates an admin role change before it is sent (server re-validates). */
export function validateRoleChange({ actor, target, newRole }) {
  if (!actor || actor.role !== 'admin' || actor.is_disabled) return 'validation.roleChangeNotAllowed';
  if (!target) return 'validation.userRequired';
  if (actor.id === target.id) return 'validation.cannotChangeOwnRole';
  if (!ALL_ROLES.includes(newRole)) return 'validation.roleRequired';
  if (target.role === newRole) return 'validation.roleUnchanged';
  return null;
}

export function homePathForRole(role) {
  switch (role) {
    case 'admin':
      return '/admin';
    case 'partner':
      return '/partner';
    case 'contributor':
      return '/contributor';
    case 'driver':
      return '/dashboard';
    default:
      return '/';
  }
}
