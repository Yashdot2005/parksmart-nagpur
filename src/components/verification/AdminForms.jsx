import { useTranslation } from 'react-i18next';
import { useZodForm } from '../../hooks/useZodForm';
import {
  approvalSchema,
  zoneEditSchema,
  rejectionSchema,
  requestInfoSchema,
  claimDecisionSchema,
  complaintResolutionSchema,
  makeUserRoleSchema,
  disableUserSchema,
  qrSettingsSchema,
  qrRevokeSchema,
  AREAS,
  VERIFICATION_STATUSES,
} from '../../utils/validation';
import { ALL_ROLES } from '../../utils/permissions';
import { TextField, SelectField, TextAreaField, CheckboxField, RadioCardGroup } from '../forms/FormField';
import FormErrorSummary from '../forms/FormErrorSummary';
import MapPicker from '../map/MapPicker';
import { Button } from '../common/ui';
import { canTransitionComplaint } from '../../utils/transitions';

const ZONE_FIELD_MAP = {
  name: 'name',
  lane_name: 'name',
  area: 'area',
  latitude: 'latitude',
  longitude: 'longitude',
  capacity_2w: 'capacity2w',
  capacity_4w: 'capacity4w',
  allowed_to: 'allowedTo',
  allowed_from: 'allowedFrom',
  restrictions: 'restrictions',
  road_notes: 'roadNotes',
  verification_status: 'verificationStatus',
};

const hhmm = (t) => (t ? String(t).slice(0, 5) : '');

/** Shared legal-hours + capacity block for approval and zone editing. */
function ZoneFields({ form }) {
  const { t } = useTranslation();
  const allDay = form.watch('legalAllDay');
  return (
    <>
      <TextField form={form} name="name" label={t('admin.zone.name')} required maxLength={120} />
      <SelectField form={form} name="area" label={t('submission.area')} required placeholder={t('common.selectPlaceholder')} options={AREAS.map((a) => ({ value: a, label: t(`areas.${a}`) }))} />
      <MapPicker form={form} label={t('submission.location')} />
      <div className="grid grid-cols-2 gap-3">
        <TextField form={form} name="capacity2w" type="number" inputMode="numeric" min={0} max={200} label={t('submission.capacity2w')} required />
        <TextField form={form} name="capacity4w" type="number" inputMode="numeric" min={0} max={200} label={t('submission.capacity4w')} required />
      </div>
      <fieldset className="rounded-2xl border border-surface-line p-3">
        <legend className="px-1 text-sm font-semibold text-ink">{t('admin.zone.legalHours')}</legend>
        <CheckboxField form={form} name="legalAllDay" label={t('legal.allDay')} description={t('admin.zone.timezone')} />
        {!allDay ? (
          <div className="mt-2 grid grid-cols-2 gap-3">
            <TextField form={form} name="allowedFrom" type="time" label={t('admin.zone.allowedFrom')} required />
            <TextField form={form} name="allowedTo" type="time" label={t('admin.zone.allowedTo')} required hint={t('admin.zone.overnightHint')} />
          </div>
        ) : null}
      </fieldset>
      <TextAreaField form={form} name="restrictions" label={t('submission.restrictions')} optional rows={2} maxLength={500} />
    </>
  );
}

export function ApprovalForm({ submission, onApprove }) {
  const { t } = useTranslation();
  const form = useZodForm(approvalSchema, {
    defaultValues: {
      name: submission.lane_name,
      area: submission.area,
      latitude: String(submission.latitude),
      longitude: String(submission.longitude),
      capacity2w: String(submission.capacity_2w),
      capacity4w: String(submission.capacity_4w),
      legalAllDay: false,
      allowedFrom: '',
      allowedTo: '',
      restrictions: submission.restrictions || '',
      confirmLegal: false,
    },
    fieldMap: ZONE_FIELD_MAP,
  });
  const onSubmit = form.submit(onApprove);
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <FormErrorSummary submitFailed={form.submitFailed} errorCount={form.errorCount} formError={form.formError} />
      <ZoneFields form={form} />
      <div className="rounded-2xl border border-warn/30 bg-warn-soft/60 p-3">
        <CheckboxField form={form} name="confirmLegal" label={t('admin.verify.confirmLegal')} description={t('admin.verify.confirmLegalHint')} />
      </div>
      <Button type="submit" size="lg" className="w-full" loading={form.formState.isSubmitting}>
        {t('admin.verify.approve')}
      </Button>
    </form>
  );
}

