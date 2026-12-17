import { lazy, Suspense, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Flame, Handshake, MapPinned, MessageSquareWarning, Pencil, ScrollText, Search, ShieldOff, UserCog, Users, UserX, UserCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAsync } from '../../hooks/useAsync';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  fetchAllZones,
  updateZone,
  fetchComplaints,
  updateComplaint,
  fetchUsers,
  setUserRole,
  setUserDisabled,
  fetchClaims,
  decideClaim,
  revokePartner,
  fetchHeatmapPoints,
  fetchAuditLogs,
} from '../../services/adminService';
import { Badge, Button, Card, DemoBadge, EmptyState, ErrorState, Modal, PageHeader, ResponsiveTable, Segmented, SkeletonList, Spinner } from '../../components/common/ui';
import {
  ZoneEditForm,
  ComplaintResolutionForm,
  UserRoleForm,
  DisableUserForm,
  ClaimDecisionForm,
  RevokeReasonForm,
} from '../../components/verification/AdminForms';
import { formatDateTime } from '../../utils/format';
import { formatTime12 } from '../../utils/legal';
import { ALL_ROLES } from '../../utils/permissions';

const HeatmapMap = lazy(() => import('./HeatmapMap'));

/* ------------------------------ Lanes ------------------------------ */

export function LaneManagementPage() {
  const { t } = useTranslation();
  const toast = useToast();
  const [query, setQuery] = useState('');
  const [revoking, setRevoking] = useState(null);
  const { data, loading, error, reload } = useAsync(() => fetchAllZones(), []);
  const rows = useMemo(() => (data || []).filter((z) => `${z.name} ${z.area}`.toLowerCase().includes(query.trim().toLowerCase())), [data, query]);
  return (
    <div>
      <PageHeader icon={MapPinned} title={t('admin.lanes.title')} subtitle={t('admin.lanes.subtitle')} />
      <label className="relative mb-4 block max-w-sm">
        <span className="sr-only">{t('common.search')}</span>
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" aria-hidden="true" />
        <input
          type="search"
          value={query}
          maxLength={80}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('admin.lanes.search')}
          className="min-h-[44px] w-full rounded-xl border border-surface-line bg-white pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand-teal/30"
        />
      </label>
      {loading ? <SkeletonList rows={3} /> : null}
      {error ? <ErrorState error={error} onRetry={reload} /> : null}
      {data && rows.length === 0 ? <EmptyState icon={MapPinned} title={t('admin.lanes.empty')} /> : null}
      {rows.length ? (
        <ResponsiveTable
          caption={t('admin.lanes.title')}
          rows={rows}
          mobileTitle={(z) => z.name}
          columns={[
            {
              key: 'name',
              header: t('admin.zone.name'),
              hideOnMobile: true,
              render: (z) => (
                <span className="flex flex-wrap items-center gap-1 font-semibold">
                  {z.name}
                  {z.is_demo ? <DemoBadge /> : null}
                </span>
              ),
            },
            { key: 'area', header: t('submission.area'), render: (z) => t(`areas.${z.area}`) },
            {
              key: 'hours',
              header: t('admin.zone.legalHours'),
              render: (z) => (z.allowed_from ? `${formatTime12(z.allowed_from)} – ${formatTime12(z.allowed_to)}` : t('legal.allDay')),
            },
            { key: 'cap', header: t('admin.lanes.capacity'), render: (z) => `${z.capacity_2w} / ${z.capacity_4w}` },
            {
              key: 'status',
              header: t('admin.zone.verificationStatus'),
              render: (z) => (
                <span className="flex flex-wrap gap-1">
                  <Badge tone={z.verification_status === 'approved' ? 'ok' : 'warn'}>{t(`admin.zone.verification.${z.verification_status}`)}</Badge>
                  <Badge tone={z.is_active ? 'brand' : 'neutral'}>{z.is_active ? t('admin.zone.activeShort') : t('zone.inactive')}</Badge>
                </span>
              ),
            },
            { key: 'partner', header: t('admin.lanes.partner'), render: (z) => z.partner_name || '—' },
          ]}
          actions={(z) => (
            <span className="flex flex-wrap justify-end gap-2">
              <Link to={`/admin/lanes/${z.id}`} className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-surface-line bg-white px-3 text-sm font-semibold hover:border-brand-teal">
                <Pencil className="h-4 w-4" aria-hidden="true" />
                {t('common.edit')}
              </Link>
              {z.partner_id ? (
                <Button variant="dangerOutline" size="sm" icon={ShieldOff} onClick={() => setRevoking(z)}>
                  {t('admin.lanes.revokePartner')}
                </Button>
              ) : null}
            </span>
          )}
        />
      ) : null}
      <Modal open={Boolean(revoking)} onClose={() => setRevoking(null)} title={t('admin.lanes.revokePartner')} size="sm">
        <p className="mb-3 text-sm text-ink-soft">{t('admin.lanes.revokeExplain', { partner: revoking?.partner_name || '', lane: revoking?.name || '' })}</p>
        <RevokeReasonForm
          submitLabel={t('admin.lanes.revokePartner')}
          onSave={async (reason) => {
            await revokePartner(revoking.id, reason);
            toast.success('admin.lanes.partnerRevoked');
            setRevoking(null);
            reload();
          }}
        />
      </Modal>
    </div>
  );
}

