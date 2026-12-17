import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { BadgeCheck, Ban, Bike, Car, Handshake, History, MessageSquareWarning, PlusCircle, Store } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import { useAsync, useNow } from '../../hooks/useAsync';
import { fetchMyClaims, fetchMyPartnerZones, fetchPartnerComplaints, fetchPartnerReports } from '../../services/contributorService';
import { fetchPublicZones, fetchZoneStatus } from '../../services/parkingService';
import { Badge, Button, Card, DemoBadge, EmptyState, ErrorState, Modal, PageHeader, ResponsiveTable, SkeletonList } from '../../components/common/ui';
import { AvailabilityBadge, LegalBadge, PartnerBadge } from '../../components/parking/Badges';
import { PartnerClaimForm, PartnerConfirmForm, ClosureForm, ReopenButton } from '../../components/forms/PartnerForms';
import { scoreZone } from '../../utils/recommend';
import { formatDateTime } from '../../utils/format';
import { isTemporarilyClosed } from '../../utils/legal';

export function PartnerDashboardPage() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const now = useNow(30000);
  const [closureZone, setClosureZone] = useState(null);
  const { data, loading, error, reload } = useAsync(async () => {
    const zones = await fetchMyPartnerZones();
    const ids = zones.map((z) => z.id);
    const [status, reports, complaints, claims] = await Promise.all([
      ids.length ? fetchZoneStatus(ids) : {},
      fetchPartnerReports(ids),
      fetchPartnerComplaints(ids),
      fetchMyClaims(user.id),
    ]);
    return { zones, status, reports: reports || [], complaints: complaints || [], claims: claims || [] };
  }, [user.id]);

  const items = useMemo(
    () => (data?.zones || []).map((z) => scoreZone({ ...z, verification_status: 'approved' }, { status: data.status[z.id], now })),
    [data, now],
  );
  const zoneName = (id) => data?.zones.find((z) => z.id === id)?.name || '';

  return (
    <div className="mx-auto max-w-5xl px-4 py-5">
      <PageHeader
        icon={Store}
        title={t('partner.title')}
        subtitle={t('partner.subtitle')}
        actions={
          <>
            <Link to="/partner/claim" className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-surface-line bg-white px-4 text-sm font-semibold hover:border-brand-teal">
              <Handshake className="h-4 w-4" aria-hidden="true" />
              {t('partner.claimLane')}
            </Link>
            <Link to="/contributor/new" className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-white">
              <PlusCircle className="h-4 w-4" aria-hidden="true" />
              {t('partner.suggestSpace')}
            </Link>
          </>
        }
      />
      {loading ? <SkeletonList rows={2} /> : null}
      {error ? <ErrorState error={error} onRetry={reload} /> : null}
      {data && items.length === 0 ? (
        <EmptyState
          icon={Store}
          title={t('partner.noLanes')}
          description={t('partner.noLanesHint')}
          action={
            <Link to="/partner/claim" className="inline-flex min-h-[44px] items-center rounded-xl bg-brand px-4 text-sm font-semibold text-white">
              {t('partner.claimLane')}
            </Link>
          }
        />
      ) : null}

      <div className="grid gap-4 md:grid-cols-2">
        {items.map((item) => {
          const z = item.zone;
          const closed = isTemporarilyClosed(z, now);
          return (
            <Card key={z.id} className="p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <Link to={`/lane/${z.id}`} className="block truncate font-bold text-brand-deep hover:underline">
                    {z.name}
                  </Link>
                  <p className="mt-0.5 flex items-center gap-2 text-xs text-ink-muted">
                    {t(`areas.${z.area}`)}
                    <Bike className="h-3.5 w-3.5" aria-label={t('vehicle.2w')} /> {z.capacity_2w}
                    <Car className="h-3.5 w-3.5" aria-label={t('vehicle.4w')} /> {z.capacity_4w}
                  </p>
                </div>
                <PartnerBadge />
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <LegalBadge legal={item.legal} closed={closed} />
                <AvailabilityBadge availability={item.availability} />
                {z.is_demo ? <DemoBadge /> : null}
                {!z.is_active ? <Badge tone="danger">{t('zone.inactive')}</Badge> : null}
              </div>
              <div className="mt-4">
                <PartnerConfirmForm zone={z} onDone={reload} />
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {closed ? (
                  <>
                    <p className="text-xs text-danger">{t('partner.closedUntilLabel', { time: formatDateTime(z.closed_until, i18n.language) })}</p>
                    <ReopenButton zone={z} onDone={reload} />
                  </>
                ) : (
                  <Button variant="dangerOutline" size="sm" icon={Ban} onClick={() => setClosureZone(z)}>
                    {t('partner.reportClosure')}
                  </Button>
                )}
              </div>
            </Card>
          );
        })}
      </div>

      {data && data.reports.length ? (
        <section className="mt-6">
          <h2 className="mb-2 flex items-center gap-2 font-bold text-brand-deep">
            <History className="h-5 w-5" aria-hidden="true" />
            {t('partner.reportHistory')}
          </h2>
          <ResponsiveTable
            caption={t('partner.reportHistory')}
            rows={data.reports.slice(0, 30)}
            mobileTitle={(r) => zoneName(r.zone_id)}
            columns={[
              { key: 'lane', header: t('history.lane'), hideOnMobile: true, render: (r) => zoneName(r.zone_id) },
              { key: 'status', header: t('report.statusLabel'), render: (r) => t(`avail.${r.status}`) },
              { key: 'source', header: t('report.source'), render: (r) => t(`report.sources.${r.source}`) },
              { key: 'at', header: t('report.time'), render: (r) => formatDateTime(r.created_at, i18n.language) },
            ]}
          />
        </section>
      ) : null}

      {data && data.complaints.length ? (
        <section className="mt-6">
          <h2 className="mb-2 flex items-center gap-2 font-bold text-brand-deep">
            <MessageSquareWarning className="h-5 w-5" aria-hidden="true" />
            {t('partner.laneComplaints')}
          </h2>
          <ul className="space-y-2">
            {data.complaints.map((c) => (
              <li key={c.id} className="rounded-2xl border border-surface-line/70 bg-white p-3 text-sm shadow-card">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">{t(`complaint.categories.${c.category}`)}</span>
                  <Badge tone={c.status === 'resolved' ? 'ok' : 'warn'}>{t(`complaint.status.${c.status}`)}</Badge>
                </div>
                <p className="mt-1 break-words text-ink-soft">{c.description}</p>
                <p className="mt-1 text-xs text-ink-muted">
                  {zoneName(c.zone_id)} · {formatDateTime(c.created_at, i18n.language)}
                </p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {data ? <ClaimsList claims={data.claims} /> : null}

      <Modal open={Boolean(closureZone)} onClose={() => setClosureZone(null)} title={t('partner.reportClosure')} size="sm">
        {closureZone ? (
          <ClosureForm
            zone={closureZone}
            onDone={() => {
              setClosureZone(null);
              reload();
            }}
          />
        ) : null}
      </Modal>
    </div>
  );
}

function ClaimsList({ claims }) {
  const { t, i18n } = useTranslation();
  if (!claims.length) return null;
  const tone = { pending: 'warn', approved: 'ok', rejected: 'danger', revoked: 'neutral' };
  return (
    <section className="mt-6">
      <h2 className="mb-2 flex items-center gap-2 font-bold text-brand-deep">
        <BadgeCheck className="h-5 w-5" aria-hidden="true" />
        {t('claim.myClaims')}
      </h2>
      <ul className="space-y-2">
        {claims.map((c) => (
          <li key={c.id} className="rounded-2xl border border-surface-line/70 bg-white p-3 text-sm shadow-card">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold">{c.parking_zones?.name}</span>
              <Badge tone={tone[c.status]}>{t(`claim.status.${c.status}`)}</Badge>
            </div>
            <p className="mt-1 text-xs text-ink-muted">
              {c.shop_name} · {formatDateTime(c.created_at, i18n.language)}
            </p>
            {c.decision_reason ? <p className="mt-1 break-words text-ink-soft">{c.decision_reason}</p> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ClaimLanePage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const zones = useAsync(() => fetchPublicZones(), []);
  const claims = useAsync(() => fetchMyClaims(user.id), [user.id]);
  const available = (zones.data || []).filter((z) => !z.has_partner);
  return (
    <div className="mx-auto max-w-2xl px-4 py-5">
      <PageHeader icon={Handshake} title={t('claim.title')} subtitle={t('claim.subtitle')} />
      <Card className="mb-4 bg-brand-mint/50 p-4 text-sm text-brand-deep">{t('claim.howItWorks')}</Card>
      <Card className="p-4 sm:p-6">
        {zones.loading ? <SkeletonList rows={1} /> : null}
        {zones.error ? <ErrorState error={zones.error} onRetry={zones.reload} /> : null}
        {zones.data ? (
          available.length ? (
            <PartnerClaimForm zones={available} defaultZoneId={available.some((z) => z.id === params.get('zone')) ? params.get('zone') : ''} onDone={() => navigate('/profile')} />
          ) : (
            <EmptyState title={t('claim.noneAvailable')} />
          )
        ) : null}
      </Card>
      {claims.data ? <ClaimsList claims={claims.data} /> : null}
    </div>
  );
}
