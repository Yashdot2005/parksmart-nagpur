import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CheckCircle2, ClipboardList, Clock, PlusCircle, XCircle, Search as SearchIcon, Trash2, MapPin } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useAsync } from '../../hooks/useAsync';
import { fetchMySubmissions, fetchSubmission, withdrawSubmission } from '../../services/contributorService';
import { Badge, Button, Card, DemoBadge, EmptyState, ErrorState, PageHeader, SkeletonList, StatCard } from '../../components/common/ui';
import ParkingSubmissionForm from '../../components/forms/ParkingSubmissionForm';
import { formatDateTime } from '../../utils/format';
import { isSubmissionEditableByContributor } from '../../utils/transitions';
import { checkSubmissionAllowed } from '../../utils/antiSpam';
import { errorMessageKey } from '../../utils/errorHandler';

export const SUBMISSION_TONES = { pending: 'warn', under_review: 'brand', needs_info: 'warn', approved: 'ok', rejected: 'danger' };

export function SubmissionStatusBadge({ status }) {
  const { t } = useTranslation();
  return <Badge tone={SUBMISSION_TONES[status] || 'neutral'}>{t(`submission.status.${status}`)}</Badge>;
}

export function ContributorDashboardPage() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const { data, loading, error, reload } = useAsync(() => fetchMySubmissions(user.id), [user.id]);
  const list = data || [];
  const count = (s) => list.filter((x) => x.status === s).length;
  const limit = checkSubmissionAllowed(list);

  return (
    <div className="mx-auto max-w-4xl px-4 py-5">
      <PageHeader
        icon={ClipboardList}
        title={t('contrib.title')}
        subtitle={t('contrib.subtitle')}
        actions={
          <Link to="/contributor/new" className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-deep">
            <PlusCircle className="h-4 w-4" aria-hidden="true" />
            {t('nav.suggest')}
          </Link>
        }
      />
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label={t('contrib.stats.total')} value={list.length} icon={ClipboardList} />
        <StatCard label={t('contrib.stats.pending')} value={count('pending') + count('under_review') + count('needs_info')} icon={Clock} tone="warn" />
        <StatCard label={t('contrib.stats.approved')} value={count('approved')} icon={CheckCircle2} />
        <StatCard label={t('contrib.stats.rejected')} value={count('rejected')} icon={XCircle} tone="danger" />
      </div>
      {!limit.ok ? <p className="mb-3 rounded-xl bg-warn-soft px-3 py-2 text-sm text-warn">{t('errors.submissionDaily')}</p> : null}
      {loading ? <SkeletonList rows={3} /> : null}
      {error ? <ErrorState error={error} onRetry={reload} /> : null}
      {data && list.length === 0 ? (
        <EmptyState
          icon={MapPin}
          title={t('contrib.empty')}
          description={t('contrib.emptyHint')}
          action={
            <Link to="/contributor/new" className="inline-flex min-h-[44px] items-center rounded-xl bg-brand px-4 text-sm font-semibold text-white">
              {t('nav.suggest')}
            </Link>
          }
        />
      ) : null}
      <ul className="space-y-2">
        {list.map((s) => (
          <li key={s.id}>
            <Link to={`/contributor/submissions/${s.id}`} className="block rounded-2xl border border-surface-line/70 bg-white p-4 shadow-card hover:border-brand-teal">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="min-w-0 truncate font-semibold text-ink">{s.lane_name}</p>
                <div className="flex gap-1.5">
                  {s.is_demo ? <DemoBadge /> : null}
                  <SubmissionStatusBadge status={s.status} />
                </div>
              </div>
              <p className="mt-1 text-xs text-ink-muted">
                {t(`areas.${s.area}`)} · {formatDateTime(s.created_at, i18n.language)}
              </p>
              {s.status === 'rejected' && s.rejection_reason ? (
                <p className="mt-2 break-words text-sm text-danger">
                  {t('submission.rejectionReason')}: {s.rejection_reason}
                </p>
              ) : null}
              {s.status === 'needs_info' ? <p className="mt-2 text-sm font-semibold text-warn">{t('submission.needsInfoCta')}</p> : null}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function SuggestLanePage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  return (
    <div className="mx-auto max-w-2xl px-4 py-5">
      <PageHeader icon={PlusCircle} title={t('submission.newTitle')} subtitle={t('submission.newSubtitle')} />
      <Card className="p-4 sm:p-6">
        <ParkingSubmissionForm
          userId={user.id}
          onSaved={() => {
            toast.success('submission.created');
            navigate('/contributor', { replace: true });
          }}
        />
      </Card>
    </div>
  );
}

export function SubmissionDetailPage() {
  const { t, i18n } = useTranslation();
  const { id } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const { data, loading, error, reload } = useAsync(() => fetchSubmission(id), [id]);

  const withdraw = async () => {
    if (!window.confirm(t('submission.withdrawConfirm'))) return;
    setBusy(true);
    try {
      await withdrawSubmission(id);
      toast.success('submission.withdrawn');
      navigate('/contributor', { replace: true });
    } catch (err) {
      toast.error(errorMessageKey(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl px-4 py-5">
      {loading ? <SkeletonList rows={2} /> : null}
      {error ? <ErrorState error={error} onRetry={reload} /> : null}
      {data ? (
        <>
          <PageHeader icon={SearchIcon} title={data.lane_name} subtitle={`${t(`areas.${data.area}`)} · ${formatDateTime(data.created_at, i18n.language)}`} actions={<SubmissionStatusBadge status={data.status} />} />
          {data.status === 'rejected' ? (
            <Card className="mb-4 border-danger/30 p-4">
              <p className="font-semibold text-danger">{t('submission.rejectionReason')}</p>
              <p className="mt-1 break-words text-sm text-ink">{data.rejection_reason}</p>
            </Card>
          ) : null}
          {data.status === 'approved' && data.approved_zone_id ? (
            <Card className="mb-4 border-ok/30 p-4">
              <p className="font-semibold text-ok">{t('submission.approvedNotice')}</p>
              <Link to={`/lane/${data.approved_zone_id}`} className="mt-2 inline-block text-sm font-semibold text-brand hover:underline">
                {t('submission.viewLane')}
              </Link>
            </Card>
          ) : null}
          {data.status === 'under_review' ? <p className="mb-4 rounded-xl bg-brand-mint/60 px-3 py-2 text-sm text-brand-deep">{t('submission.underReviewNotice')}</p> : null}
          {isSubmissionEditableByContributor(data.status) ? (
            <Card className="p-4 sm:p-6">
              <ParkingSubmissionForm
                userId={user.id}
                submission={data}
                onSaved={() => {
                  toast.success('submission.updated');
                  reload();
                }}
              />
              <Button variant="dangerOutline" className="mt-4 w-full" icon={Trash2} loading={busy} onClick={withdraw}>
                {t('submission.withdraw')}
              </Button>
            </Card>
          ) : (
            <Card className="p-4 text-sm text-ink-soft">
              <dl className="grid grid-cols-2 gap-2">
                <dt>{t('submission.capacity2w')}</dt>
                <dd className="font-semibold text-ink">{data.capacity_2w}</dd>
                <dt>{t('submission.capacity4w')}</dt>
                <dd className="font-semibold text-ink">{data.capacity_4w}</dd>
              </dl>
              {data.observations ? <p className="mt-3 break-words">{data.observations}</p> : null}
            </Card>
          )}
        </>
      ) : null}
    </div>
  );
}
