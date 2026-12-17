import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { MailCheck, KeyRound, CheckCircle2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Card, Spinner } from '../../components/common/ui';
import LoginForm from '../../components/forms/LoginForm';
import RegisterForm from '../../components/forms/RegisterForm';
import { ForgotPasswordForm, ResetPasswordForm } from '../../components/forms/PasswordForms';
import { Logo } from '../../components/layout/AppShell';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { NotConfiguredPage } from './StatusPages';
import { homePathForRole } from '../../utils/permissions';

function AuthLayout({ title, subtitle, children, footer }) {
  const { t } = useTranslation();
  const { configured } = useAuth();
  return (
    <div className="mx-auto flex min-h-[calc(100dvh-8rem)] w-full max-w-md flex-col justify-center px-4 py-8">
      <div className="mb-6 flex justify-center">
        <Logo />
      </div>
      <Card className="p-5 sm:p-7">
        <h1 className="text-xl font-bold text-brand-deep">{title}</h1>
        {subtitle ? <p className="mt-1 text-sm text-ink-muted">{subtitle}</p> : null}
        {!configured ? (
          <p role="note" className="mt-4 rounded-xl bg-[#EEF2FF] px-3 py-2 text-xs text-[#3730A3]">{t('demo.notConfigured')}</p>
        ) : null}
        <div className="mt-5">{children}</div>
      </Card>
      {footer ? <div className="mt-4 text-center text-sm text-ink-soft">{footer}</div> : null}
    </div>
  );
}

export function LoginPage() {
  const { t } = useTranslation();
  // Redirect after sign-in is handled by <GuestOnlyRoute> using the safe ?next= path.
  return (
    <AuthLayout
      title={t('auth.signInTitle')}
      subtitle={t('auth.signInSubtitle')}
      footer={
        <>
          {t('auth.noAccount')}{' '}
          <Link to="/register" className="font-semibold text-brand hover:underline">
            {t('auth.createAccount')}
          </Link>
        </>
      }
    >
      <LoginForm />
    </AuthLayout>
  );
}

export function RegisterPage() {
  const { t } = useTranslation();
  const [sentTo, setSentTo] = useState(null);
  if (sentTo) {
    return (
      <AuthLayout title={t('auth.checkEmailTitle')}>
        <div className="flex flex-col items-center text-center">
          <MailCheck className="h-12 w-12 text-brand-teal" aria-hidden="true" />
          <p className="mt-3 text-sm text-ink-soft" role="status">
            {t('auth.checkEmailBody', { email: sentTo })}
          </p>
          <Link to="/login" className="mt-5 font-semibold text-brand hover:underline">
            {t('auth.backToSignIn')}
          </Link>
        </div>
      </AuthLayout>
    );
  }
  return (
    <AuthLayout
      title={t('auth.registerTitle')}
      subtitle={t('auth.registerSubtitle')}
      footer={
        <>
          {t('auth.haveAccount')}{' '}
          <Link to="/login" className="font-semibold text-brand hover:underline">
            {t('auth.signIn')}
          </Link>
        </>
      }
    >
      <RegisterForm onRegistered={setSentTo} />
    </AuthLayout>
  );
}

export function ForgotPasswordPage() {
  const { t } = useTranslation();
  const [sent, setSent] = useState(false);
  return (
    <AuthLayout
      title={t('auth.forgotTitle')}
      subtitle={sent ? null : t('auth.forgotSubtitle')}
      footer={
        <Link to="/login" className="font-semibold text-brand hover:underline">
          {t('auth.backToSignIn')}
        </Link>
      }
    >
      {sent ? (
        <p role="status" className="flex items-start gap-2 text-sm text-ink-soft">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-ok" aria-hidden="true" />
          {t('auth.resetSent')}
        </p>
      ) : (
        <ForgotPasswordForm onSent={() => setSent(true)} />
      )}
    </AuthLayout>
  );
}

export function ResetPasswordPage() {
  const { t } = useTranslation();
  const { configured, session, loading, clearRecovery, role } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  if (!configured) return <NotConfiguredPage />;
  if (loading) return <Spinner className="min-h-[50vh]" />;
  return (
    <AuthLayout title={t('auth.resetTitle')} subtitle={session ? t('auth.resetSubtitle') : null}>
      {session ? (
        <ResetPasswordForm
          onDone={() => {
            clearRecovery();
            toast.success('auth.passwordUpdated');
            navigate(homePathForRole(role), { replace: true });
          }}
        />
      ) : (
        <div className="text-center">
          <KeyRound className="mx-auto h-10 w-10 text-ink-muted" aria-hidden="true" />
          <p className="mt-3 text-sm text-ink-soft">{t('auth.resetLinkInvalid')}</p>
          <Link to="/forgot-password" className="mt-4 inline-block font-semibold text-brand hover:underline">
            {t('auth.requestNewLink')}
          </Link>
        </div>
      )}
    </AuthLayout>
  );
}

/** Email-verification landing page (PKCE code is exchanged by supabase-js). */
export function AuthCallbackPage() {
  const { t } = useTranslation();
  const { loading, session, role } = useAuth();
  const navigate = useNavigate();
  useEffect(() => {
    if (!loading && session && role) {
      const id = setTimeout(() => navigate(homePathForRole(role), { replace: true }), 1500);
      return () => clearTimeout(id);
    }
    return undefined;
  }, [loading, session, role, navigate]);
  if (loading) return <Spinner className="min-h-[50vh]" />;
  return (
    <AuthLayout title={session ? t('auth.verifiedTitle') : t('auth.verifyFailedTitle')}>
      <p className="text-sm text-ink-soft" role="status">
        {session ? t('auth.verifiedBody') : t('auth.verifyFailedBody')}
      </p>
      {!session ? (
        <Link to="/login" className="mt-4 inline-block font-semibold text-brand hover:underline">
          {t('auth.backToSignIn')}
        </Link>
      ) : null}
    </AuthLayout>
  );
}
