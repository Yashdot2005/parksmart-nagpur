import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ListChecks, MapPin, Eye, MessageCircleQuestion, XCircle, CheckCircle2, Download } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAsync } from '../../hooks/useAsync';
import { useToast } from '../../context/ToastContext';
import { fetchSubmissionQueue, startReview, requestInfo, rejectSubmission, approveSubmission } from '../../services/adminService';
import { fetchSubmission, signedPhotoUrls } from '../../services/contributorService';
import { Badge, Button, Card, DemoBadge, EmptyState, ErrorState, Modal, PageHeader, ResponsiveTable, Segmented, SkeletonList } from '../../components/common/ui';
import { ApprovalForm, RejectionForm, RequestInfoForm } from '../../components/verification/AdminForms';
import { SubmissionStatusBadge } from '../contributor/ContributorPages';
import { formatDateTime } from '../../utils/format';
import { canTransitionSubmission } from '../../utils/transitions';
import { errorMessageKey } from '../../utils/errorHandler';
import { QrSticker } from './QrPage';

export function VerificationQueuePage() {
  const { t, i18n } = useTranslation();
  const [filter, setFilter] = useState('open');
  const statuses = filter === 'open' ? ['pending', 'under_review', 'needs_info'] : [filter];
  const { data, loading, error, reload } = useAsync(() => fetchSubmissionQueue(statuses), [filter]);
  return (
    <div>
      <PageHeader icon={ListChecks} title={t('admin.verify.queueTitle')} subtitle={t('admin.verify.queueSubtitle')} />
      <div className="mb-4 overflow-x-auto">
        <Segmented
          size="sm"
          label={t('admin.verify.filter')}
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'open', label: t('admin.verify.open') },
            { value: 'approved', label: t('submission.status.approved') },
            { value: 'rejected', label: t('submission.status.rejected') },
          ]}
        />
      </div>
      {loading ? <SkeletonList rows={3} /> : null}
      {error ? <ErrorState error={error} onRetry={reload} /> : null}
      {data && data.length === 0 ? <EmptyState icon={ListChecks} title={t('admin.verify.empty')} /> : null}
      {data && data.length ? (
        <ResponsiveTable
          caption={t('admin.verify.queueTitle')}
          rows={data}
          mobileTitle={(s) => s.lane_name}
          columns={[
            { key: 'lane', header: t('submission.laneName'), hideOnMobile: true, render: (s) => <span className="font-semibold">{s.lane_name}</span> },
            { key: 'area', header: t('submission.area'), render: (s) => t(`areas.${s.area}`) },
            { key: 'by', header: t('admin.verify.contributor'), render: (s) => s.profiles?.full_name || t('admin.verify.demoContributor') },
            { key: 'at', header: t('admin.verify.submitted'), render: (s) => formatDateTime(s.created_at, i18n.language) },
            {
              key: 'status',
              header: t('admin.verify.status'),
              render: (s) => (
                <span className="flex flex-wrap gap-1">
                  <SubmissionStatusBadge status={s.status} />
                  {s.is_demo ? <DemoBadge /> : null}
                </span>
              ),
            },
          ]}
          actions={(s) => (
            <Link to={`/admin/verification/${s.id}`} className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-brand px-3 text-sm font-semibold text-white">
              <Eye className="h-4 w-4" aria-hidden="true" />
              {t('admin.verify.review')}
            </Link>
          )}
        />
      ) : null}
    </div>
  );
}

