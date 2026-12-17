import { describe, it, expect } from 'vitest';
import {
  validate,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  profileSchema,
  submissionSchema,
  makeEditSubmissionSchema,
  reportSchema,
  complaintSchema,
  partnerClaimSchema,
  closureSchema,
  approvalSchema,
  zoneEditSchema,
  rejectionSchema,
  makeUserRoleSchema,
  qrSettingsSchema,
  claimDecisionSchema,
  complaintResolutionSchema,
  deleteAccountSchema,
  validateImageFile,
  sniffImageType,
  MAX_IMAGE_BYTES,
} from '../../src/utils/validation';
import { toKolkataLocalInput } from '../../src/utils/format';

const file = (name, type, size = 1000) => ({ name, type, size });
const photo = (name = 'a.jpg', type = 'image/jpeg', size = 1000) => ({ kind: 'new', id: name, file: file(name, type, size) });

const validRegister = {
  fullName: 'Asha Patil',
  email: 'asha@example.com',
  phone: '',
  role: 'driver',
  password: 'Parking2025',
  confirmPassword: 'Parking2025',
  acceptPrivacy: true,
};

const validSubmission = {
  laneName: 'Back lane near Modi No. 3',
  area: 'Sitabuldi',
  latitude: '21.1446',
  longitude: '79.0868',
  capacity2w: '20',
  capacity4w: '0',
  restrictions: '',
  roadNotes: '',
  observations: '',
  photos: [photo()],
};

describe('required fields', () => {
  it('login requires email and password', () => {
    const r = validate(loginSchema, { email: '', password: '' });
    expect(r.errors.email).toBe('validation.emailRequired');
    expect(r.errors.password).toBe('validation.passwordRequired');
  });

  it('every required registration field reports its own one-line key', () => {
    const r = validate(registerSchema, {});
    expect(r.errors.fullName).toBe('validation.fullNameRequired');
    expect(r.errors.email).toBe('validation.emailRequired');
    expect(r.errors.role).toBe('validation.accountTypeRequired');
    expect(r.errors.password).toBe('validation.passwordRequired');
    expect(r.errors.acceptPrivacy).toBe('validation.acceptPrivacy');
  });
});

describe('email validation', () => {
  it.each(['plainaddress', 'a@b', 'a b@c.com', '@example.com'])('rejects %s', (email) => {
    expect(validate(loginSchema, { email, password: 'x' }).errors.email).toBe('validation.emailInvalid');
  });
  it('accepts and trims a valid email', () => {
    const r = validate(loginSchema, { email: '  user@example.co.in ', password: 'x' });
    expect(r.ok).toBe(true);
    expect(r.data.email).toBe('user@example.co.in');
  });
});

describe('password validation', () => {
  it('requires at least 8 characters', () => {
    expect(validate(registerSchema, { ...validRegister, password: 'Ab1', confirmPassword: 'Ab1' }).errors.password).toBe(
      'validation.passwordMin',
    );
  });
  it('requires upper, lower and digit', () => {
    expect(validate(registerSchema, { ...validRegister, password: 'parkingsmart', confirmPassword: 'parkingsmart' }).errors.password).toBe(
      'validation.passwordComplexity',
    );
  });
  it('passwords must match', () => {
    expect(validate(registerSchema, { ...validRegister, confirmPassword: 'Parking2026' }).errors.confirmPassword).toBe(
      'validation.passwordMismatch',
    );
    expect(validate(resetPasswordSchema, { password: 'Parking2025', confirmPassword: 'nope' }).errors.confirmPassword).toBe(
      'validation.passwordMismatch',
    );
  });
  it('accepts a strong matching password', () => {
    expect(validate(registerSchema, validRegister).ok).toBe(true);
  });
});

describe('phone validation', () => {
  it.each(['12345', '5876543210', '98765432100', 'abcdefghij'])('rejects %s', (phone) => {
    expect(validate(registerSchema, { ...validRegister, phone }).errors.phone).toBe('validation.phoneInvalid');
  });
  it('accepts a valid Indian mobile number and allows empty optional phone', () => {
    expect(validate(registerSchema, { ...validRegister, phone: '9876543210' }).ok).toBe(true);
    expect(validate(registerSchema, { ...validRegister, phone: '' }).ok).toBe(true);
  });
  it('is required on partner claims', () => {
    const r = validate(partnerClaimSchema, {
      zoneId: 'a0000000-0000-4000-8000-000000000001',
      shopName: 'Shop',
      contactPhone: '',
      relationship: 'owner',
      confirm: true,
    });
    expect(r.errors.contactPhone).toBe('validation.phoneRequired');
  });
});

describe('role permissions at signup', () => {
  it('only driver or contributor can be chosen publicly', () => {
    expect(validate(registerSchema, { ...validRegister, role: 'admin' }).errors.role).toBe('validation.accountTypeRequired');
    expect(validate(registerSchema, { ...validRegister, role: 'partner' }).errors.role).toBe('validation.accountTypeRequired');
    expect(validate(registerSchema, { ...validRegister, role: 'contributor' }).ok).toBe(true);
  });
});

