/**
 * Consistent error handling. Raw database / network errors are NEVER shown to
 * users: they are mapped to a short translated message key, and (for field
 * errors) to the form field that caused them.
 */
export class AppError extends Error {
  constructor(code, { field = null, cause = null, retryAfterSec = null } = {}) {
    super(code);
    this.name = 'AppError';
    this.code = code;
    this.field = field;
    this.retryAfterSec = retryAfterSec;
    if (cause) this.cause = cause;
  }
}

/** Business error codes raised by supabase/functions.sql -> i18n keys. */
export const ERROR_MESSAGE_KEYS = Object.freeze({
  not_authenticated: 'errors.notAuthenticated',
  account_disabled: 'errors.accountDisabled',
  forbidden: 'errors.forbidden',
  invalid_input: 'errors.invalidInput',
  not_found: 'errors.notFound',
  duplicate: 'errors.duplicate',
  rate_limited: 'errors.rateLimited',
  invalid_state: 'errors.invalidState',
  session_open: 'errors.sessionOpen',
  no_open_session: 'errors.noOpenSession',
  qr_invalid: 'errors.qrInvalid',
  not_legal_now: 'errors.notLegalNow',
  zone_closed: 'errors.zoneClosed',
  vehicle_not_allowed: 'errors.vehicleNotAllowed',
  zone_already_assigned: 'errors.zoneAlreadyAssigned',
  cannot_change_self: 'errors.cannotChangeSelf',
  last_admin: 'errors.lastAdmin',
  network: 'errors.network',
  timeout: 'errors.timeout',
  offline: 'errors.offline',
  storage: 'errors.storage',
  upload_failed: 'errors.uploadFailed',
  not_configured: 'errors.notConfigured',
  session_expired: 'errors.sessionExpired',
  invalid_credentials: 'auth.invalidCredentials',
  email_not_confirmed: 'auth.emailNotConfirmed',
  weak_password: 'validation.passwordComplexity',
  email_taken: 'auth.genericSignUp',
  auth_rate_limited: 'errors.authRateLimited',
  unknown: 'errors.unknown',
});

/** Specific rate-limit details -> messages. */
const RATE_LIMIT_KEYS = Object.freeze({
  zone_cooldown: 'errors.reportCooldown',
  hourly_limit: 'errors.reportHourly',
  daily_submissions: 'errors.submissionDaily',
  checkin_limit: 'errors.checkinLimit',
  pending_claims: 'errors.pendingClaims',
  daily_complaints: 'errors.complaintDaily',
});

const KNOWN_CODES = new Set(Object.keys(ERROR_MESSAGE_KEYS));

/** Normalises anything thrown by fetch / supabase-js / our RPC layer into AppError. */
export function normalizeError(err) {
  if (err instanceof AppError) return err;
  if (!err) return new AppError('unknown');

  if (typeof navigator !== 'undefined' && navigator.onLine === false) return new AppError('offline', { cause: err });

  const message = String(err.message || '');
  const code = String(err.code || '');
  const detail = typeof err.details === 'string' ? err.details : typeof err.detail === 'string' ? err.detail : '';
  const field = detail && /^[a-z_0-9]+$/.test(detail) ? detail : null;

  // Our own RPC business errors (SQLSTATE P0001, message = machine code)
  if (code === 'P0001' && KNOWN_CODES.has(message)) return new AppError(message, { field, cause: err });

  // PostgREST / Postgres
  if (code === '42501' || code === 'PGRST301' || err.status === 403) return new AppError('forbidden', { cause: err });
  if (code === '23505') return new AppError('duplicate', { field, cause: err });
  if (code === '23514' || code === '22P02' || code === '22023' || code === '23502') return new AppError('invalid_input', { cause: err });
  if (code === 'PGRST116') return new AppError('not_found', { cause: err });
  if (code === 'PGRST303' || err.status === 401) return new AppError('session_expired', { cause: err });

  // Supabase Auth (error.code values from @supabase/auth-js)
  if (code === 'invalid_credentials' || /invalid login credentials/i.test(message)) return new AppError('invalid_credentials', { cause: err });
  if (code === 'email_not_confirmed') return new AppError('email_not_confirmed', { cause: err });
  if (code === 'weak_password') return new AppError('weak_password', { field: 'password', cause: err });
  if (code === 'user_already_exists' || code === 'email_exists') return new AppError('email_taken', { cause: err });
  if (code === 'over_request_rate_limit' || code === 'over_email_send_rate_limit' || err.status === 429) {
    return new AppError('auth_rate_limited', { cause: err });
  }

  // Storage
  if (err.name === 'StorageError' || err.name === 'StorageApiError') return new AppError('storage', { cause: err });

  // Network
  if (err.name === 'AbortError' || /timeout/i.test(message)) return new AppError('timeout', { cause: err });
  if (err.name === 'TypeError' && /fetch|network|load failed/i.test(message)) return new AppError('network', { cause: err });
  if (/Failed to fetch|NetworkError/i.test(message)) return new AppError('network', { cause: err });

  if (KNOWN_CODES.has(message)) return new AppError(message, { field, cause: err });
  return new AppError('unknown', { cause: err });
}

/** i18n key for any error. */
export function errorMessageKey(err) {
  const e = normalizeError(err);
  if (e.code === 'rate_limited' && e.field && RATE_LIMIT_KEYS[e.field]) return RATE_LIMIT_KEYS[e.field];
  if (e.code === 'duplicate' && e.field) return 'validation.duplicateLocation';
  return ERROR_MESSAGE_KEYS[e.code] || ERROR_MESSAGE_KEYS.unknown;
}

/** Field-specific server messages (shown inline under the field). */
const FIELD_ERROR_KEYS = Object.freeze({
  invalid_input: 'errors.fieldRejected',
  duplicate: 'validation.duplicateLocation',
});

/**
 * Maps a server error onto a form field when possible.
 * @param {Record<string,string>} fieldMap  db field name -> form field name
 * @returns {{ field: string, messageKey: string } | null}
 */
export function serverFieldError(err, fieldMap = {}) {
  const e = normalizeError(err);
  if (!e.field || !FIELD_ERROR_KEYS[e.code]) return null;
  const field = fieldMap[e.field];
  if (!field) return null;
  return { field, messageKey: FIELD_ERROR_KEYS[e.code] };
}

/** Rejects if the promise does not settle within `ms`. */
export function withTimeout(promise, ms = 15000) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new AppError('timeout')), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/** Development-only logging; never logs in production builds. */
export function logError(context, err) {
  if (import.meta.env?.DEV) {
    console.error(`[ParkSmart] ${context}`, err);
  }
}
