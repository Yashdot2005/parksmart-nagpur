import { AlertCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';

/**
 * One-line, small red error directly under a field. The wrapper is always
 * rendered as a polite live region so screen readers announce new errors;
 * when empty it takes no space (no layout shift).
 */
export default function FieldError({ id, error }) {
  const { t } = useTranslation();
  const message = typeof error === 'string' ? error : error?.message;
  return (
    <div id={id} aria-live="polite" aria-atomic="true">
      {message ? (
        <p className="mt-1.5 flex items-start gap-1 text-[13px] font-medium leading-snug text-danger" data-testid="field-error">
          <AlertCircle className="mt-[1px] h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{t(message, { defaultValue: t('validation.invalidValue') })}</span>
        </p>
      ) : null}
    </div>
  );
}
