/**
 * Reusable Zod schemas for every form. Messages are i18n KEYS (translated by
 * <FieldError/>), each a single short line. The database re-validates all of
 * these rules (constraints + RPC checks) - see docs/FORM_VALIDATION.md.
 */
import { z } from 'zod';
import { NAGPUR_BOUNDS } from './distance';
import { PUBLIC_SIGNUP_ROLES, ALL_ROLES } from './permissions';
import { fromKolkataLocalInput } from './format';

export const AREAS = Object.freeze(['Sitabuldi', 'Dharampeth', 'Sadar']);
export const VEHICLES = Object.freeze(['2w', '4w']);
export const LANGUAGES = Object.freeze(['en', 'hi', 'mr']);
export const AVAILABILITY = Object.freeze(['available', 'limited', 'full', 'unknown']);
export const PARTNER_STATUSES = Object.freeze(['available', 'limited', 'full']);
export const COMPLAINT_CATEGORIES = Object.freeze([
  'wrong_info',
  'illegal_parking',
  'blocked_lane',
  'safety',
  'partner_conduct',
  'app_issue',
  'other',
]);
export const RELATIONSHIPS = Object.freeze(['owner', 'manager', 'employee', 'association']);
export const VERIFICATION_STATUSES = Object.freeze(['pending', 'under_review', 'approved', 'rejected']);