export function ZoneEditPage() {
  const { t } = useTranslation();
  const { id } = useParams();
  const toast = useToast();
  const navigate = useNavigate();
  const { data, loading, error, reload } = useAsync(() => fetchAllZones(), []);
  const zone = (data || []).find((z) => z.id === id);
  return (
    <div className="max-w-2xl">
      <PageHeader icon={Pencil} title={zone ? zone.name : t('admin.lanes.edit')} subtitle={t('admin.lanes.editSubtitle')} />
      {loading ? <Spinner /> : null}
      {error ? <ErrorState error={error} onRetry={reload} /> : null}
      {data && !zone ? <EmptyState title={t('errors.notFound')} /> : null}
      {zone ? (
        <Card className="p-4 sm:p-6">
          <ZoneEditForm
            zone={zone}
            onSave={async (values) => {
              await updateZone(zone.id, values);
              toast.success('admin.lanes.saved');
              navigate('/admin/lanes');
            }}
          />
        </Card>
      ) : null}
    </div>
  );
}

/* ---------------------------- Complaints --------------------------- */

export function AdminComplaintsPage() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const [status, setStatus] = useState('open');
  const [active, setActive] = useState(null);
  const { data, loading, error, reload } = useAsync(() => fetchComplaints(status === 'all' ? null : status), [status]);
  return (
    <div>
      <PageHeader icon={MessageSquareWarning} title={t('admin.complaints.title')} subtitle={t('admin.complaints.subtitle')} />
      <div className="mb-4 overflow-x-auto">
        <Segmented
          size="sm"
          label={t('admin.complaints.filter')}
          value={status}
          onChange={setStatus}
          options={['open', 'in_review', 'resolved', 'dismissed', 'all'].map((s) => ({ value: s, label: s === 'all' ? t('common.all') : t(`complaint.status.${s}`) }))}
        />
      </div>
      {loading ? <SkeletonList rows={3} /> : null}
      {error ? <ErrorState error={error} onRetry={reload} /> : null}
      {data && data.length === 0 ? <EmptyState icon={MessageSquareWarning} title={t('admin.complaints.empty')} /> : null}
      <ul className="space-y-3">
        {(data || []).map((c) => (
          <li key={c.id}>
            <Card className="p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex flex-wrap items-center gap-2 font-semibold text-ink">
                  {t(`complaint.categories.${c.category}`)}
                  {c.is_demo ? <DemoBadge /> : null}
                </span>
                <Badge tone={c.status === 'resolved' ? 'ok' : c.status === 'dismissed' ? 'neutral' : 'warn'}>{t(`complaint.status.${c.status}`)}</Badge>
              </div>
              <p className="mt-1 text-xs text-ink-muted">
                {c.parking_zones?.name || t('complaint.noLane')} · {c.profiles?.full_name || t('admin.complaints.anonymous')} · {formatDateTime(c.created_at, i18n.language)}
              </p>
              <p className="mt-2 break-words text-sm text-ink-soft">{c.description}</p>
              {c.resolution_note ? <p className="mt-2 rounded-lg bg-surface-bg px-3 py-2 text-sm">{c.resolution_note}</p> : null}
              {c.status === 'open' || c.status === 'in_review' ? (
                <Button size="sm" variant="outline" className="mt-3" onClick={() => setActive(c)}>
                  {t('admin.complaints.update')}
                </Button>
              ) : null}
            </Card>
          </li>
        ))}
      </ul>
      <Modal open={Boolean(active)} onClose={() => setActive(null)} title={t('admin.complaints.update')}>
        {active ? (
          <ComplaintResolutionForm
            complaint={active}
            onSave={async (newStatus, note) => {
              await updateComplaint(active.id, newStatus, note);
              toast.success('admin.complaints.updated');
              setActive(null);
              reload();
            }}
          />
        ) : null}
      </Modal>
    </div>
  );
}

