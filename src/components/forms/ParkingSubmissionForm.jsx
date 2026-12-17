import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle } from 'lucide-react';
import { useZodForm } from '../../hooks/useZodForm';
import { submissionSchema, makeEditSubmissionSchema, AREAS } from '../../utils/validation';
import { createSubmission, updateSubmission } from '../../services/contributorService';
import { TextField, SelectField, TextAreaField } from './FormField';
import FormErrorSummary from './FormErrorSummary';
import PhotoUploadField from './PhotoUploadField';
import MapPicker from '../map/MapPicker';
import { Button, Card } from '../common/ui';

/** Database field names -> form field names (server-side errors shown inline). */
const FIELD_MAP = {
  lane_name: 'laneName',
  area: 'area',
  latitude: 'latitude',
  longitude: 'longitude',
  capacity_2w: 'capacity2w',
  capacity_4w: 'capacity4w',
  restrictions: 'restrictions',
  road_notes: 'roadNotes',
  observations: 'observations',
  photos: 'photos',
  photo_content: 'photos',
  response: 'response',
};

function toDefaults(submission) {
  if (!submission) {
    return {
      laneName: '',
      area: '',
      latitude: '',
      longitude: '',
      capacity2w: '',
      capacity4w: '0',
      restrictions: '',
      roadNotes: '',
      observations: '',
      photos: [],
    };
  }
  return {
    laneName: submission.lane_name,
    area: submission.area,
    latitude: String(submission.latitude),
    longitude: String(submission.longitude),
    capacity2w: String(submission.capacity_2w),
    capacity4w: String(submission.capacity_4w),
    restrictions: submission.restrictions || '',
    roadNotes: submission.road_notes || '',
    observations: submission.observations || '',
    photos: (submission.photo_paths || []).map((path) => ({ kind: 'existing', path })),
    response: '',
  };
}

/**
 * Suggest a lane (create) or edit / respond to an information request (edit).
 * Mobile-first single column; every field validates inline.
 */
export default function ParkingSubmissionForm({ userId, submission = null, onSaved }) {
  const { t } = useTranslation();
  const editing = Boolean(submission);
  const needsInfo = submission?.status === 'needs_info';
  const schema = useMemo(() => (editing ? makeEditSubmissionSchema({ needsInfo }) : submissionSchema), [editing, needsInfo]);
  const form = useZodForm(schema, { defaultValues: toDefaults(submission), fieldMap: FIELD_MAP });

  const onSubmit = form.submit(async (values) => {
    const res = editing
      ? await updateSubmission(userId, submission.id, values, submission.photo_paths || [])
      : await createSubmission(userId, values);
    onSaved?.(res);
  });

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      <FormErrorSummary submitFailed={form.submitFailed} errorCount={form.errorCount} formError={form.formError} />

      <div className="flex gap-2 rounded-xl border border-warn/25 bg-warn-soft/70 px-3 py-2.5 text-sm text-ink">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warn" aria-hidden="true" />
        <p>{t('submission.legalWarning')}</p>
      </div>

      {needsInfo ? (
        <Card className="border-brand-teal/40 bg-brand-mint/40 p-4">
          <p className="text-sm font-semibold text-brand-deep">{t('submission.adminRequested')}</p>
          <p className="mt-1 break-words text-sm text-ink">{submission.info_request}</p>
        </Card>
      ) : null}

      <TextField form={form} name="laneName" label={t('submission.laneName')} required placeholder={t('submission.laneNamePlaceholder')} maxLength={120} />
      <SelectField
        form={form}
        name="area"
        label={t('submission.area')}
        required
        placeholder={t('common.selectPlaceholder')}
        options={AREAS.map((a) => ({ value: a, label: t(`areas.${a}`) }))}
      />
      <MapPicker form={form} label={t('submission.location')} />

      <div className="grid grid-cols-2 gap-3">
        <TextField form={form} name="capacity2w" type="number" inputMode="numeric" min={0} max={200} label={t('submission.capacity2w')} required />
        <TextField form={form} name="capacity4w" type="number" inputMode="numeric" min={0} max={200} label={t('submission.capacity4w')} required />
      </div>

      <PhotoUploadField form={form} label={t('submission.photos')} />

      <TextAreaField form={form} name="restrictions" label={t('submission.restrictions')} optional rows={2} maxLength={500} placeholder={t('submission.restrictionsPlaceholder')} />
      <TextAreaField form={form} name="roadNotes" label={t('submission.roadNotes')} optional rows={2} maxLength={500} placeholder={t('submission.roadNotesPlaceholder')} />
      <TextAreaField form={form} name="observations" label={t('submission.observations')} optional rows={3} maxLength={1000} placeholder={t('submission.observationsPlaceholder')} />

      {editing ? (
        <TextAreaField form={form} name="response" label={t('submission.response')} required={needsInfo} optional={!needsInfo} rows={3} maxLength={1000} />
      ) : null}

      <div className="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-10 -mx-1 rounded-2xl bg-white/90 p-1 backdrop-blur lg:static lg:bg-transparent">
        <Button type="submit" size="lg" className="w-full" loading={form.formState.isSubmitting}>
          {editing ? t('submission.resubmit') : t('submission.submit')}
        </Button>
      </div>
    </form>
  );
}