export const MAX_PHOTOS = 3;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const ALLOWED_IMAGE_TYPES = Object.freeze({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' });
export const CAPACITY_MIN = 0;
export const CAPACITY_MAX = 200;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_RE = /^[6-9]\d{9}$/;
const NAME_RE = /^[\p{L}\p{M} .'-]+$/u;
const LANE_NAME_RE = /^[\p{L}\p{M}\p{N} .,'()/&-]+$/u;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/* ------------------------------------------------------------------ */
/* Field builders                                                       */
/* ------------------------------------------------------------------ */

const requiredString = (requiredKey) => z.string({ error: requiredKey }).trim().min(1, requiredKey);

/**
 * Object-level refinements normally run only after every field is valid. These
 * `when` guards let cross-field errors (password mismatch, capacity) appear
 * immediately alongside other field errors.
 */
const bothPasswordsTyped = (payload) =>
  typeof payload.value?.password === 'string' && typeof payload.value?.confirmPassword === 'string' && payload.value.confirmPassword.length > 0;
const capacitiesTyped = (payload) => payload.value?.capacity2w !== undefined && payload.value?.capacity4w !== undefined;

export const emailField = requiredString('validation.emailRequired')
  .max(254, 'validation.emailInvalid')
  .regex(EMAIL_RE, 'validation.emailInvalid');

export const passwordField = z
  .string({ error: 'validation.passwordRequired' })
  .min(1, 'validation.passwordRequired')
  .min(8, 'validation.passwordMin')
  .max(72, 'validation.passwordMax')
  .regex(/[a-z]/, 'validation.passwordComplexity')
  .regex(/[A-Z]/, 'validation.passwordComplexity')
  .regex(/\d/, 'validation.passwordComplexity');

export const fullNameField = requiredString('validation.fullNameRequired')
  .min(2, 'validation.fullNameMin')
  .max(80, 'validation.fullNameMax')
  .regex(NAME_RE, 'validation.fullNameInvalid');

export const phoneField = requiredString('validation.phoneRequired').regex(PHONE_RE, 'validation.phoneInvalid');

export const optionalPhoneField = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v ? v : ''))
  .refine((v) => v === '' || PHONE_RE.test(v), 'validation.phoneInvalid');

const optionalText = (max, key) =>
  z
    .string()
    .trim()
    .max(max, key)
    .optional()
    .transform((v) => v || '');

const enumField = (values, key) =>
  z.preprocess((v) => (v === '' || v === null ? undefined : v), z.enum(values, { error: key }));

/** Numbers from text inputs; '' -> required error, NaN -> number error. */
export function numberField({ requiredKey, numberKey, min, max, rangeKey, integer = true }) {
  let schema = z.number({ error: (issue) => (issue.input === undefined ? requiredKey : numberKey) });
  if (integer) schema = schema.int(numberKey);
  schema = schema.min(min, rangeKey).max(max, rangeKey);
  return z.preprocess((v) => {
    if (v === '' || v === null || v === undefined) return undefined;
    if (typeof v === 'number') return v;
    const s = String(v).trim();
    return s === '' ? undefined : Number(s);
  }, schema);
}

export const capacityField = numberField({
  requiredKey: 'validation.capacityRequired',
  numberKey: 'validation.capacityWholeNumber',
  rangeKey: 'validation.capacityRange',
  min: CAPACITY_MIN,
  max: CAPACITY_MAX,
});

export const latitudeField = numberField({
  requiredKey: 'validation.locationRequired',
  numberKey: 'validation.latitudeInvalid',
  rangeKey: 'validation.locationOutsideNagpur',
  min: NAGPUR_BOUNDS.minLat,
  max: NAGPUR_BOUNDS.maxLat,
  integer: false,
});

export const longitudeField = numberField({
  requiredKey: 'validation.locationRequired',
  numberKey: 'validation.longitudeInvalid',
  rangeKey: 'validation.locationOutsideNagpur',
  min: NAGPUR_BOUNDS.minLng,
  max: NAGPUR_BOUNDS.maxLng,
  integer: false,
});

export const laneNameField = requiredString('validation.laneNameRequired')
  .min(3, 'validation.laneNameMin')
  .max(120, 'validation.laneNameMax')
  .regex(LANE_NAME_RE, 'validation.laneNameInvalid');

export const areaField = enumField(AREAS, 'validation.areaRequired');
export const vehicleField = enumField(VEHICLES, 'validation.vehicleRequired');
export const uuidField = (key) => z.string({ error: key }).regex(UUID_RE, key);

const timeField = z
  .string()
  .optional()
  .transform((v) => v || '')
  .refine((v) => v === '' || TIME_RE.test(v), 'validation.timeInvalid');

/* ------------------------------------------------------------------ */
/* Images                                                               */
/* ------------------------------------------------------------------ */

/** Synchronous checks on a File: type, extension and size. Returns an i18n key or null. */
export function validateImageFile(file) {
  if (!file || typeof file !== 'object' || typeof file.size !== 'number') return 'validation.photoInvalid';
  const ext = String(file.name || '')
    .split('.')
    .pop()
    .toLowerCase();
  const typeOk = Object.prototype.hasOwnProperty.call(ALLOWED_IMAGE_TYPES, file.type);
  const extOk = ['jpg', 'jpeg', 'png', 'webp'].includes(ext);
  if (!typeOk || !extOk) return 'validation.photoType';
  if (file.size <= 0) return 'validation.photoInvalid';
  if (file.size > MAX_IMAGE_BYTES) return 'validation.photoSize';
  return null;
}

/**
 * Verifies the real file content (magic bytes), not just the name or MIME header.
 * @returns {Promise<'jpg'|'png'|'webp'|null>}
 */
export async function sniffImageType(file) {
  const buf = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((b, i) => buf[i] === b)) return 'png';
  if (
    buf.length >= 12 &&
    String.fromCharCode(...buf.slice(0, 4)) === 'RIFF' &&
    String.fromCharCode(...buf.slice(8, 12)) === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

/** photos: [{ kind: 'existing', path } | { kind: 'new', file, id }] */
export const photoListField = z
  .array(z.any(), { error: 'validation.photoRequired' })
  .superRefine((items, ctx) => {
    if (!items || items.length < 1) {
      ctx.addIssue({ code: 'custom', message: 'validation.photoRequired' });
      return;
    }
    if (items.length > MAX_PHOTOS) {
      ctx.addIssue({ code: 'custom', message: 'validation.photoMax' });
      return;
    }
    for (const item of items) {
      if (item?.kind === 'existing') continue;
      const key = validateImageFile(item?.file);
      if (key) {
        ctx.addIssue({ code: 'custom', message: key });
        return;
      }
    }
  });

/* ------------------------------------------------------------------ */
/* Auth & profile                                                       */
/* ------------------------------------------------------------------ */

export const loginSchema = z.object({
  email: emailField,
  password: z.string({ error: 'validation.passwordRequired' }).min(1, 'validation.passwordRequired'),
});

export const registerSchema = z
  .object({
    fullName: fullNameField,
    email: emailField,
    phone: optionalPhoneField,
    role: enumField(PUBLIC_SIGNUP_ROLES, 'validation.accountTypeRequired'),
    password: passwordField,
    confirmPassword: z.string({ error: 'validation.confirmPasswordRequired' }).min(1, 'validation.confirmPasswordRequired'),
    acceptPrivacy: z.literal(true, { error: 'validation.acceptPrivacy' }),
  })
  .refine((v) => v.password === v.confirmPassword, { path: ['confirmPassword'], message: 'validation.passwordMismatch', when: bothPasswordsTyped });

export const forgotPasswordSchema = z.object({ email: emailField });

export const resetPasswordSchema = z
  .object({
    password: passwordField,
    confirmPassword: z.string({ error: 'validation.confirmPasswordRequired' }).min(1, 'validation.confirmPasswordRequired'),
  })
  .refine((v) => v.password === v.confirmPassword, { path: ['confirmPassword'], message: 'validation.passwordMismatch', when: bothPasswordsTyped });

export const profileSchema = z.object({
  fullName: fullNameField,
  phone: optionalPhoneField,
  preferredVehicle: vehicleField,
  preferredLanguage: enumField(LANGUAGES, 'validation.languageRequired'),
});

export const deleteAccountSchema = z.object({
  confirmText: z
    .string()
    .trim()
    .refine((v) => v === 'DELETE', 'validation.deleteConfirm'),
});

/* ------------------------------------------------------------------ */
/* Parking                                                              */
/* ------------------------------------------------------------------ */

const submissionBase = z.object({
  laneName: laneNameField,
  area: areaField,
  latitude: latitudeField,
  longitude: longitudeField,
  capacity2w: capacityField,
  capacity4w: capacityField,
  restrictions: optionalText(500, 'validation.restrictionsMax'),
  roadNotes: optionalText(500, 'validation.notesMax'),
  observations: optionalText(1000, 'validation.observationsMax'),
  photos: photoListField,
});

const capacityAtLeastOne = (v) => (Number(v.capacity2w) || 0) + (Number(v.capacity4w) || 0) > 0;

export const submissionSchema = submissionBase.refine(capacityAtLeastOne, {
  path: ['capacity2w'],
  message: 'validation.capacityAtLeastOne',
  when: capacitiesTyped,
});

/** Edit form; a response is required when the admin requested more information. */
export const makeEditSubmissionSchema = ({ needsInfo }) =>
  submissionBase
    .extend({
      response: needsInfo
        ? requiredString('validation.responseRequired').min(5, 'validation.responseMin').max(1000, 'validation.responseMax')
        : optionalText(1000, 'validation.responseMax'),
    })
    .refine(capacityAtLeastOne, { path: ['capacity2w'], message: 'validation.capacityAtLeastOne', when: capacitiesTyped });

export const reportSchema = z.object({
  status: enumField(AVAILABILITY, 'validation.availabilityRequired'),
  note: optionalText(200, 'validation.noteMax'),
});

export const partnerConfirmSchema = z.object({
  status: enumField(PARTNER_STATUSES, 'validation.availabilityRequired'),
});

export const closureSchema = z
  .object({
    closedUntil: requiredString('validation.closureUntilRequired'),
    reason: requiredString('validation.closureReasonRequired').min(5, 'validation.reasonMin').max(200, 'validation.reasonMax'),
  })
  .superRefine((v, ctx) => {
    const until = fromKolkataLocalInput(v.closedUntil);
    if (!until) {
      ctx.addIssue({ code: 'custom', path: ['closedUntil'], message: 'validation.dateInvalid' });
      return;
    }
    const now = Date.now();
    if (until.getTime() <= now) ctx.addIssue({ code: 'custom', path: ['closedUntil'], message: 'validation.closureFuture' });
    else if (until.getTime() > now + 7 * 24 * 3600 * 1000) {
      ctx.addIssue({ code: 'custom', path: ['closedUntil'], message: 'validation.closureMax7Days' });
    }
  });

export const complaintSchema = z.object({
  zoneId: z
    .string()
    .optional()
    .transform((v) => v || '')
    .refine((v) => v === '' || UUID_RE.test(v), 'validation.laneInvalid'),
  category: enumField(COMPLAINT_CATEGORIES, 'validation.categoryRequired'),
  description: requiredString('validation.descriptionRequired')
    .min(10, 'validation.descriptionMin')
    .max(1000, 'validation.descriptionMax'),
});

export const partnerClaimSchema = z.object({
  zoneId: uuidField('validation.laneRequired'),
  shopName: requiredString('validation.shopNameRequired').min(2, 'validation.shopNameMin').max(120, 'validation.shopNameMax'),
  contactPhone: phoneField,
  relationship: enumField(RELATIONSHIPS, 'validation.relationshipRequired'),
  message: optionalText(500, 'validation.messageMax'),
  confirm: z.literal(true, { error: 'validation.claimConfirm' }),
});

/* ------------------------------------------------------------------ */
/* Admin                                                                */
/* ------------------------------------------------------------------ */

const legalHours = (v, ctx) => {
  if (v.legalAllDay) return;
  if (!v.allowedFrom) ctx.addIssue({ code: 'custom', path: ['allowedFrom'], message: 'validation.timeRequired' });
  if (!v.allowedTo) ctx.addIssue({ code: 'custom', path: ['allowedTo'], message: 'validation.timeRequired' });
  if (v.allowedFrom && v.allowedTo && v.allowedFrom === v.allowedTo) {
    ctx.addIssue({ code: 'custom', path: ['allowedTo'], message: 'validation.hoursSame' });
  }
};

const zoneCore = {
  name: laneNameField,
  area: areaField,
  latitude: latitudeField,
  longitude: longitudeField,
  capacity2w: capacityField,
  capacity4w: capacityField,
  legalAllDay: z.boolean(),
  allowedFrom: timeField,
  allowedTo: timeField,
  restrictions: optionalText(500, 'validation.restrictionsMax'),
};

export const approvalSchema = z
  .object({
    ...zoneCore,
    confirmLegal: z.literal(true, { error: 'validation.confirmLegal' }),
  })
  .superRefine(legalHours)
  .refine(capacityAtLeastOne, { path: ['capacity2w'], message: 'validation.capacityAtLeastOne', when: capacitiesTyped });

export const zoneEditSchema = z
  .object({
    ...zoneCore,
    roadNotes: optionalText(500, 'validation.notesMax'),
    isActive: z.boolean(),
    verificationStatus: enumField(VERIFICATION_STATUSES, 'validation.verificationStatusRequired'),
  })
  .superRefine(legalHours)
  .refine(capacityAtLeastOne, { path: ['capacity2w'], message: 'validation.capacityAtLeastOne', when: capacitiesTyped })
  .refine((v) => !v.isActive || v.verificationStatus === 'approved', {
    path: ['isActive'],
    message: 'validation.activeRequiresApproval',
  });

export const rejectionSchema = z.object({
  reason: requiredString('validation.rejectionReasonRequired')
    .min(10, 'validation.rejectionReasonMin')
    .max(500, 'validation.reasonMax'),
});

export const requestInfoSchema = z.object({
  note: requiredString('validation.infoRequestRequired').min(10, 'validation.infoRequestMin').max(500, 'validation.reasonMax'),
});

export const claimDecisionSchema = z
  .object({
    decision: enumField(['approve', 'reject'], 'validation.decisionRequired'),
    reason: optionalText(500, 'validation.reasonMax'),
  })
  .refine((v) => v.decision !== 'reject' || v.reason.length >= 5, { path: ['reason'], message: 'validation.decisionReasonRequired' });

export const complaintResolutionSchema = z
  .object({
    status: enumField(['in_review', 'resolved', 'dismissed'], 'validation.complaintStatusRequired'),
    note: optionalText(500, 'validation.reasonMax'),
  })
  .refine((v) => v.status === 'in_review' || v.note.length >= 5, { path: ['note'], message: 'validation.resolutionNoteRequired' });

/** Role management - includes permission rules (cannot change self, must differ). */
export const makeUserRoleSchema = ({ actorId, target }) =>
  z
    .object({
      role: enumField(ALL_ROLES, 'validation.roleRequired'),
      reason: requiredString('validation.reasonRequired').min(5, 'validation.reasonMin').max(300, 'validation.reasonMax'),
    })
    .superRefine((v, ctx) => {
      if (target && actorId === target.id) ctx.addIssue({ code: 'custom', path: ['role'], message: 'validation.cannotChangeOwnRole' });
      else if (target && v.role === target.role) ctx.addIssue({ code: 'custom', path: ['role'], message: 'validation.roleUnchanged' });
    });

export const disableUserSchema = z.object({
  reason: requiredString('validation.reasonRequired').min(5, 'validation.reasonMin').max(300, 'validation.reasonMax'),
});

export const qrSettingsSchema = z.object({
  zoneIds: z.array(z.string()).min(1, 'validation.selectAtLeastOneLane').max(100, 'validation.maxLanesPerBatch'),
  size: enumField(['small', 'medium', 'large'], 'validation.stickerSizeRequired'),
  errorCorrection: enumField(['L', 'M', 'Q', 'H'], 'validation.errorCorrectionRequired'),
  copies: numberField({
    requiredKey: 'validation.copiesRequired',
    numberKey: 'validation.copiesRange',
    rangeKey: 'validation.copiesRange',
    min: 1,
    max: 4,
  }),
  includeArea: z.boolean(),
  confirmRegenerate: z.literal(true, { error: 'validation.confirmRegenerate' }),
});

export const qrRevokeSchema = z.object({
  reason: requiredString('validation.reasonRequired').min(5, 'validation.reasonMin').max(300, 'validation.reasonMax'),
});

/** Utility for tests / non-form code: returns { ok, errors: { field: key } }. */
export function validate(schema, values) {
  const res = schema.safeParse(values);
  if (res.success) return { ok: true, data: res.data, errors: {} };
  const errors = {};
  for (const issue of res.error.issues) {
    const key = issue.path.join('.') || '_form';
    if (!errors[key]) errors[key] = issue.message;
  }
  return { ok: false, errors };
}