/* ------------------------------ Users ------------------------------ */

export function UsersPage() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [applied, setApplied] = useState({ search: '', role: '' });
  const [roleTarget, setRoleTarget] = useState(null);
  const [disableTarget, setDisableTarget] = useState(null);
  const { data, loading, error, reload } = useAsync(() => fetchUsers(applied), [applied.search, applied.role]);

  return (
    <div>
      <PageHeader icon={Users} title={t('admin.users.title')} subtitle={t('admin.users.subtitle')} />
      <form
        className="mb-4 flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          setApplied({ search: search.trim().slice(0, 80), role });
        }}
      >
        <label className="relative flex-1">
          <span className="sr-only">{t('common.search')}</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" aria-hidden="true" />
          <input
            type="search"
            value={search}
            maxLength={80}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('admin.users.search')}
            className="min-h-[44px] w-full rounded-xl border border-surface-line bg-white pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand-teal/30"
          />
        </label>
        <label>
          <span className="sr-only">{t('admin.users.role')}</span>
          <select value={role} onChange={(e) => setRole(e.target.value)} className="min-h-[44px] w-full rounded-xl border border-surface-line bg-white px-3 text-sm sm:w-auto">
            <option value="">{t('admin.users.allRoles')}</option>
            {ALL_ROLES.map((r) => (
              <option key={r} value={r}>
                {t(`roles.${r}`)}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit" icon={Search}>
          {t('common.search')}
        </Button>
      </form>
      {loading ? <SkeletonList rows={3} /> : null}
      {error ? <ErrorState error={error} onRetry={reload} /> : null}
      {data && data.length === 0 ? <EmptyState icon={Users} title={t('admin.users.empty')} /> : null}
      {data && data.length ? (
        <ResponsiveTable
          caption={t('admin.users.title')}
          rows={data}
          mobileTitle={(u) => u.full_name}
          columns={[
            { key: 'name', header: t('auth.fullName'), hideOnMobile: true, render: (u) => <span className="font-semibold">{u.full_name}</span> },
            { key: 'email', header: t('auth.email'), render: (u) => <span className="break-all">{u.email}</span> },
            {
              key: 'role',
              header: t('admin.users.role'),
              render: (u) => (
                <span className="flex flex-wrap gap-1">
                  <Badge tone="brand">{t(`roles.${u.role}`)}</Badge>
                  {u.is_disabled ? <Badge tone="danger">{t('admin.users.disabled')}</Badge> : null}
                  {!u.email_verified ? <Badge tone="warn">{t('admin.users.unverified')}</Badge> : null}
                </span>
              ),
            },
            { key: 'joined', header: t('admin.users.joined'), render: (u) => formatDateTime(u.created_at, i18n.language) },
          ]}
          actions={(u) =>
            u.id === user.id ? (
              <span className="text-xs text-ink-muted">{t('admin.users.you')}</span>
            ) : (
              <span className="flex flex-wrap justify-end gap-2">
                <Button size="sm" variant="outline" icon={UserCog} onClick={() => setRoleTarget(u)}>
                  {t('admin.users.changeRole')}
                </Button>
                <Button size="sm" variant={u.is_disabled ? 'outline' : 'dangerOutline'} icon={u.is_disabled ? UserCheck : UserX} onClick={() => setDisableTarget(u)}>
                  {u.is_disabled ? t('admin.users.enable') : t('admin.users.disable')}
                </Button>
              </span>
            )
          }
        />
      ) : null}
      <Modal open={Boolean(roleTarget)} onClose={() => setRoleTarget(null)} title={t('admin.users.changeRoleFor', { name: roleTarget?.full_name || '' })} size="sm">
        {roleTarget ? (
          <UserRoleForm
            actorId={user.id}
            target={roleTarget}
            onSave={async (newRole, reason) => {
              await setUserRole(roleTarget.id, newRole, reason);
              toast.success('admin.users.roleChanged');
              setRoleTarget(null);
              reload();
            }}
          />
        ) : null}
      </Modal>
      <Modal open={Boolean(disableTarget)} onClose={() => setDisableTarget(null)} title={disableTarget?.is_disabled ? t('admin.users.enable') : t('admin.users.disable')} size="sm">
        {disableTarget ? (
          <DisableUserForm
            disabling={!disableTarget.is_disabled}
            onSave={async (reason) => {
              await setUserDisabled(disableTarget.id, !disableTarget.is_disabled, reason);
              toast.success('admin.users.statusChanged');
              setDisableTarget(null);
              reload();
            }}
          />
        ) : null}
      </Modal>
    </div>
  );
}

/* ----------------------------- Partners ---------------------------- */

export function PartnersPage() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const [status, setStatus] = useState('pending');
  const [active, setActive] = useState(null);
  const { data, loading, error, reload } = useAsync(() => fetchClaims(status === 'all' ? null : status), [status]);
  return (
    <div>
      <PageHeader icon={Handshake} title={t('admin.claims.title')} subtitle={t('admin.claims.subtitle')} />
      <div className="mb-4 overflow-x-auto">
        <Segmented
          size="sm"
          label={t('admin.claims.filter')}
          value={status}
          onChange={setStatus}
          options={['pending', 'approved', 'rejected', 'revoked', 'all'].map((s) => ({ value: s, label: s === 'all' ? t('common.all') : t(`claim.status.${s}`) }))}
        />
      </div>
      {loading ? <SkeletonList rows={3} /> : null}
      {error ? <ErrorState error={error} onRetry={reload} /> : null}
      {data && data.length === 0 ? <EmptyState icon={Handshake} title={t('admin.claims.empty')} /> : null}
      {data && data.length ? (
        <ResponsiveTable
          caption={t('admin.claims.title')}
          rows={data}
          mobileTitle={(c) => c.parking_zones?.name}
          columns={[
            { key: 'lane', header: t('claim.lane'), hideOnMobile: true, render: (c) => <span className="font-semibold">{c.parking_zones?.name}</span> },
            { key: 'who', header: t('admin.claims.applicant'), render: (c) => c.profiles?.full_name },
            { key: 'shop', header: t('claim.shopName'), render: (c) => `${c.shop_name} (${t(`claim.relationships.${c.relationship}`)})` },
            { key: 'phone', header: t('claim.contactPhone'), render: (c) => c.contact_phone },
            {
              key: 'status',
              header: t('admin.verify.status'),
              render: (c) => (
                <span className="flex flex-wrap gap-1">
                  <Badge tone={c.status === 'approved' ? 'ok' : c.status === 'pending' ? 'warn' : 'neutral'}>{t(`claim.status.${c.status}`)}</Badge>
                  {c.is_demo ? <DemoBadge /> : null}
                </span>
              ),
            },
            { key: 'at', header: t('admin.verify.submitted'), render: (c) => formatDateTime(c.created_at, i18n.language) },
          ]}
          actions={(c) =>
            c.status === 'pending' ? (
              <Button size="sm" onClick={() => setActive(c)}>
                {t('admin.claims.decide')}
              </Button>
            ) : null
          }
        />
      ) : null}
      <Modal open={Boolean(active)} onClose={() => setActive(null)} title={t('admin.claims.decideFor', { lane: active?.parking_zones?.name || '' })}>
        {active ? (
          <>
            {active.message ? <p className="mb-3 rounded-xl bg-surface-bg px-3 py-2 text-sm">{active.message}</p> : null}
            <ClaimDecisionForm
              onDecide={async (approve, reason) => {
                await decideClaim(active.id, approve, reason);
                toast.success(approve ? 'admin.claims.approved' : 'admin.claims.rejected');
                setActive(null);
                reload();
              }}
            />
          </>
        ) : null}
      </Modal>
    </div>
  );
}

