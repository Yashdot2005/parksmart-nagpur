import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import { useAsync } from '../../hooks/useAsync';
import { fetchNotifications, markNotificationsRead } from '../../services/authService';
import { Button, EmptyState, ErrorState, PageHeader, SkeletonList } from '../../components/common/ui';
import { formatDateTime, cn } from '../../utils/format';
import { safeInternalPath } from '../../utils/url';

/** Translates a notification from its kind + params (never stored HTML). */
export function notificationText(t, n) {
  const p = n.params || {};
  switch (n.kind) {
    case 'submission_status':
      return t(`notif.submission.${p.status}`, { lane: p.lane || '' });
    case 'claim_decision':
      return t(`notif.claim.${p.status}`, { lane: p.lane || '' });
    case 'complaint_update':
      return t(`notif.complaint.${p.status}`);
    case 'role_changed':
      return t('notif.roleChanged', { role: t(`roles.${p.role}`) });
    case 'zone_complaint':
      return t('notif.zoneComplaint', { category: t(`complaint.categories.${p.category}`) });
    case 'welcome':
      return t('notif.welcome');
    default:
      return t('notif.generic');
  }
}

export default function NotificationsPage() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const { data, loading, error, reload } = useAsync(() => fetchNotifications(user.id), [user.id]);
  const unread = (data || []).filter((n) => !n.read_at).length;

  useEffect(() => {
    if (!unread) return undefined;
    const id = setTimeout(() => markNotificationsRead(user.id).catch(() => {}), 2500);
    return () => clearTimeout(id);
  }, [unread, user.id]);

  return (
    <div className="mx-auto max-w-3xl px-4 py-5">
      <PageHeader
        icon={Bell}
        title={t('nav.notifications')}
        actions={
          unread ? (
            <Button variant="outline" size="sm" icon={CheckCheck} onClick={() => markNotificationsRead(user.id).then(reload).catch(() => {})}>
              {t('notif.markAllRead')}
            </Button>
          ) : null
        }
      />
      {loading ? <SkeletonList rows={3} /> : null}
      {error ? <ErrorState error={error} onRetry={reload} /> : null}
      {data && data.length === 0 ? <EmptyState icon={Bell} title={t('notif.empty')} /> : null}
      <ul className="space-y-2">
        {(data || []).map((n) => (
          <li key={n.id}>
            <Link
              to={safeInternalPath(n.link, '/notifications')}
              className={cn(
                'block rounded-2xl border bg-white px-4 py-3 shadow-card hover:border-brand-teal',
                n.read_at ? 'border-surface-line/70' : 'border-brand-teal/50 bg-brand-mint/30',
              )}
            >
              <p className="text-sm font-medium text-ink">{notificationText(t, n)}</p>
              <p className="mt-1 text-xs text-ink-muted">{formatDateTime(n.created_at, i18n.language)}</p>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
