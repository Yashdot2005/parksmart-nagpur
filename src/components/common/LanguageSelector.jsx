import { Languages } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { SUPPORTED_LANGUAGES, setLanguage } from '../../i18n';
import { cn } from '../../utils/format';

/** Compact select for headers; `variant="buttons"` renders large buttons (first-visit chooser). */
export default function LanguageSelector({ variant = 'select', className, onChosen }) {
  const { t, i18n } = useTranslation();
  if (variant === 'buttons') {
    return (
      <div className={cn('grid grid-cols-3 gap-2', className)} role="radiogroup" aria-label={t('common.language')}>
        {SUPPORTED_LANGUAGES.map((l) => (
          <button
            key={l.code}
            type="button"
            role="radio"
            aria-checked={i18n.language === l.code}
            lang={l.code}
            onClick={() => {
              setLanguage(l.code);
              onChosen?.(l.code);
            }}
            className={cn(
              'min-h-[48px] rounded-xl border px-2 text-sm font-semibold transition',
              i18n.language === l.code ? 'border-brand-teal bg-brand-mint text-brand-deep' : 'border-surface-line bg-white text-ink hover:border-brand-teal',
            )}
          >
            {l.label}
          </button>
        ))}
      </div>
    );
  }
  return (
    <label className={cn('relative inline-flex items-center', className)}>
      <span className="sr-only">{t('common.language')}</span>
      <Languages className="pointer-events-none absolute left-2.5 h-4 w-4 text-ink-muted" aria-hidden="true" />
      <select
        value={i18n.language}
        onChange={(e) => setLanguage(e.target.value)}
        className="min-h-[40px] appearance-none rounded-xl border border-surface-line bg-white py-1.5 pl-8 pr-3 text-sm font-medium text-ink focus:outline-none focus:ring-2 focus:ring-brand-teal/40"
      >
        {SUPPORTED_LANGUAGES.map((l) => (
          <option key={l.code} value={l.code} lang={l.code}>
            {l.label}
          </option>
        ))}
      </select>
    </label>
  );
}
