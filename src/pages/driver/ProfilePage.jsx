import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bell, LogOut, MessageSquareWarning, ShieldCheck, Trash2, UserRound, History, Store, ClipboardList, LayoutDashboard, Heart } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Badge, Button, Card, Modal, PageHeader } from '../../components/common/ui';
import { ProfileForm, DeleteAccountForm } from '../../components/forms/ProfileForms';
import LanguageSelector from '../../components/common/LanguageSelector';
import { homePathForRole } from '../../utils/permissions';
import { formatDate } from '../../utils/format';

export default function ProfilePage() {
  const { t, i18n } = useTranslation();
  const { user, profile, role, signOut, refreshProfile } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [deleteOpen, setDeleteOpen] = useState(false);

  const quickLinks = [
    { to: homePathForRole(role), label: 'nav.dashboard', icon: LayoutDashboard },
    { to: '/dashboard', label: 'fav.title', icon: Heart },
    { to: '/history', label: 'nav.history', icon: History },
    { to: '/notifications', label: 'nav.notifications', icon: Bell },
    { to: '/complaints', label: 'nav.complaints', icon: MessageSquareWarning },
    ...(role === 'contributor' || role === 'partner' || role === 'admin' ? [{ to: '/contributor', label: 'nav.submissions', icon: ClipboardList }] : []),
    { to: role === 'partner' || role === 'admin' ? '/partner' : '/partner/claim', label: role === 'partner' ? 'nav.myLanes' : 'partner.becomePartner', icon: Store },
    { to: '/privacy', label: 'nav.privacy', icon: ShieldCheck },
  ];

  return (
    <div className="mx-auto max-w-4xl px-4 py-5">
      <PageHeader icon={UserRound} title={t('profile.title')} subtitle={user?.email} />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Card className="p-4 sm:p-5">
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <Badge tone="brand">{t(`roles.${role}`)}</Badge>
            {role === 'partner' ? <Badge tone="ok">{t('partner.badge')}</Badge> : null}
            <span className="text-xs text-ink-muted">{t('profile.memberSince', { date: formatDate(profile?.created_at, i18n.language) })}</span>
          </div>
          <ProfileForm userId={user.id} profile={profile} onSaved={refreshProfile} />
          <p className="mt-4 text-xs text-ink-muted">{t('profile.roleNote')}</p>
        </Card>
        <div className="space-y-4">
          <Card className="p-2">
            <ul>
              {quickLinks.map((l) => (
                <li key={l.to + l.label}>
                  <Link to={l.to} className="flex min-h-[48px] items-center gap-3 rounded-xl px-3 text-sm font-semibold text-ink hover:bg-brand-mint">
                    <l.icon className="h-4 w-4 text-brand" aria-hidden="true" />
                    {t(l.label)}
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
          <Card className="p-4">
            <p className="mb-2 text-sm font-semibold text-ink">{t('common.language')}</p>
            <LanguageSelector variant="buttons" />
          </Card>
          <Card className="space-y-2 p-4">
            <Button
              variant="outline"
              className="w-full"
              icon={LogOut}
              onClick={async () => {
                await signOut().catch(() => {});
                navigate('/', { replace: true });
              }}
            >
              {t('auth.signOut')}
            </Button>
            <Button
              variant="ghost"
              className="w-full"
              onClick={async () => {
                await signOut({ everywhere: true }).catch(() => {});
                toast.success('auth.signedOutEverywhere');
                navigate('/', { replace: true });
              }}
            >
              {t('auth.signOutEverywhere')}
            </Button>
          </Card>
          <Card className="border-danger/25 p-4">
            <p className="font-semibold text-danger">{t('profile.deleteTitle')}</p>
            <p className="mt-1 text-sm text-ink-muted">{t('profile.deleteSummary')}</p>
            <Button variant="dangerOutline" className="mt-3 w-full" icon={Trash2} onClick={() => setDeleteOpen(true)}>
              {t('profile.deleteButton')}
            </Button>
          </Card>
        </div>
      </div>
      <Modal open={deleteOpen} onClose={() => setDeleteOpen(false)} title={t('profile.deleteTitle')} size="sm">
        <DeleteAccountForm
          onDeleted={() => {
            setDeleteOpen(false);
            toast.success('profile.deleted');
            window.location.assign('/');
          }}
        />
      </Modal>
    </div>
  );
}