/* ------------------------------ Heatmap ---------------------------- */

export function HeatmapPage() {
  const { t } = useTranslation();
  const [days, setDays] = useState('30');
  const { data, loading, error, reload } = useAsync(() => fetchHeatmapPoints(Number(days)), [days]);
  return (
    <div>
      <PageHeader icon={Flame} title={t('admin.heatmap.title')} subtitle={t('admin.heatmap.subtitle')} />
      <div className="mb-3 overflow-x-auto">
        <Segmented
          size="sm"
          label={t('admin.heatmap.period')}
          value={days}
          onChange={setDays}
          options={['7', '30', '90'].map((d) => ({ value: d, label: t('admin.heatmap.days', { count: Number(d) }) }))}
        />
      </div>
      {error ? <ErrorState error={error} onRetry={reload} /> : null}
      <Card className="overflow-hidden">
        <Suspense fallback={<Spinner className="h-[60vh]" />}>{loading ? <Spinner className="h-[60vh]" /> : <HeatmapMap points={data || []} />}</Suspense>
      </Card>
      <p className="mt-2 text-xs text-ink-muted">{t('admin.heatmap.privacy')}</p>
    </div>
  );
}

/* ----------------------------- Audit logs -------------------------- */

const AUDIT_FILTERS = ['', 'submission', 'zone', 'user', 'claim', 'partner', 'qr', 'complaint', 'auth', 'permission', 'account'];