describe('lengths, numbers and capacity limits', () => {
  it('lane name min/max length', () => {
    expect(validate(submissionSchema, { ...validSubmission, laneName: 'ab' }).errors.laneName).toBe('validation.laneNameMin');
    expect(validate(submissionSchema, { ...validSubmission, laneName: 'x'.repeat(121) }).errors.laneName).toBe('validation.laneNameMax');
    expect(validate(submissionSchema, { ...validSubmission, laneName: '<script>' }).errors.laneName).toBe('validation.laneNameInvalid');
  });
  it('capacity must be a whole number between 0 and 200', () => {
    expect(validate(submissionSchema, { ...validSubmission, capacity2w: '201' }).errors.capacity2w).toBe('validation.capacityRange');
    expect(validate(submissionSchema, { ...validSubmission, capacity2w: '-1' }).errors.capacity2w).toBe('validation.capacityRange');
    expect(validate(submissionSchema, { ...validSubmission, capacity2w: '2.5' }).errors.capacity2w).toBe('validation.capacityWholeNumber');
    expect(validate(submissionSchema, { ...validSubmission, capacity2w: 'abc' }).errors.capacity2w).toBe('validation.capacityWholeNumber');
    expect(validate(submissionSchema, { ...validSubmission, capacity2w: '' }).errors.capacity2w).toBe('validation.capacityRequired');
  });
  it('at least one vehicle type must have capacity', () => {
    expect(validate(submissionSchema, { ...validSubmission, capacity2w: '0', capacity4w: '0' }).errors.capacity2w).toBe(
      'validation.capacityAtLeastOne',
    );
  });
  it('complaint description length', () => {
    expect(validate(complaintSchema, { category: 'other', description: 'short' }).errors.description).toBe('validation.descriptionMin');
  });
});

describe('GPS validation', () => {
  it('requires a location', () => {
    expect(validate(submissionSchema, { ...validSubmission, latitude: '', longitude: '' }).errors.latitude).toBe(
      'validation.locationRequired',
    );
  });
  it('rejects coordinates outside Nagpur', () => {
    expect(validate(submissionSchema, { ...validSubmission, latitude: '19.07' }).errors.latitude).toBe('validation.locationOutsideNagpur');
    expect(validate(submissionSchema, { ...validSubmission, longitude: '72.87' }).errors.longitude).toBe('validation.locationOutsideNagpur');
  });
  it('accepts coordinates inside Nagpur bounds', () => {
    expect(validate(submissionSchema, validSubmission).ok).toBe(true);
  });
});

describe('image validation', () => {
  it('requires at least one and at most three photos', () => {
    expect(validate(submissionSchema, { ...validSubmission, photos: [] }).errors.photos).toBe('validation.photoRequired');
    expect(validate(submissionSchema, { ...validSubmission, photos: [photo('1.jpg'), photo('2.jpg'), photo('3.jpg'), photo('4.jpg')] }).errors.photos).toBe(
      'validation.photoMax',
    );
  });
  it('rejects wrong types and files over 5 MB', () => {
    expect(validateImageFile(file('a.gif', 'image/gif'))).toBe('validation.photoType');
    expect(validateImageFile(file('a.jpg.exe', 'image/jpeg'))).toBe('validation.photoType');
    expect(validateImageFile(file('a.svg', 'image/svg+xml'))).toBe('validation.photoType');
    expect(validateImageFile(file('a.png', 'image/png', MAX_IMAGE_BYTES + 1))).toBe('validation.photoSize');
    expect(validateImageFile(file('a.webp', 'image/webp', MAX_IMAGE_BYTES))).toBeNull();
  });
  it('checks real content via magic bytes', async () => {
    const png = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])]);
    const jpg = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0])]);
    const webp = new Blob([new TextEncoder().encode('RIFF\u0000\u0000\u0000\u0000WEBP')]);
    const fake = new Blob([new TextEncoder().encode('<svg onload=alert(1)>')]);
    expect(await sniffImageType(png)).toBe('png');
    expect(await sniffImageType(jpg)).toBe('jpg');
    expect(await sniffImageType(webp)).toBe('webp');
    expect(await sniffImageType(fake)).toBeNull();
  });
});

