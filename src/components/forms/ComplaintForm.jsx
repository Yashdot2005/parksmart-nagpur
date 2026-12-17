import { useTranslation } from 'react-i18next';
import { useZodForm } from '../../hooks/useZodForm';
import { complaintSchema, COMPLAINT_CATEGORIES } from '../../utils/validation';
import { submitComplaint } from '../../services/parkingService';
import { SelectField, TextAreaField } from './FormField';
import FormErrorSummary from './FormErrorSummary';
import { Button } from '../common/ui';
import { useToast } from '../../context/ToastContext';

/**
 * Complaint / "report incorrect information". When `zone` is given the lane is
 * fixed; otherwise the user can pick one of `zones` (or none, for app issues).
 */
export default function ComplaintForm({ zone = null, zones = [], defaultCategory = '', onDone }) {
  const { t } = useTranslation();
  const toast = useToast();
  const form = useZodForm(complaintSchema, {
    defaultValues: { zoneId: zone?.id || '', category: defaultCategory, description: '' },
    fieldMap: { category: 'category', description: 'description', zone_id: 'zoneId' },
  });

  const onSubmit = form.submit(async (values) => {
    await submitComplaint(values);
    toast.success('complaint.success');
    form.reset({ zoneId: zone?.id || '', category: '', description: '' });
    onDone?.();
  });

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <FormErrorSummary submitFailed={form.submitFailed} errorCount={form.errorCount} formError={form.formError} />
      {zone ? (
        <p className="rounded-xl bg-surface-bg px-3 py-2 text-sm text-ink-soft">{t('complaint.aboutLane', { name: zone.name })}</p>
      ) : (
        <SelectField
          form={form}
          name="zoneId"
          label={t('complaint.laneLabel')}
          optional
          placeholder={t('complaint.noLane')}
          options={zones.map((z) => ({ value: z.id, label: `${z.name} (${t(`areas.${z.area}`)})` }))}
        />
      )}
      <SelectField
        form={form}
        name="category"
        label={t('complaint.categoryLabel')}
        required
        placeholder={t('common.selectPlaceholder')}
        options={COMPLAINT_CATEGORIES.map((c) => ({ value: c, label: t(`complaint.categories.${c}`) }))}
      />
      <TextAreaField form={form} name="description" label={t('complaint.descriptionLabel')} required rows={4} maxLength={1000} placeholder={t('complaint.descriptionPlaceholder')} />
      <Button type="submit" className="w-full" loading={form.formState.isSubmitting}>
        {t('complaint.submit')}
      </Button>
    </form>
  );
}
