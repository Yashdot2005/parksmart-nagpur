/* shadcn/ui-style primitives styled with Tailwind. */
import { forwardRef, useEffect, useId, useRef } from 'react';
import { Loader2, X, Inbox } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '../../utils/format';

const BUTTON_VARIANTS = {
  primary: 'bg-brand text-white hover:bg-brand-deep shadow-sm',
  teal: 'bg-brand-teal text-white hover:bg-brand-tealDark shadow-sm',
  secondary: 'bg-brand-mint text-brand-deep hover:bg-[#d3ede6]',
  outline: 'border border-surface-line bg-white text-ink hover:border-brand-teal hover:text-brand-deep',
  ghost: 'text-ink hover:bg-brand-mint/70',
  danger: 'bg-danger text-white hover:bg-[#a51f1f] shadow-sm',
  dangerOutline: 'border border-danger/40 bg-white text-danger hover:bg-danger-soft',
};
const BUTTON_SIZES = {
  sm: 'min-h-[36px] px-3 text-sm',
  md: 'min-h-[44px] px-4 text-[15px]',
  lg: 'min-h-[50px] px-5 text-base',
  icon: 'h-11 w-11',
};

export const Button = forwardRef(function Button(
  { variant = 'primary', size = 'md', loading = false, disabled, className, children, type = 'button', icon: Icon, ...props },
  ref,
) {
  const { t } = useTranslation();
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        'inline-flex select-none items-center justify-center gap-2 rounded-xl font-semibold transition',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-teal focus-visible:ring-offset-2',
        'disabled:cursor-not-allowed disabled:opacity-60',
        BUTTON_VARIANTS[variant],
        BUTTON_SIZES[size],
        className,
      )}
      {...props}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : Icon ? <Icon className="h-4 w-4" aria-hidden="true" /> : null}
      {loading && size !== 'icon' ? <span>{typeof children === 'string' ? children : t('common.pleaseWait')}</span> : children}
    </button>
  );
});

export function Card({ className, children, as: Tag = 'div', ...props }) {
  return (
    <Tag className={cn('rounded-2xl border border-surface-line/70 bg-surface-card shadow-card', className)} {...props}>
      {children}
    </Tag>
  );
}

const BADGE_TONES = {
  neutral: 'bg-surface-bg text-ink-soft border-surface-line',
  ok: 'bg-ok-soft text-ok border-ok/20',
  warn: 'bg-warn-soft text-warn border-warn/25',
  danger: 'bg-danger-soft text-danger border-danger/20',
  brand: 'bg-brand-mint text-brand-deep border-brand-teal/25',
  demo: 'bg-[#EEF2FF] text-[#3730A3] border-[#C7D2FE]',
};

export function Badge({ tone = 'neutral', className, children, icon: Icon }) {
  return (
    <span className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-semibold', BADGE_TONES[tone], className)}>
      {Icon ? <Icon className="h-3.5 w-3.5" aria-hidden="true" /> : null}
      {children}
    </span>
  );
}

export function DemoBadge({ className }) {
  const { t } = useTranslation();
  return (
    <Badge tone="demo" className={className}>
      {t('demo.badge')}
    </Badge>
  );
}

export function Spinner({ className, label }) {
  const { t } = useTranslation();
  return (
    <div role="status" className={cn('flex items-center justify-center gap-2 p-6 text-ink-muted', className)}>
      <Loader2 className="h-5 w-5 animate-spin text-brand-teal" aria-hidden="true" />
      <span className="text-sm">{label || t('common.loading')}</span>
    </div>
  );
}

export function Skeleton({ className }) {
  return <div className={cn('animate-pulse rounded-xl bg-surface-line/60', className)} aria-hidden="true" />;
}

export function SkeletonList({ rows = 3 }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-3" role="status" aria-label={t('common.loading')}>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="rounded-2xl border border-surface-line/70 bg-white p-4">
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="mt-3 h-3 w-1/2" />
          <Skeleton className="mt-2 h-3 w-1/3" />
        </div>
      ))}
    </div>
  );
}

