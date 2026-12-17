import { Link } from 'react-router-dom';
import { Car, Camera } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useZodForm } from '../../hooks/useZodForm';
import { registerSchema } from '../../utils/validation';
import { signUp } from '../../services/authService';
import { TextField, PasswordField, RadioCardGroup, CheckboxField } from './FormField';
import FormErrorSummary from './FormErrorSummary';
import { Button } from '../common/ui';

/** Public sign-up: Driver or Contributor only. Partner/Admin require an admin. */
export default function RegisterForm({ onRegistered, signUpFn = signUp }) {
  const { t, i18n } = useTranslation();
  const form = useZodForm(registerSchema, {
    defaultValues: { fullName: '', email: '', phone: '', role: 'driver', password: '', confirmPassword: '', acceptPrivacy: false },
    fieldMap: { password: 'password' },
  });

  const onSubmit = form.submit(async (values) => {
    await signUpFn({
      email: values.email,
      password: values.password,
      fullName: values.fullName,
      phone: values.phone,
      role: values.role,
      language: i18n.language,
    });
    onRegistered?.(values.email);
  });

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4" aria-label={t('auth.registerTitle')}>
      <FormErrorSummary submitFailed={form.submitFailed} errorCount={form.errorCount} formError={form.formError} />
      <RadioCardGroup
        form={form}
        name="role"
        label={t('auth.accountType')}
        required
        options={[
          { value: 'driver', label: t('roles.driver'), description: t('auth.driverDescription'), icon: Car },
          { value: 'contributor', label: t('roles.contributor'), description: t('auth.contributorDescription'), icon: Camera },
        ]}
      />
      <TextField form={form} name="fullName" label={t('auth.fullName')} required autoComplete="name" placeholder={t('auth.fullNamePlaceholder')} />
      <TextField form={form} name="email" type="email" label={t('auth.email')} required autoComplete="email" inputMode="email" placeholder={t('auth.emailPlaceholder')} />
      <TextField
        form={form}
        name="phone"
        type="tel"
        label={t('auth.mobile')}
        optional
        autoComplete="tel-national"
        inputMode="numeric"
        maxLength={10}
        placeholder="9876543210"
        hint={t('auth.mobileHint')}
      />
      <PasswordField form={form} name="password" label={t('auth.password')} required autoComplete="new-password" hint={t('auth.passwordHint')} />
      <PasswordField form={form} name="confirmPassword" label={t('auth.confirmPassword')} required autoComplete="new-password" />
      <CheckboxField
        form={form}
        name="acceptPrivacy"
        label={
          <>
            {t('auth.acceptPrivacy')}{' '}
            <Link to="/privacy" target="_blank" className="font-semibold text-brand underline">
              {t('nav.privacy')}
            </Link>
          </>
        }
      />
      <Button type="submit" size="lg" className="w-full" loading={form.formState.isSubmitting}>
        {t('auth.createAccount')}
      </Button>
      <p className="text-xs text-ink-muted">{t('auth.partnerNote')}</p>
    </form>
  );
}
