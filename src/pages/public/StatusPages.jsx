import { Link } from 'react-router-dom';
import { ShieldOff, Compass, Settings2, UserX } from 'lucide-react';
import { useTranslation } from 'react-i18next';

function StatusLayout({ icon: Icon, title, body, children }) {
  const { t } = useTranslation();
  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4 py-10">
      <div className="max-w-md text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-mint text-brand">
          <Icon className="h-7 w-7" aria-hidden="true" />
        </div>
        <h1 className="text-xl font-bold text-brand-deep">{title}</h1>
        <p className="mt-2 text-sm text-ink-muted">{body}</p>
        <div className="mt-6 flex justify-center gap-2">
          {children}
          <Link to="/" className="inline-flex min-h-[44px] items-center rounded-xl bg-brand px-4 font-semibold text-white hover:bg-brand-deep">
            {t('errors.goHome')}
          </Link>
        </div>
      </div>
    </div>
  );
}

export function ForbiddenPage() {
  const { t } = useTranslation();
  return <StatusLayout icon={ShieldOff} title={t('errors.forbiddenTitle')} body={t('errors.forbiddenBody')} />;
}

export function NotFoundPage() {
  const { t } = useTranslation();
  return <StatusLayout icon={Compass} title={t('errors.notFoundTitle')} body={t('errors.notFoundBody')} />;
}

export function NotConfiguredPage() {
  const { t } = useTranslation();
  return <StatusLayout icon={Settings2} title={t('demo.notConfiguredTitle')} body={t('demo.notConfiguredBody')} />;
}

export function AccountDisabledPage() {
  const { t } = useTranslation();
  return <StatusLayout icon={UserX} title={t('errors.accountDisabledTitle')} body={t('errors.accountDisabled')} />;
}