export function ZoneEditForm({ zone, onSave }) {
  const { t } = useTranslation();
  const form = useZodForm(zoneEditSchema, {
    defaultValues: {
      name: zone.name,
      area: zone.area,
      latitude: String(zone.latitude),
      longitude: String(zone.longitude),
      capacity2w: String(zone.capacity_2w),
      capacity4w: String(zone.capacity_4w),
      legalAllDay: !zone.allowed_from,
      allowedFrom: hhmm(zone.allowed_from),
      allowedTo: hhmm(zone.allowed_to),
      restrictions: zone.restrictions || '',
      roadNotes: zone.road_notes || '',
      isActive: zone.is_active,
      verificationStatus: zone.verification_status,
    },
    fieldMap: ZONE_FIELD_MAP,
  });
  const onSubmit = form.submit(onSave);
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <FormErrorSummary submitFailed={form.submitFailed} errorCount={form.errorCount} formError={form.formError} />
      <ZoneFields form={form} />
      <TextAreaField form={form} name="roadNotes" label={t('submission.roadNotes')} optional rows={2} maxLength={500} />
      <SelectField
        form={form}
        name="verificationStatus"
        label={t('admin.zone.verificationStatus')}
        required
        options={VERIFICATION_STATUSES.map((s) => ({ value: s, label: t(`admin.zone.verification.${s}`) }))}
      />
      <CheckboxField form={form} name="isActive" label={t('admin.zone.active')} description={t('admin.zone.activeHint')} />
      <Button type="submit" size="lg" className="w-full" loading={form.formState.isSubmitting}>
        {t('common.saveChanges')}
      </Button>
    </form>
  );
}

export function RejectionForm({ onReject }) {
  const { t } = useTranslation();
  const form = useZodForm(rejectionSchema, { defaultValues: { reason: '' }, fieldMap: { rejection_reason: 'reason' } });
  const onSubmit = form.submit(({ reason }) => onReject(reason));
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <FormErrorSummary submitFailed={form.submitFailed} errorCount={form.errorCount} formError={form.formError} />
      <TextAreaField form={form} name="reason" label={t('admin.verify.rejectionReason')} required rows={4} maxLength={500} placeholder={t('admin.verify.rejectionPlaceholder')} />
      <Button type="submit" variant="danger" className="w-full" loading={form.formState.isSubmitting}>
        {t('admin.verify.reject')}
      </Button>
    </form>
  );
}

export function RequestInfoForm({ onRequest }) {
  const { t } = useTranslation();
  const form = useZodForm(requestInfoSchema, { defaultValues: { note: '' }, fieldMap: { info_request: 'note' } });
  const onSubmit = form.submit(({ note }) => onRequest(note));
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <FormErrorSummary submitFailed={form.submitFailed} errorCount={form.errorCount} formError={form.formError} />
      <TextAreaField form={form} name="note" label={t('admin.verify.infoRequest')} required rows={4} maxLength={500} placeholder={t('admin.verify.infoPlaceholder')} />
      <Button type="submit" className="w-full" loading={form.formState.isSubmitting}>
        {t('admin.verify.requestInfo')}
      </Button>
    </form>
  );
}