export function ReviewSubmissionPage() {
  const { t, i18n } = useTranslation();
  const { id } = useParams();
  const toast = useToast();
  const navigate = useNavigate();
  const [modal, setModal] = useState(null);
  const [photos, setPhotos] = useState({});
  const [approved, setApproved] = useState(null);
  const [busy, setBusy] = useState(false);
  const { data: s, loading, error, reload } = useAsync(() => fetchSubmission(id), [id]);

  useEffect(() => {
    if (s?.photo_paths?.length) signedPhotoUrls(s.photo_paths).then(setPhotos).catch(() => {});
  }, [s]);

  const begin = async () => {
    setBusy(true);
    try {
      await startReview(id);
      toast.success('admin.verify.reviewStarted');
      reload();
    } catch (err) {
      toast.error(errorMessageKey(err));
    } finally {
      setBusy(false);
    }
  };

  if (approved) {
    return (
      <div className="mx-auto max-w-lg">
        <Card className="p-6 text-center">
          <CheckCircle2 className="mx-auto h-12 w-12 text-ok" aria-hidden="true" />
          <h1 className="mt-3 text-lg font-bold text-brand-deep">{t('admin.verify.approvedTitle')}</h1>
          <p className="mt-1 text-sm text-ink-muted">{t('admin.verify.approvedBody')}</p>
          {approved.qr_token ? (
            <div className="mt-5 flex flex-col items-center">
              <QrSticker token={approved.qr_token} name={s.lane_name} area={s.area} size="medium" errorCorrection="M" includeArea download />
              <p className="mt-2 flex items-center gap-1 text-xs text-warn">
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                {t('admin.verify.qrOnce')}
              </p>
            </div>
          ) : null}
          <div className="mt-5 flex justify-center gap-2">
            <Button variant="outline" onClick={() => navigate('/admin/verification')}>
              {t('admin.verify.backToQueue')}
            </Button>
            <Link to={`/lane/${approved.zone_id}`} className="inline-flex min-h-[44px] items-center rounded-xl bg-brand px-4 font-semibold text-white">
              {t('submission.viewLane')}
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div>
      {loading ? <SkeletonList rows={3} /> : null}
      {error ? <ErrorState error={error} onRetry={reload} /> : null}
      {s ? (
        <>
          <PageHeader
            title={s.lane_name}
            subtitle={`${t(`areas.${s.area}`)} · ${s.profiles?.full_name || t('admin.verify.demoContributor')} · ${formatDateTime(s.created_at, i18n.language)}`}
            actions={
              <span className="flex gap-1">
                {s.is_demo ? <DemoBadge /> : null}
                <SubmissionStatusBadge status={s.status} />
              </span>
            }
          />
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <div className="space-y-4">
              <Card className="p-4">
                <h2 className="mb-3 text-sm font-bold text-brand-deep">{t('submission.photos')}</h2>
                <div className="grid grid-cols-3 gap-2">
                  {(s.photo_paths || []).map((p, i) =>
                    photos[p] ? (
                      <a key={p} href={photos[p]} target="_blank" rel="noopener noreferrer" className="block aspect-square overflow-hidden rounded-xl border border-surface-line">
                        <img src={photos[p]} alt={t('submission.photoAlt', { n: i + 1 })} className="h-full w-full object-cover" />
                      </a>
                    ) : (
                      <div key={p} className="flex aspect-square items-center justify-center rounded-xl border border-dashed border-surface-line text-center text-xs text-ink-muted">
                        {s.is_demo ? t('demo.noPhoto') : t('common.loading')}
                      </div>
                    ),
                  )}
                </div>
              </Card>
              <Card className="p-4 text-sm">
                <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2">
                  <dt className="text-ink-muted">{t('submission.location')}</dt>
                  <dd className="flex items-center gap-1">
                    <MapPin className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                    {Number(s.latitude).toFixed(5)}, {Number(s.longitude).toFixed(5)}
                  </dd>
                  <dt className="text-ink-muted">{t('submission.capacity2w')}</dt>
                  <dd>{s.capacity_2w}</dd>
                  <dt className="text-ink-muted">{t('submission.capacity4w')}</dt>
                  <dd>{s.capacity_4w}</dd>
                  <dt className="text-ink-muted">{t('submission.restrictions')}</dt>
                  <dd className="break-words">{s.restrictions || '—'}</dd>
                  <dt className="text-ink-muted">{t('submission.roadNotes')}</dt>
                  <dd className="break-words">{s.road_notes || '—'}</dd>
                  <dt className="text-ink-muted">{t('submission.observations')}</dt>
                  <dd className="break-words">{s.observations || '—'}</dd>
                  {s.info_request ? (
                    <>
                      <dt className="text-ink-muted">{t('admin.verify.infoRequest')}</dt>
                      <dd className="break-words">{s.info_request}</dd>
                    </>
                  ) : null}
                  {s.contributor_response ? (
                    <>
                      <dt className="text-ink-muted">{t('submission.response')}</dt>
                      <dd className="break-words font-medium">{s.contributor_response}</dd>
                    </>
                  ) : null}
                  {s.rejection_reason ? (
                    <>
                      <dt className="text-ink-muted">{t('submission.rejectionReason')}</dt>
                      <dd className="break-words text-danger">{s.rejection_reason}</dd>
                    </>
                  ) : null}
                </dl>
              </Card>
              <p className="rounded-xl bg-warn-soft/70 px-3 py-2 text-xs text-ink">{t('admin.verify.legalReminder')}</p>
            </div>

            <div className="space-y-3">
              <Card className="space-y-2 p-4">
                <h2 className="text-sm font-bold text-brand-deep">{t('admin.verify.actions')}</h2>
                {canTransitionSubmission(s.status, 'under_review') ? (
                  <Button variant="outline" className="w-full" icon={Eye} loading={busy} onClick={begin}>
                    {t('admin.verify.startReview')}
                  </Button>
                ) : null}
                {canTransitionSubmission(s.status, 'needs_info') ? (
                  <Button variant="outline" className="w-full" icon={MessageCircleQuestion} onClick={() => setModal('info')}>
                    {t('admin.verify.requestInfo')}
                  </Button>
                ) : null}
                {canTransitionSubmission(s.status, 'rejected') ? (
                  <Button variant="dangerOutline" className="w-full" icon={XCircle} onClick={() => setModal('reject')}>
                    {t('admin.verify.reject')}
                  </Button>
                ) : null}
                {!canTransitionSubmission(s.status, 'approved') ? <Badge tone="neutral">{t('admin.verify.final')}</Badge> : null}
              </Card>
              {canTransitionSubmission(s.status, 'approved') ? (
                <Card className="p-4">
                  <h2 className="mb-3 text-sm font-bold text-brand-deep">{t('admin.verify.approveTitle')}</h2>
                  <ApprovalForm
                    submission={s}
                    onApprove={async (values) => {
                      const res = await approveSubmission(s.id, values);
                      toast.success('admin.verify.approvedTitle');
                      setApproved(res);
                    }}
                  />
                </Card>
              ) : null}
            </div>
          </div>
          <Modal open={modal === 'reject'} onClose={() => setModal(null)} title={t('admin.verify.reject')}>
            <RejectionForm
              onReject={async (reason) => {
                await rejectSubmission(s.id, reason);
                toast.success('admin.verify.rejected');
                setModal(null);
                reload();
              }}
            />
          </Modal>
          <Modal open={modal === 'info'} onClose={() => setModal(null)} title={t('admin.verify.requestInfo')}>
            <RequestInfoForm
              onRequest={async (note) => {
                await requestInfo(s.id, note);
                toast.success('admin.verify.infoRequested');
                setModal(null);
                reload();
              }}
            />
          </Modal>
        </>
      ) : null}
    </div>
  );
}