export function EmptyState({ icon: Icon = Inbox, title, description, action }) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-surface-line bg-white/60 px-6 py-10 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-brand-mint text-brand">
        <Icon className="h-6 w-6" aria-hidden="true" />
      </div>
      <p className="font-semibold text-ink">{title}</p>
      {description ? <p className="mt-1 max-w-sm text-sm text-ink-muted">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function ErrorState({ error, onRetry }) {
  const { t } = useTranslation();
  return (
    <div role="alert" className="rounded-2xl border border-danger/20 bg-danger-soft/60 p-4 text-sm text-danger">
      <p className="font-semibold">{t(error ? 'errors.loadFailed' : 'errors.unknown')}</p>
      {onRetry ? (
        <Button variant="dangerOutline" size="sm" className="mt-3" onClick={onRetry}>
          {t('common.retry')}
        </Button>
      ) : null}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions, icon: Icon }) {
  return (
    <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="flex items-center gap-2 text-xl font-bold text-brand-deep sm:text-2xl">
          {Icon ? <Icon className="h-6 w-6 shrink-0 text-brand-teal" aria-hidden="true" /> : null}
          <span className="min-w-0 break-words">{title}</span>
        </h1>
        {subtitle ? <p className="mt-1 text-sm text-ink-muted">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

/** Accessible modal dialog: Esc closes, focus moves inside and returns afterwards. */
export function Modal({ open, onClose, title, children, size = 'md', footer }) {
  const { t } = useTranslation();
  const ref = useRef(null);
  const titleId = useId();
  useEffect(() => {
    if (!open) return undefined;
    const previous = document.activeElement;
    const node = ref.current;
    const focusable = node?.querySelector('input,select,textarea,button:not([data-close])');
    (focusable || node)?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
      if (e.key === 'Tab' && node) {
        const items = [...node.querySelectorAll('a[href],button:not([disabled]),input,select,textarea,[tabindex]:not([tabindex="-1"])')];
        if (!items.length) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      previous?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[1100] flex items-end justify-center bg-brand-deep/40 p-0 backdrop-blur-[2px] sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={cn(
          'flex max-h-[92dvh] w-full flex-col rounded-t-3xl bg-white shadow-lift outline-none sm:rounded-2xl',
          size === 'sm' && 'sm:max-w-md',
          size === 'md' && 'sm:max-w-lg',
          size === 'lg' && 'sm:max-w-2xl',
          size === 'xl' && 'sm:max-w-4xl',
        )}
      >
        <div className="flex items-center justify-between gap-3 border-b border-surface-line px-5 py-3.5">
          <h2 id={titleId} className="text-base font-bold text-brand-deep">
            {title}
          </h2>
          <button type="button" data-close onClick={onClose} className="-mr-2 flex h-10 w-10 items-center justify-center rounded-full text-ink-muted hover:bg-surface-bg hover:text-ink" aria-label={t('common.close')}>
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
        {footer ? <div className="border-t border-surface-line px-5 py-3">{footer}</div> : null}
      </div>
    </div>
  );
}

/** Segmented control (tabs/filters). */
export function Segmented({ value, onChange, options, label, className, size = 'md' }) {
  return (
    <div role="radiogroup" aria-label={label} className={cn('inline-flex rounded-xl border border-surface-line bg-white p-1', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            'inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 font-semibold transition',
            size === 'sm' ? 'min-h-[34px] text-xs' : 'min-h-[38px] text-sm',
            value === o.value ? 'bg-brand text-white shadow-sm' : 'text-ink-soft hover:text-brand-deep',
          )}
        >
          {o.icon ? <o.icon className="h-4 w-4" aria-hidden="true" /> : null}
          {o.label}
        </button>
      ))}
    </div>
  );
}

/**
 * Responsive data table: real table from md up, stacked cards on phones.
 * columns: [{ key, header, render?(row), className?, hideOnMobile? }]
 */
export function ResponsiveTable({ columns, rows, rowKey = 'id', caption, mobileTitle, actions }) {
  return (
    <div>
      <div className="hidden overflow-x-auto rounded-2xl border border-surface-line/70 bg-white shadow-card md:block">
        <table className="w-full min-w-[640px] text-left text-sm">
          {caption ? <caption className="sr-only">{caption}</caption> : null}
          <thead className="bg-surface-bg/80 text-xs uppercase tracking-wide text-ink-muted">
            <tr>
              {columns.map((c) => (
                <th key={c.key} scope="col" className={cn('px-4 py-3 font-semibold', c.className)}>
                  {c.header}
                </th>
              ))}
              {actions ? <th scope="col" className="px-4 py-3 text-right font-semibold" /> : null}
            </tr>
          </thead>
          <tbody className="divide-y divide-surface-line/70">
            {rows.map((row) => (
              <tr key={row[rowKey]} className="align-top hover:bg-surface-bg/50">
                {columns.map((c) => (
                  <td key={c.key} className={cn('px-4 py-3 text-ink', c.className)}>
                    {c.render ? c.render(row) : row[c.key]}
                  </td>
                ))}
                {actions ? <td className="px-4 py-3 text-right">{actions(row)}</td> : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="space-y-3 md:hidden">
        {rows.map((row) => (
          <li key={row[rowKey]} className="rounded-2xl border border-surface-line/70 bg-white p-4 shadow-card">
            {mobileTitle ? <div className="mb-2 font-semibold text-ink">{mobileTitle(row)}</div> : null}
            <dl className="grid grid-cols-[minmax(0,auto)_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm">
              {columns
                .filter((c) => !c.hideOnMobile)
                .map((c) => (
                  <div key={c.key} className="contents">
                    <dt className="text-ink-muted">{c.header}</dt>
                    <dd className="min-w-0 break-words text-ink">{c.render ? c.render(row) : row[c.key]}</dd>
                  </div>
                ))}
            </dl>
            {actions ? <div className="mt-3 flex flex-wrap gap-2">{actions(row)}</div> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function StatCard({ label, value, icon: Icon, hint, tone = 'brand' }) {
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{label}</p>
        {Icon ? (
          <span className={cn('flex h-9 w-9 items-center justify-center rounded-xl', tone === 'warn' ? 'bg-warn-soft text-warn' : tone === 'danger' ? 'bg-danger-soft text-danger' : 'bg-brand-mint text-brand')}>
            <Icon className="h-5 w-5" aria-hidden="true" />
          </span>
        ) : null}
      </div>
      <p className="mt-2 text-2xl font-bold text-brand-deep">{value}</p>
      {hint ? <p className="mt-1 text-xs text-ink-muted">{hint}</p> : null}
    </Card>
  );
}