export function ClaimDecisionForm({ onDecide }) {
  const { t } = useTranslation();
  const form = useZodForm(claimDecisionSchema, { defaultValues: { decision: '', reason: '' }, fieldMap: { decision_reason: 'reason' } });
  const onSubmit = form.submit((v) => onDecide(v.decision === 'approve', v.reason));
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <FormErrorSummary submitFailed={form.submitFailed} errorCount={form.errorCount} formError={form.formError} />
      <RadioCardGroup
        form={form}
        name="decision"
        label={t('admin.claims.decision')}
        required
        options={[
          { value: 'approve', label: t('admin.claims.approve'), description: t('admin.claims.approveHint') },
          { value: 'reject', label: t('admin.claims.reject') },
        ]}
      />
      <TextAreaField form={form} name="reason" label={t('admin.claims.reason')} optional rows={3} maxLength={500} />
      <Button type="submit" className="w-full" loading={form.formState.isSubmitting}>
        {t('common.confirm')}
      </Button>
    </form>
  );
}

export function ComplaintResolutionForm({ complaint, onSave }) {
  const { t } = useTranslation();
  const options = ['in_review', 'resolved', 'dismissed'].filter((s) => canTransitionComplaint(complaint.status, s));
  const form = useZodForm(complaintResolutionSchema, { defaultValues: { status: '', note: '' }, fieldMap: { resolution_note: 'note', status: 'status' } });
  const onSubmit = form.submit((v) => onSave(v.status, v.note));
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <FormErrorSummary submitFailed={form.submitFailed} errorCount={form.errorCount} formError={form.formError} />
      <SelectField
        form={form}
        name="status"
        label={t('admin.complaints.newStatus')}
        required
        placeholder={t('common.selectPlaceholder')}
        options={options.map((s) => ({ value: s, label: t(`complaint.status.${s}`) }))}
      />
      <TextAreaField form={form} name="note" label={t('admin.complaints.note')} rows={3} maxLength={500} hint={t('admin.complaints.noteHint')} />
      <Button type="submit" className="w-full" loading={form.formState.isSubmitting}>
        {t('common.saveChanges')}
      </Button>
    </form>
  );
}

export function UserRoleForm({ actorId, target, onSave }) {
  const { t } = useTranslation();
  const form = useZodForm(makeUserRoleSchema({ actorId, target }), { defaultValues: { role: target.role, reason: '' }, fieldMap: { role: 'role', reason: 'reason', user_id: 'role' } });
  const onSubmit = form.submit((v) => onSave(v.role, v.reason));
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <FormErrorSummary submitFailed={form.submitFailed} errorCount={form.errorCount} formError={form.formError} />
      <SelectField form={form} name="role" label={t('admin.users.role')} required options={ALL_ROLES.map((r) => ({ value: r, label: t(`roles.${r}`) }))} />
      <TextAreaField form={form} name="reason" label={t('admin.users.reason')} required rows={2} maxLength={300} />
      <p className="text-xs text-ink-muted">{t('admin.users.auditNote')}</p>
      <Button type="submit" className="w-full" loading={form.formState.isSubmitting}>
        {t('admin.users.changeRole')}
      </Button>
    </form>
  );
}

export function DisableUserForm({ disabling, onSave }) {
  const { t } = useTranslation();
  const form = useZodForm(disableUserSchema, { defaultValues: { reason: '' }, fieldMap: { reason: 'reason' } });
  const onSubmit = form.submit((v) => onSave(v.reason));
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <FormErrorSummary submitFailed={form.submitFailed} errorCount={form.errorCount} formError={form.formError} />
      <TextAreaField form={form} name="reason" label={t('admin.users.reason')} required rows={2} maxLength={300} />
      {disabling ? <p className="text-xs text-ink-muted">{t('admin.users.disableNote')}</p> : null}
      <Button type="submit" variant={disabling ? 'danger' : 'primary'} className="w-full" loading={form.formState.isSubmitting}>
        {disabling ? t('admin.users.disable') : t('admin.users.enable')}
      </Button>
    </form>
  );
}

export function RevokeReasonForm({ onSave, submitLabel }) {
  const { t } = useTranslation();
  const form = useZodForm(qrRevokeSchema, { defaultValues: { reason: '' }, fieldMap: { reason: 'reason' } });
  const onSubmit = form.submit((v) => onSave(v.reason));
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <FormErrorSummary submitFailed={form.submitFailed} errorCount={form.errorCount} formError={form.formError} />
      <TextAreaField form={form} name="reason" label={t('admin.users.reason')} required rows={2} maxLength={300} />
      <Button type="submit" variant="danger" className="w-full" loading={form.formState.isSubmitting}>
        {submitLabel}
      </Button>
    </form>
  );
}

