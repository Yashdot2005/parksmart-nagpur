import { useState } from 'react';
import { AlertCircle, Eye, EyeOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import FieldError from './FieldError';
import { cn } from '../../utils/format';

export function inputClass(invalid, extra) {
  return cn(
    'block w-full min-h-[44px] rounded-xl border bg-white px-3.5 py-2.5 text-[15px] text-ink shadow-sm transition',
    'placeholder:text-ink-muted/70 focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-surface-bg',
    invalid
      ? 'border-danger pr-10 focus:border-danger focus:ring-danger/25'
      : 'border-surface-line focus:border-brand-teal focus:ring-brand-teal/25',
    extra,
  );
}

/**
 * The single reusable field wrapper used by every form:
 * label (always), optional hint, the control, and a one-line inline error.
 * Wires id / aria-invalid / aria-describedby / aria-required for the control.
 *
 * Usage:
 *   <FormField id="email" label="Email" error={errors.email} required>
 *     {(a11y) => <input {...a11y} {...register('email')} className={inputClass(a11y['aria-invalid'])} />}
 *   </FormField>
 */
export default function FormField({ id, label, error, hint, required = false, optional = false, className, children, showIcon = true }) {
  const { t } = useTranslation();
  const errorId = `${id}-error`;
  const hintId = hint ? `${id}-hint` : undefined;
  const invalid = Boolean(error);
  const a11y = {
    id,
    'aria-invalid': invalid ? 'true' : 'false',
    'aria-describedby': [hintId, errorId].filter(Boolean).join(' '),
    'aria-required': required ? 'true' : undefined,
  };
  return (
    <div className={cn('min-w-0', className)}>
      <label htmlFor={id} className="mb-1.5 flex items-baseline justify-between gap-2 text-sm font-semibold text-ink">
        <span>
          {label}
          {required ? (
            <span className="ml-0.5 text-danger" aria-hidden="true">
              *
            </span>
          ) : null}
        </span>
        {optional ? <span className="text-xs font-normal text-ink-muted">{t('common.optional')}</span> : null}
      </label>
      <div className="relative">
        {children(a11y)}
        {invalid && showIcon ? (
          <AlertCircle className="pointer-events-none absolute right-3 top-3 h-5 w-5 text-danger" aria-hidden="true" />
        ) : null}
      </div>
      {hint ? (
        <p id={hintId} className="mt-1 text-xs text-ink-muted">
          {hint}
        </p>
      ) : null}
      <FieldError id={errorId} error={error} />
    </div>
  );
}

/* ---------- convenience wrappers built on FormField ---------- */

export function TextField({ form, name, label, type = 'text', required, optional, hint, placeholder, autoComplete, inputMode, className, ...rest }) {
  const error = form.formState.errors[name];
  return (
    <FormField id={`f-${name}`} label={label} error={error} required={required} optional={optional} hint={hint} className={className}>
      {(a11y) => (
        <input
          {...a11y}
          type={type}
          placeholder={placeholder}
          autoComplete={autoComplete}
          inputMode={inputMode}
          className={inputClass(Boolean(error))}
          {...form.register(name)}
          {...rest}
        />
      )}
    </FormField>
  );
}

export function PasswordField({ form, name, label, required, hint, autoComplete = 'current-password' }) {
  const { t } = useTranslation();
  const [visible, setVisible] = useState(false);
  const error = form.formState.errors[name];
  return (
    <FormField id={`f-${name}`} label={label} error={error} required={required} hint={hint} showIcon={false}>
      {(a11y) => (
        <>
          <input
            {...a11y}
            type={visible ? 'text' : 'password'}
            autoComplete={autoComplete}
            className={inputClass(Boolean(error), 'pr-12')}
            {...form.register(name)}
          />
          <button
            type="button"
            onClick={() => setVisible((v) => !v)}
            className="absolute right-1 top-1 flex h-9 w-10 items-center justify-center rounded-lg text-ink-muted hover:text-ink focus-visible:ring-2 focus-visible:ring-brand-teal"
            aria-label={visible ? t('auth.hidePassword') : t('auth.showPassword')}
            aria-pressed={visible}
          >
            {visible ? <EyeOff className="h-5 w-5" aria-hidden="true" /> : <Eye className="h-5 w-5" aria-hidden="true" />}
          </button>
        </>
      )}
    </FormField>
  );
}

export function TextAreaField({ form, name, label, required, optional, hint, rows = 3, maxLength, placeholder }) {
  const error = form.formState.errors[name];
  const value = form.watch(name) || '';
  return (
    <FormField
      id={`f-${name}`}
      label={label}
      error={error}
      required={required}
      optional={optional}
      hint={hint ?? (maxLength ? `${value.length}/${maxLength}` : undefined)}
    >
      {(a11y) => (
        <textarea {...a11y} rows={rows} placeholder={placeholder} className={inputClass(Boolean(error), 'resize-y')} {...form.register(name)} />
      )}
    </FormField>
  );
}

export function SelectField({ form, name, label, required, optional, hint, options, placeholder }) {
  const error = form.formState.errors[name];
  return (
    <FormField id={`f-${name}`} label={label} error={error} required={required} optional={optional} hint={hint} showIcon={false}>
      {(a11y) => (
        <select {...a11y} className={inputClass(Boolean(error), 'appearance-auto pr-8')} {...form.register(name)}>
          {placeholder !== undefined ? <option value="">{placeholder}</option> : null}
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      )}
    </FormField>
  );
}

export function CheckboxField({ form, name, label, description }) {
  const error = form.formState.errors[name];
  const id = `f-${name}`;
  return (
    <div>
      <label htmlFor={id} className="flex min-h-[44px] cursor-pointer items-start gap-3 rounded-xl py-1">
        <input
          id={id}
          type="checkbox"
          aria-invalid={error ? 'true' : 'false'}
          aria-describedby={`${id}-error`}
          className={cn('mt-0.5 h-5 w-5 shrink-0 rounded border-surface-line accent-brand-teal', error && 'outline outline-2 outline-danger')}
          {...form.register(name)}
        />
        <span className="text-sm text-ink">
          {label}
          {description ? <span className="mt-0.5 block text-xs text-ink-muted">{description}</span> : null}
        </span>
      </label>
      <FieldError id={`${id}-error`} error={error} />
    </div>
  );
}

/** Large tappable radio cards (vehicle, account type, availability...). */
export function RadioCardGroup({ form, name, label, options, required, columns = 2 }) {
  const error = form.formState.errors[name];
  const current = form.watch(name);
  const id = `f-${name}`;
  return (
    <fieldset aria-describedby={`${id}-error`} aria-invalid={error ? 'true' : 'false'}>
      <legend className="mb-1.5 text-sm font-semibold text-ink">
        {label}
        {required ? (
          <span className="ml-0.5 text-danger" aria-hidden="true">
            *
          </span>
        ) : null}
      </legend>
      <div className={cn('grid gap-2', columns === 2 && 'grid-cols-2', columns === 3 && 'grid-cols-3', columns === 4 && 'grid-cols-2 sm:grid-cols-4')}>
        {options.map((o, i) => {
          const checked = current === o.value;
          return (
            <label
              key={o.value}
              className={cn(
                'flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border bg-white px-3 py-2.5 text-sm font-medium transition',
                'focus-within:ring-2 focus-within:ring-brand-teal/40',
                checked ? 'border-brand-teal bg-brand-mint text-brand-deep' : 'border-surface-line text-ink hover:border-brand-teal/60',
                error && !checked && 'border-danger/60',
              )}
            >
              <input type="radio" value={o.value} id={i === 0 ? id : undefined} className="sr-only" {...form.register(name)} />
              {o.icon ? <o.icon className="h-4 w-4 shrink-0" aria-hidden="true" /> : null}
              <span className="min-w-0">
                <span className="block break-words">{o.label}</span>
                {o.description ? <span className="block text-xs font-normal text-ink-muted">{o.description}</span> : null}
              </span>
            </label>
          );
        })}
      </div>
      <FieldError id={`${id}-error`} error={error} />
    </fieldset>
  );
}