export function AuditLogsPage() {
  const { t, i18n } = useTranslation();
  const [action, setAction] = useState('');
  const { data, loading, error, reload } = useAsync(() => fetchAuditLogs({ action }), [action]);
  return (
    <div>
      <PageHeader icon={ScrollText} title={t('admin.audit.title')} subtitle={t('admin.audit.subtitle')} />
      <label className="mb-4 block max-w-xs">
        <span className="mb-1 block text-sm font-semibold">{t('admin.audit.filter')}</span>
        <select value={action} onChange={(e) => setAction(e.target.value)} className="min-h-[44px] w-full rounded-xl border border-surface-line bg-white px-3 text-sm">
          {AUDIT_FILTERS.map((a) => (
            <option key={a} value={a}>
              {a ? a : t('common.all')}
            </option>
          ))}
        </select>
      </label>
      {loading ? <SkeletonList rows={4} /> : null}
      {error ? <ErrorState error={error} onRetry={reload} /> : null}
      {data && data.length === 0 ? <EmptyState icon={ScrollText} title={t('admin.audit.empty')} /> : null}
      {data && data.length ? (
        <ResponsiveTable
          caption={t('admin.audit.title')}
          rows={data}
          mobileTitle={(r) => <code className="text-sm">{r.action}</code>}
          columns={[
            { key: 'at', header: t('admin.audit.time'), render: (r) => formatDateTime(r.created_at, i18n.language) },
            { key: 'action', header: t('admin.audit.action'), hideOnMobile: true, render: (r) => <code className="text-xs">{r.action}</code> },
            { key: 'actor', header: t('admin.audit.actor'), render: (r) => `${r.actor_role || t('admin.audit.system')} · ${r.actor_id ? r.actor_id.slice(0, 8) : '—'}` },
            { key: 'entity', header: t('admin.audit.entity'), render: (r) => `${r.entity_type}${r.entity_id ? ` · ${String(r.entity_id).slice(0, 8)}` : ''}` },
            {
              key: 'meta',
              header: t('admin.audit.details'),
              render: (r) => <code className="block max-w-xs whitespace-pre-wrap break-all text-[11px] text-ink-soft">{JSON.stringify(r.metadata)}</code>,
            },
          ]}
        />
      ) : null}
      <p className="mt-3 text-xs text-ink-muted">{t('admin.audit.immutable')}</p>
    </div>
  );
}
