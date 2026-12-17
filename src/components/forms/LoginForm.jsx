import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useZodForm } from '../../hooks/useZodForm';
import { loginSchema } from '../../utils/validation';
import { signIn } from '../../services/authService';
import { loginLockout } from '../../utils/antiSpam';
import { AppError } from '../../utils/errorHandler';
import { TextField, PasswordField } from './FormField';
import FormErrorSummary from './FormErrorSummary';
import { Button } from '../common/ui';

const FAIL_KEY = 'parksmart.loginFailures';

function readFailures() {
  try {
    return JSON.parse(sessionStorage.getItem(FAIL_KEY) || '[]').filter((n) => typeof n === 'number');
  } catch {
    return [];
  }
}

/**
 * Login. Failure messages are generic (no hint whether the email exists).
 * A client-side back-off complements Supabase Auth's server-side rate limits.
 */
export default function LoginForm({ onSuccess, signInFn = signIn }) {
  const { t } = useTranslation();
  const form = useZodForm(loginSchema, { defaultValues: { email: '', password: '' } });
  const [lock, setLock] = useState(() => loginLockout(readFailures()));

  useEffect(() => {
    if (!lock.locked) return undefined;
    const id = setInterval(() => setLock(loginLockout(readFailures())), 1000);
    return () => clearInterval(id);
  }, [lock.locked]);

  const onSubmit = form.submit(async ({ email, password }) => {
    const current = loginLockout(readFailures());
    if (current.locked) {
      setLock(current);
      throw new AppError('auth_rate_limited');
    }
    try {
      await signInFn(email, password);
      sessionStorage.removeItem(FAIL_KEY);
      onSuccess?.();
    } catch (err) {
      const failures = [...readFailures(), Date.now()].slice(-20);
      sessionStorage.setItem(FAIL_KEY, JSON.stringify(failures));
      setLock(loginLockout(failures));
      form.resetField('password', { keepError: false });
      throw err;
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4" aria-label={t('auth.signInTitle')}>
      <FormErrorSummary submitFailed={form.submitFailed} errorCount={form.errorCount} formError={form.formError} />
      <TextField form={form} name="email" type="email" label={t('auth.email')} required autoComplete="email" inputMode="email" placeholder={t('auth.emailPlaceholder')} />
      <PasswordField form={form} name="password" label={t('auth.password')} required autoComplete="current-password" />
      <div className="flex justify-end">
        <Link to="/forgot-password" className="text-sm font-semibold text-brand hover:underline">
          {t('auth.forgotPassword')}
        </Link>
      </div>
      {lock.locked ? (
        <p role="status" className="text-sm font-medium text-warn">
          {t('auth.lockedOut', { seconds: lock.retryAfterSec })}
        </p>
      ) : null}
      <Button type="submit" size="lg" className="w-full" loading={form.formState.isSubmitting} disabled={lock.locked}>
        {t('auth.signIn')}
      </Button>
    </form>
  );
}
