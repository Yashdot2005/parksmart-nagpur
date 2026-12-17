import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Heart, History, LayoutDashboard, MapPin, ParkingCircle, ScanLine, Timer, MessageSquareWarning } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import { useAsync, useNow } from '../../hooks/useAsync';
import { fetchFavourites, fetchOpenSession, fetchPublicZones, fetchSessionHistory, fetchMyComplaints } from '../../services/parkingService';
import { Badge, Card, DemoBadge, EmptyState, ErrorState, PageHeader, ResponsiveTable, SkeletonList, StatCard } from '../../components/common/ui';
import { durationMinutes, formatDateTime, formatDuration } from '../../utils/format';
import ComplaintForm from '../../components/forms/ComplaintForm';

export function DriverDashboardPage() {
  const { t, i18n } = useTranslation();
  const { user, profile } = useAuth();
  const now = useNow(30000);
  const { data, loading, error, reload } = useAsync(async () => {
    const [open, history, favs, zones] = await Promise.all([
      fetchOpenSession(user.id),
      fetchSessionHistory(user.id, 100),
      fetchFavourites(user.id),
      fetchPublicZones(),
    ]);
    return { open, history: history || [], favs: favs || [], zones };
  }, [user.id]);

  const stats = useMemo(() => {
    const h = data?.history || [];
    const closed = h.filter((s) => s.checked_out_at);
    const minutes = closed.reduce((sum, s) => sum + durationMinutes(s.checked_in_at, s.checked_out_at), 0);
    return { sessions: h.length, minutes, viaQr: h.filter((s) => s.via_qr).length };
  }, [data]);

  const favZones = (data?.favs || []).map((f) => data.zones.find((z) => z.id === f.zone_id)).filter(Boolean);

  return (
    <div className="mx-auto max-w-5xl px-4 py-5">
      <PageHeader icon={LayoutDashboard} title={t('driver.welcome', { name: profile?.full_name || '' })} subtitle={t('driver.subtitle')} />
      {loading ? <SkeletonList rows={3} /> : null}
      {error ? <ErrorState error={error} onRetry={reload} /> : null}
      {data ? (
        <div className="space-y-5">
          <Card className="p-4">
            <p className="flex items-center gap-2 text-sm font-semibold text-ink">
              <ParkingCircle className="h-5 w-5 text-brand-teal" aria-hidden="true" />
              {t('session.current')}
            </p>
            {data.open ? (
              <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm text-ink-soft">
                  {t('session.parkedAt', { name: data.open.parking_zones?.name || '' })} ·{' '}
                  {t('session.parkedFor', { duration: formatDuration(durationMinutes(data.open.checked_in_at, now)) })}
                </p>
                <Link to={`/lane/${data.open.zone_id}`} className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-brand px-4 text-sm font-semibold text-white">
                  {t('session.manage')}
                </Link>
              </div>
            ) : (
              <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm text-ink-muted">{t('session.none')}</p>
                <div className="flex gap-2">
                  <Link to="/" className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-surface-line bg-white px-4 text-sm font-semibold">
                    <MapPin className="h-4 w-4" aria-hidden="true" />
                    {t('nav.map')}
                  </Link>
                  <Link to="/scan" className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-brand px-4 text-sm font-semibold text-white">
                    <ScanLine className="h-4 w-4" aria-hidden="true" />
                    {t('nav.scan')}
                  </Link>
                </div>
              </div>
            )}
          </Card>

          <div className="grid grid-cols-1 gap-3 xs:grid-cols-3">
            <StatCard label={t('driver.stats.sessions')} value={stats.sessions} icon={History} />
            <StatCard label={t('driver.stats.time')} value={formatDuration(stats.minutes)} icon={Timer} />
            <StatCard label={t('driver.stats.qr')} value={stats.viaQr} icon={ScanLine} />
          </div>

          <section>
            <h2 className="mb-2 flex items-center gap-2 font-bold text-brand-deep">
              <Heart className="h-5 w-5 text-danger" aria-hidden="true" />
              {t('fav.title')}
            </h2>
            {favZones.length === 0 ? (
              <EmptyState icon={Heart} title={t('fav.empty')} description={t('fav.emptyHint')} />
            ) : (
              <ul className="grid gap-2 sm:grid-cols-2">
                {favZones.map((z) => (
                  <li key={z.id}>
                    <Link to={`/lane/${z.id}`} className="flex min-h-[56px] items-center justify-between gap-2 rounded-2xl border border-surface-line/70 bg-white px-4 py-3 shadow-card hover:border-brand-teal">
                      <span className="min-w-0">
                        <span className="block truncate font-semibold text-ink">{z.name}</span>
                        <span className="text-xs text-ink-muted">{t(`areas.${z.area}`)}</span>
                      </span>
                      {z.is_demo ? <DemoBadge /> : null}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section>
            <div className="mb-2 flex items-center justify-between">
              <h2 className="font-bold text-brand-deep">{t('history.recent')}</h2>
              <Link to="/history" className="text-sm font-semibold text-brand hover:underline">
                {t('common.viewAll')}
              </Link>
            </div>
            <SessionList sessions={data.history.slice(0, 3)} lang={i18n.language} />
          </section>
        </div>
      ) : null}
    </div>
  );
}

function SessionList({ sessions, lang }) {
  const { t } = useTranslation();
  if (!sessions.length) return <EmptyState icon={History} title={t('history.empty')} description={t('history.emptyHint')} />;
  return (
    <ResponsiveTable
      caption={t('history.title')}
      rows={sessions}
      mobileTitle={(s) => s.parking_zones?.name || t('history.unknownLane')}
      columns={[
        { key: 'lane', header: t('history.lane'), hideOnMobile: true, render: (s) => s.parking_zones?.name || t('history.unknownLane') },
        { key: 'in', header: t('history.checkedIn'), render: (s) => formatDateTime(s.checked_in_at, lang) },
        {
          key: 'duration',
          header: t('history.duration'),
          render: (s) => (s.checked_out_at ? formatDuration(durationMinutes(s.checked_in_at, s.checked_out_at)) : <Badge tone="ok">{t('history.active')}</Badge>),
        },
        { key: 'vehicle', header: t('vehicle.label'), render: (s) => t(`vehicle.${s.vehicle_type}`) },
        { key: 'qr', header: t('history.method'), render: (s) => (s.via_qr ? t('history.viaQr') : t('history.manual')) },
      ]}
    />
  );
}

export function HistoryPage() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const { data, loading, error, reload } = useAsync(() => fetchSessionHistory(user.id, 200), [user.id]);
  return (
    <div className="mx-auto max-w-5xl px-4 py-5">
      <PageHeader icon={History} title={t('history.title')} subtitle={t('history.subtitle')} />
      {loading ? <SkeletonList rows={4} /> : null}
      {error ? <ErrorState error={error} onRetry={reload} /> : null}
      {data ? <SessionList sessions={data} lang={i18n.language} /> : null}
    </div>
  );
}

export function ComplaintsPage() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const zones = useAsync(() => fetchPublicZones(), []);
  const mine = useAsync(() => fetchMyComplaints(user.id), [user.id]);
  return (
    <div className="mx-auto grid max-w-5xl gap-5 px-4 py-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div>
        <PageHeader icon={MessageSquareWarning} title={t('complaint.title')} subtitle={t('complaint.subtitle')} />
        <Card className="p-4 sm:p-5">
          <ComplaintForm zones={zones.data || []} onDone={mine.reload} />
        </Card>
      </div>
      <section>
        <h2 className="mb-3 mt-1 font-bold text-brand-deep lg:mt-14">{t('complaint.mine')}</h2>
        {mine.loading ? <SkeletonList rows={2} /> : null}
        {mine.error ? <ErrorState error={mine.error} onRetry={mine.reload} /> : null}
        {mine.data && mine.data.length === 0 ? <EmptyState title={t('complaint.none')} /> : null}
        <ul className="space-y-2">
          {(mine.data || []).map((c) => (
            <li key={c.id} className="rounded-2xl border border-surface-line/70 bg-white p-4 shadow-card">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-ink">{t(`complaint.categories.${c.category}`)}</span>
                <Badge tone={c.status === 'resolved' ? 'ok' : c.status === 'dismissed' ? 'neutral' : 'warn'}>{t(`complaint.status.${c.status}`)}</Badge>
              </div>
              {c.parking_zones?.name ? <p className="mt-1 text-xs text-ink-muted">{c.parking_zones.name}</p> : null}
              <p className="mt-2 break-words text-sm text-ink-soft">{c.description}</p>
              {c.resolution_note ? <p className="mt-2 rounded-lg bg-surface-bg px-3 py-2 text-sm text-ink">{c.resolution_note}</p> : null}
              <p className="mt-2 text-xs text-ink-muted">{formatDateTime(c.created_at, i18n.language)}</p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