describe('dropdowns, dates and times', () => {
  it('required dropdowns', () => {
    expect(validate(submissionSchema, { ...validSubmission, area: '' }).errors.area).toBe('validation.areaRequired');
    expect(validate(reportSchema, { status: '' }).errors.status).toBe('validation.availabilityRequired');
    expect(validate(profileSchema, { fullName: 'Asha', phone: '', preferredVehicle: '', preferredLanguage: 'en' }).errors.preferredVehicle).toBe(
      'validation.vehicleRequired',
    );
    expect(validate(complaintSchema, { category: '', description: 'A long enough description' }).errors.category).toBe(
      'validation.categoryRequired',
    );
  });
  it('closure date must be in the future and within 7 days', () => {
    const past = toKolkataLocalInput(new Date(Date.now() - 3600e3));
    const tooFar = toKolkataLocalInput(new Date(Date.now() + 9 * 24 * 3600e3));
    const ok = toKolkataLocalInput(new Date(Date.now() + 3 * 3600e3));
    expect(validate(closureSchema, { closedUntil: past, reason: 'Road work' }).errors.closedUntil).toBe('validation.closureFuture');
    expect(validate(closureSchema, { closedUntil: tooFar, reason: 'Road work' }).errors.closedUntil).toBe('validation.closureMax7Days');
    expect(validate(closureSchema, { closedUntil: ok, reason: 'Road work' }).ok).toBe(true);
  });
  it('legal hours: required unless all day, start and end must differ', () => {
    const base = {
      name: 'Approved Lane',
      area: 'Sadar',
      latitude: 21.16,
      longitude: 79.08,
      capacity2w: 10,
      capacity4w: 0,
      legalAllDay: false,
      allowedFrom: '',
      allowedTo: '',
      restrictions: '',
      confirmLegal: true,
    };
    expect(validate(approvalSchema, base).errors.allowedFrom).toBe('validation.timeRequired');
    expect(validate(approvalSchema, { ...base, allowedFrom: '10:00', allowedTo: '10:00' }).errors.allowedTo).toBe('validation.hoursSame');
    expect(validate(approvalSchema, { ...base, allowedFrom: '22:00', allowedTo: '06:00' }).ok).toBe(true);
    expect(validate(approvalSchema, { ...base, legalAllDay: true }).ok).toBe(true);
    expect(validate(approvalSchema, { ...base, legalAllDay: true, confirmLegal: false }).errors.confirmLegal).toBe('validation.confirmLegal');
  });
  it('zone cannot be active unless approved', () => {
    const r = validate(zoneEditSchema, {
      name: 'Lane',
      area: 'Sadar',
      latitude: 21.16,
      longitude: 79.08,
      capacity2w: 10,
      capacity4w: 0,
      legalAllDay: true,
      isActive: true,
      verificationStatus: 'pending',
    });
    expect(r.errors.isActive).toBe('validation.activeRequiresApproval');
  });
});

describe('admin decisions', () => {
  it('rejection needs a reason of at least 10 characters', () => {
    expect(validate(rejectionSchema, { reason: '' }).errors.reason).toBe('validation.rejectionReasonRequired');
    expect(validate(rejectionSchema, { reason: 'too short' }).errors.reason).toBe('validation.rejectionReasonMin');
    expect(validate(rejectionSchema, { reason: 'Inside a no-parking zone' }).ok).toBe(true);
  });
  it('claim rejection and complaint resolution need notes', () => {
    expect(validate(claimDecisionSchema, { decision: 'reject', reason: '' }).errors.reason).toBe('validation.decisionReasonRequired');
    expect(validate(claimDecisionSchema, { decision: 'approve', reason: '' }).ok).toBe(true);
    expect(validate(complaintResolutionSchema, { status: 'resolved', note: '' }).errors.note).toBe('validation.resolutionNoteRequired');
  });
  it('role change: cannot change own role and must change something', () => {
    const target = { id: 'u2', role: 'driver' };
    expect(validate(makeUserRoleSchema({ actorId: 'u2', target }), { role: 'admin', reason: 'promote' }).errors.role).toBe(
      'validation.cannotChangeOwnRole',
    );
    expect(validate(makeUserRoleSchema({ actorId: 'u1', target }), { role: 'driver', reason: 'promote' }).errors.role).toBe(
      'validation.roleUnchanged',
    );
    expect(validate(makeUserRoleSchema({ actorId: 'u1', target }), { role: 'partner', reason: 'Shop owner' }).ok).toBe(true);
  });
  it('QR settings require lanes and explicit regeneration confirmation', () => {
    const r = validate(qrSettingsSchema, { zoneIds: [], size: 'medium', errorCorrection: 'M', copies: '9', includeArea: true });
    expect(r.errors.zoneIds).toBe('validation.selectAtLeastOneLane');
    expect(r.errors.copies).toBe('validation.copiesRange');
    expect(r.errors.confirmRegenerate).toBe('validation.confirmRegenerate');
  });
  it('edit submission requires a response when more info was requested', () => {
    const schema = makeEditSubmissionSchema({ needsInfo: true });
    expect(validate(schema, { ...validSubmission, response: '' }).errors.response).toBe('validation.responseRequired');
    expect(validate(schema, { ...validSubmission, photos: [{ kind: 'existing', path: 'x' }], response: 'Added photos' }).ok).toBe(true);
  });
  it('delete account needs typed confirmation', () => {
    expect(validate(deleteAccountSchema, { confirmText: 'delete' }).errors.confirmText).toBe('validation.deleteConfirm');
    expect(validate(deleteAccountSchema, { confirmText: 'DELETE' }).ok).toBe(true);
  });
});