/** QR generation settings: lanes, sticker size, error correction, copies, confirmation. */
export function QrSettingsForm({ zones, onGenerate }) {
  const { t } = useTranslation();
  const form = useZodForm(qrSettingsSchema, {
    defaultValues: { zoneIds: [], size: 'medium', errorCorrection: 'M', copies: '1', includeArea: true, confirmRegenerate: false },
    fieldMap: { zone_ids: 'zoneIds' },
  });
  const selected = form.watch('zoneIds') || [];
  const error = form.formState.errors.zoneIds;
  const toggle = (id) => {
    const next = selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id];
    form.setValue('zoneIds', next, { shouldValidate: true, shouldTouch: true });
  };
  const onSubmit = form.submit(onGenerate);
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <FormErrorSummary submitFailed={form.submitFailed} errorCount={form.errorCount} formError={form.formError} />
      <fieldset aria-describedby="f-zoneIds-error" aria-invalid={error ? 'true' : 'false'}>
        <legend className="mb-1.5 flex w-full items-center justify-between text-sm font-semibold text-ink">
          <span>
            {t('qr.lanes')} <span className="text-danger" aria-hidden="true">*</span>
          </span>
          <button
            type="button"
            className="text-xs font-semibold text-brand"
            onClick={() => form.setValue('zoneIds', selected.length === zones.length ? [] : zones.map((z) => z.zone_id), { shouldValidate: true })}
          >
            {selected.length === zones.length ? t('qr.clearAll') : t('qr.selectAll')}
          </button>
        </legend>
        <div className={`max-h-64 space-y-1 overflow-y-auto rounded-2xl border p-2 ${error ? 'border-danger' : 'border-surface-line'}`}>
          {zones.map((z) => (
            <label key={z.zone_id} className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-xl px-2 hover:bg-surface-bg">
              <input type="checkbox" className="h-5 w-5 accent-brand-teal" checked={selected.includes(z.zone_id)} onChange={() => toggle(z.zone_id)} />
              <span className="min-w-0 flex-1 truncate text-sm">
                {z.name} <span className="text-ink-muted">· {t(`areas.${z.area}`)}</span>
              </span>
              <span className={`text-xs font-semibold ${z.qr_active ? 'text-ok' : 'text-ink-muted'}`}>{z.qr_active ? t('qr.active') : t('qr.none')}</span>
            </label>
          ))}
        </div>
        <div id="f-zoneIds-error" aria-live="polite">
          {error ? <p className="mt-1.5 text-[13px] font-medium text-danger">{t(error.message)}</p> : null}
        </div>
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-3">
        <SelectField
          form={form}
          name="size"
          label={t('qr.size')}
          required
          options={['small', 'medium', 'large'].map((s) => ({ value: s, label: t(`qr.sizes.${s}`) }))}
        />
        <SelectField
          form={form}
          name="errorCorrection"
          label={t('qr.errorCorrection')}
          required
          options={['L', 'M', 'Q', 'H'].map((s) => ({ value: s, label: t(`qr.ec.${s}`) }))}
        />
        <TextField form={form} name="copies" type="number" inputMode="numeric" min={1} max={4} label={t('qr.copies')} required />
      </div>
      <CheckboxField form={form} name="includeArea" label={t('qr.includeArea')} />
      <div className="rounded-2xl border border-warn/30 bg-warn-soft/60 p-3">
        <CheckboxField form={form} name="confirmRegenerate" label={t('qr.confirmRegenerate')} description={t('qr.confirmRegenerateHint')} />
      </div>
      <Button type="submit" size="lg" className="w-full" loading={form.formState.isSubmitting}>
        {t('qr.generate')}
      </Button>
    </form>
  );
}
