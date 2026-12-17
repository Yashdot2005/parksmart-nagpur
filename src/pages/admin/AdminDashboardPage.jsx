import { Link } from 'react-router-dom';
import { Bike, Car, ClipboardList, LayoutDashboard, MessageSquareWarning, Radio, ShieldCheck, Store, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  CartesianGrid,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { useAsync } from '../../hooks/useAsync';
import { fetchDashboardStats } from '../../services/adminService';
import { Card, DemoBadge, ErrorState, PageHeader, SkeletonList, StatCard } from '../../components/common/ui';
import { AVAILABILITY_COLORS } from '../../components/parking/Badges';

const C = { brand: '#1C6B57', teal: '#18A999', deep: '#123C35', amber: '#F59E0B', red: '#DC2626', grey: '#94A3B8' };

function ChartCard({ title, children, hint }) {
  return (
    <Card className="p-4">
      <h2 className="text-sm font-bold text-brand-deep">{title}</h2>
      {hint ? <p className="text-xs text-ink-muted">{hint}</p> : null}
      <div className="mt-3 h-64">{children}</div>
    </Card>
  );
}

export default function AdminDashboardPage() {
  const { t } = useTranslation();
  const { data: s, loading, error, reload } = useAsync(() => fetchDashboardStats(), []);
  const short = (d) => d?.slice(5);

  return (
    <div>
      <PageHeader
        icon={LayoutDashboard}
        title={t('admin.dashboard.title')}
        subtitle={t('admin.dashboard.subtitle')}
        actions={s?.includes_demo_data ? <DemoBadge /> : null}
      />
      {s?.includes_demo_data ? <p className="mb-4 rounded-xl bg-[#EEF2FF] px-3 py-2 text-xs text-[#3730A3]">{t('admin.dashboard.demoNotice')}</p> : null}
      {loading ? <SkeletonList rows={3} /> : null}
      {error ? <ErrorState error={error} onRetry={reload} /> : null}
      {s ? (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatCard label={t('admin.dashboard.verifiedLanes')} value={s.verified_lanes} icon={ShieldCheck} />
            <StatCard label={t('admin.dashboard.capacity2w')} value={s.capacity_2w} icon={Bike} />
            <StatCard label={t('admin.dashboard.capacity4w')} value={s.capacity_4w} icon={Car} />
            <StatCard label={t('admin.dashboard.liveReports')} value={s.live_reports} icon={Radio} />
            <Link to="/admin/verification" className="rounded-2xl focus-visible:ring-2 focus-visible:ring-brand-teal">
              <StatCard label={t('admin.dashboard.pendingSubmissions')} value={s.pending_submissions} icon={ClipboardList} tone="warn" />
            </Link>
            <Link to="/admin/complaints" className="rounded-2xl focus-visible:ring-2 focus-visible:ring-brand-teal">
              <StatCard label={t('admin.dashboard.openComplaints')} value={s.open_complaints} icon={MessageSquareWarning} tone="danger" />
            </Link>
            <StatCard label={t('admin.dashboard.activeContributors')} value={s.active_contributors} icon={Users} hint={t('admin.dashboard.last30')} />
            <StatCard label={t('admin.dashboard.activePartners')} value={s.active_partners} icon={Store} />
          </div>

          <div className="grid gap-4 xl:grid-cols-2">
            <ChartCard title={t('admin.charts.demand')} hint={t('admin.charts.demandHint')}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={s.demand_trend || []} margin={{ left: -16, right: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5ECE9" />
                  <XAxis dataKey="day" tickFormatter={short} fontSize={11} />
                  <YAxis allowDecimals={false} fontSize={11} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Line type="monotone" dataKey="searches" name={t('admin.charts.searches')} stroke={C.teal} strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="checkins" name={t('admin.charts.checkins')} stroke={C.deep} strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="reports" name={t('admin.charts.reports')} stroke={C.amber} strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </ChartCard>

            <ChartCard title={t('admin.charts.availability')} hint={t('admin.charts.availabilityHint')}>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={(s.availability_distribution || []).map((d) => ({ ...d, name: t(`avail.${d.status}`) }))}
                    dataKey="count"
                    nameKey="name"
                    innerRadius="45%"
                    outerRadius="75%"
                    paddingAngle={2}
                  >
                    {(s.availability_distribution || []).map((d) => (
                      <Cell key={d.status} fill={(AVAILABILITY_COLORS[d.status] || AVAILABILITY_COLORS.unknown).hex} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            </ChartCard>

            <ChartCard title={t('admin.charts.decisions')}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={(s.submission_decisions || []).map((d) => ({ ...d, name: t(`submission.status.${d.status}`) }))} margin={{ left: -16 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5ECE9" />
                  <XAxis dataKey="name" fontSize={11} interval={0} />
                  <YAxis allowDecimals={false} fontSize={11} />
                  <Tooltip />
                  <Bar dataKey="count" name={t('admin.charts.count')} fill={C.brand} radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>

            <ChartCard title={t('admin.charts.partnerActivity')}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={s.partner_activity || []} margin={{ left: -16 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5ECE9" />
                  <XAxis dataKey="day" tickFormatter={short} fontSize={11} />
                  <YAxis allowDecimals={false} fontSize={11} />
                  <Tooltip />
                  <Bar dataKey="confirmations" name={t('admin.charts.confirmations')} fill={C.teal} radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>

            <ChartCard title={t('admin.charts.capacity')}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={(s.capacity_by_area || []).map((d) => ({ ...d, name: t(`areas.${d.area}`) }))} margin={{ left: -16 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5ECE9" />
                  <XAxis dataKey="name" fontSize={11} />
                  <YAxis allowDecimals={false} fontSize={11} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="capacity_2w" stackId="c" name={t('vehicle.2w')} fill={C.teal} />
                  <Bar dataKey="capacity_4w" stackId="c" name={t('vehicle.4w')} fill={C.deep} radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>

            <ChartCard title={t('admin.charts.accuracy')} hint={t('admin.charts.accuracyHint')}>
              {(s.report_accuracy?.agreed || 0) + (s.report_accuracy?.disagreed || 0) === 0 ? (
                <p className="flex h-full items-center justify-center text-sm text-ink-muted">{t('admin.charts.noData')}</p>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={[
                        { name: t('admin.charts.agreed'), value: s.report_accuracy.agreed },
                        { name: t('admin.charts.disagreed'), value: s.report_accuracy.disagreed },
                      ]}
                      dataKey="value"
                      innerRadius="45%"
                      outerRadius="75%"
                    >
                      <Cell fill={C.teal} />
                      <Cell fill={C.red} />
                    </Pie>
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                  </PieChart>
                </ResponsiveContainer>
              )}
            </ChartCard>
          </div>
        </div>
      ) : null}
    </div>
  );
}
