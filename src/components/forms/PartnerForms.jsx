import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useZodForm } from '../../hooks/useZodForm';
import { partnerClaimSchema, partnerConfirmSchema, closureSchema, RELATIONSHIPS } from '../../utils/validation';
import { submitPartnerClaim, setZoneClosure } from '../../services/contributorService';
import { reportAvailability } from '../../services/parkingService';
import { errorMessageKey } from '../../utils/errorHandler';
import { TextField, SelectField, TextAreaField, CheckboxField } from './FormField';
import FormErrorSummary from './FormErrorSummary';
import { Button } from '../common/ui';
import { useToast } from '../../context/ToastContext';
import { fromKolkataLocalInput, toKolkataLocalInput } from '../../utils/format';

export function PartnerClaimForm({ zones, defaultZoneId = '', onDone }) {
  const { t } = useTranslation();
  const toast = useToast();
  const form = useZodForm(partnerClaimSchema, {
    defaultValues: { zoneId: defaultZoneId, shopName: '', contactPhone: '', relationship: '', message: '', confirm: false },
    fieldMap: { zone_id: 'zoneId', shop_name: 'shopName', contact_phone: 'contactPhone', relationship: 'relationship', message: 'message' },
  });
  const onSubmit = form.submit(async (values) => {
    await submitPartnerClaim(values);
    toast.success('claim.submitted');
    onDone?.();
  });
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <FormErrorSummary submitFailed={form.submitFailed} errorCount={form.errorCount} formError={form.formError} />
      <SelectField
        form={form}
        name="zoneId"
        label={t('claim.lane')}
        required
        placeholder={t('common.selectPlaceholder')}
        options={zones.map((z) => ({ value: z.id, label: `${z.name} (${t(`areas.${z.area}`)})` }))}
      />
      <TextField form={form} name="shopName" label={t('claim.shopName')} required maxLength={120} autoComplete="organization" />
      <TextField form={form} name="contactPhone" type="tel" label={t('claim.contactPhone')} required inputMode="numeric" maxLength={10} placeholder="9876543210" autoComplete="tel-national" />
      <SelectField
        form={form}
        name="relationship"
        label={t('claim.relationship')}
        required
        placeholder={t('common.selectPlaceholder')}
        options={RELATIONSHIPS.map((r) => ({ value: r, label: t(`claim.relationships.${r}`) }))}
      />
      <TextAreaField form={form} name="message" label={t('claim.message')} optional rows={3} maxLength={500} />
      <CheckboxField form={form} name="confirm" label={t('claim.confirm')} />
      <Button type="submit" className="w-full" size="lg" loading={form.formState.isSubmitting}>
        {t('claim.submit')}
      </Button>
    </form>
  );
}

/** One-tap availability confirmation for an assigned lane (source = partner). */
export function PartnerConfirmForm({ zone, onDone }) {
  const { t } = useTranslation();
  const toast = useToast();
  const form = useZodForm(partnerConfirmSchema, { defaultValues: { status: '' } });
  const submitStatus = form.submit(async ({ status }) => {
    await reportAvailability(zone.id, status, '');
    toast.success('partner.confirmed');
    form.reset({ status: '' });
    onDone?.();
  });
  const quick = (status) => {
    form.setValue('status', status, { shouldValidate: true });
    submitStatus();
  };
  return (
    <form onSubmit={submitStatus} noValidate className="space-y-2" aria-label={t('partner.confirmNow')}>
      <FormErrorSummary formError={form.formError} />
      <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{t('partner.confirmNow')}</p>
      <div className="grid grid-cols-3 gap-2">
        {[
          ['available', 'bg-ok text-white hover:bg-[#126b33]'],
          ['limited', 'bg-warn-bright text-ink hover:bg-[#e08e07]'],
          ['full', 'bg-danger text-white hover:bg-[#a51f1f]'],
        ].map(([s, cls]) => (
          <button
            key={s}
            type="button"
            disabled={form.formState.isSubmitting}
            onClick={() => quick(s)}
            className={`min-h-[48px] rounded-xl text-sm font-bold transition disabled:opacity-60 ${cls}`}
          >
            {t(`avail.${s}`)}
          </button>
        ))}
      </div>
      {form.formState.errors.status ? <p className="text-[13px] font-medium text-danger">{t(form.formState.errors.status.message)}</p> : null}
    </form>
  );
}

export function ClosureForm({ zone, onDone }) {
  const { t } = useTranslation();
  const toast = useToast();
  const form = useZodForm(closureSchema, {
    defaultValues: { closedUntil: toKolkataLocalInput(new Date(Date.now() + 4 * 3600 * 1000)), reason: '' },
    fieldMap: { closed_until: 'closedUntil', reason: 'reason' },
  });
  const onSubmit = form.submit(async (values) => {
    await setZoneClosure(zone.id, fromKolkataLocalInput(values.closedUntil), values.reason);
    toast.success('partner.closureSaved');
    onDone?.();
  });
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <FormErrorSummary submitFailed={form.submitFailed} errorCount={form.errorCount} formError={form.formError} />
      <TextField form={form} name="closedUntil" type="datetime-local" label={t('partner.closedUntil')} required hint={t('partner.closedUntilHint')} />
      <TextAreaField form={form} name="reason" label={t('partner.closureReason')} required rows={2} maxLength={200} placeholder={t('partner.closureReasonPlaceholder')} />
      <Button type="submit" variant="danger" className="w-full" loading={form.formState.isSubmitting}>
        {t('partner.reportClosure')}
      </Button>
    </form>
  );
}

export function ReopenButton({ zone, onDone }) {
  const { t } = useTranslation();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const reopen = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await setZoneClosure(zone.id, null, null);
      toast.success('partner.reopened');
      onDone?.();
    } catch (err) {
      setError(errorMessageKey(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div>
      <Button variant="outline" size="sm" loading={busy} onClick={reopen}>
        {t('partner.reopen')}
      </Button>
      {error ? <p className="mt-1 text-[13px] font-medium text-danger">{t(error)}</p> : null}
    </div>
  );
}
