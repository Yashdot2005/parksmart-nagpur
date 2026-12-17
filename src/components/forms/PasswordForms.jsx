import { useTranslation } from 'react-i18next';
import { useZodForm } from '../../hooks/useZodForm';
import { forgotPasswordSchema, resetPasswordSchema } from '../../utils/validation';
import { requestPasswordReset, updatePassword } from '../../services/authService';
import { TextField, PasswordField } from './FormField';
import FormErrorSummary from './FormErrorSummary';
import { Button } from '../common/ui';

export function ForgotPasswordForm({ onSent }) {
  const { t } = useTranslation();
  const form = useZodForm(forgotPasswordSchema, { defaultValues: { email: '' } });
  const onSubmit = form.submit(async ({ email }) => {
    await requestPasswordReset(email);
    onSent?.(email);
  });
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <FormErrorSummary submitFailed={form.submitFailed} errorCount={form.errorCount} formError={form.formError} />
      <TextField form={form} name="email" type="email" label={t('auth.email')} required autoComplete="email" inputMode="email" placeholder={t('auth.emailPlaceholder')} />
      <Button type="submit" size="lg" className="w-full" loading={form.formState.isSubmitting}>
        {t('auth.sendResetLink')}
      </Button>
    </form>
  );
}

export function ResetPasswordForm({ onDone }) {
  const { t } = useTranslation();
  const form = useZodForm(resetPasswordSchema, { defaultValues: { password: '', confirmPassword: '' }, fieldMap: { password: 'password' } });
  const onSubmit = form.submit(async ({ password }) => {
    await updatePassword(password);
    onDone?.();
  });
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <FormErrorSummary submitFailed={form.submitFailed} errorCount={form.errorCount} formError={form.formError} />
      <PasswordField form={form} name="password" label={t('auth.newPassword')} required autoComplete="new-password" hint={t('auth.passwordHint')} />
      <PasswordField form={form} name="confirmPassword" label={t('auth.confirmPassword')} required autoComplete="new-password" />
      <Button type="submit" size="lg" className="w-full" loading={form.formState.isSubmitting}>
        {t('auth.updatePassword')}
      </Button>
    </form>
  );
}
