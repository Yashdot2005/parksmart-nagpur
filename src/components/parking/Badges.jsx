import { ShieldCheck, Clock3, CircleDot, BadgeCheck, Ban } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Badge } from '../common/ui';
import { legalLabel } from '../../utils/legal';
import { cn } from '../../utils/format';

export const AVAILABILITY_COLORS = {
  available: { dot: 'bg-ok-bright', tone: 'ok', hex: '#16A34A' },
  limited: { dot: 'bg-warn-bright', tone: 'warn', hex: '#F59E0B' },
  full: { dot: 'bg-danger', tone: 'danger', hex: '#DC2626' },
  unknown: { dot: 'bg-[#94A3B8]', tone: 'neutral', hex: '#94A3B8' },
};

/** Current availability. Stale reports have already been converted to 'unknown'. */
export function AvailabilityBadge({ availability, className }) {
  const { t } = useTranslation();
  const status = availability?.status || 'unknown';
  const c = AVAILABILITY_COLORS[status];
  return (
    <Badge tone={c.tone} className={className}>
      <span className={cn('h-2 w-2 rounded-full', c.dot)} aria-hidden="true" />
      {status === 'unknown' ? t('avail.notConfirmed') : t(`avail.${status}`)}
    </Badge>
  );
}

/** Legal status: always separate from availability. */
export function LegalBadge({ legal, closed, className }) {
  const { t } = useTranslation();
  if (closed) {
    return (
      <Badge tone="danger" icon={Ban} className={className}>
        {t('legal.temporarilyClosed')}
      </Badge>
    );
  }
  const label = legalLabel(legal);
  return (
    <Badge tone={label.tone} icon={legal.legalNow ? Clock3 : CircleDot} className={className}>
      {t(label.key, label.params)}
    </Badge>
  );
}

export function VerifiedBadge({ className }) {
  const { t } = useTranslation();
  return (
    <Badge tone="brand" icon={ShieldCheck} className={className}>
      {t('zone.verified')}
    </Badge>
  );
}

export function PartnerBadge({ className }) {
  const { t } = useTranslation();
  return (
    <Badge tone="ok" icon={BadgeCheck} className={className}>
      {t('partner.badge')}
    </Badge>
  );
}

export function TrustPill({ trust, className }) {
  const { t } = useTranslation();
  const tone = trust.tier === 'high' ? 'ok' : trust.tier === 'medium' ? 'warn' : 'danger';
  return (
    <Badge tone={tone} className={className}>
      {t('trust.short', { score: trust.score })}
    </Badge>
  );
}

/** Explainable Trust Score breakdown. */
export function TrustBreakdown({ trust }) {
  const { t } = useTranslation();
  const rows = [
    ['verification', 40],
    ['freshness', 30],
    ['agreement', 20],
    ['partner', 10],
    ['complaints', 0],
  ];
  const barColor = trust.tier === 'high' ? 'bg-ok-bright' : trust.tier === 'medium' ? 'bg-warn-bright' : 'bg-danger';
  return (
    <div>
      <div className="flex items-end justify-between">
        <div>
          <p className="text-sm font-semibold text-ink">{t('trust.title')}</p>
          <p className="text-xs text-ink-muted">{t('trust.disclaimer')}</p>
        </div>
        <p className="text-2xl font-bold text-brand-deep">
          {trust.score}
          <span className="text-sm font-medium text-ink-muted">/100</span>
        </p>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-line/70" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={trust.score} aria-label={t('trust.title')}>
        <div className={cn('h-full rounded-full', barColor)} style={{ width: `${trust.score}%` }} />
      </div>
      <p className="mt-1 text-xs font-semibold text-ink-soft">{t(`trust.tier.${trust.tier}`)}</p>
      <dl className="mt-3 space-y-1.5 text-sm">
        {rows.map(([key, max]) => {
          const value = trust.breakdown[key];
          return (
            <div key={key} className="flex items-center justify-between gap-3">
              <dt className="text-ink-soft">{t(`trust.parts.${key}`)}</dt>
              <dd className={cn('font-semibold tabular-nums', value < 0 ? 'text-danger' : value > 0 ? 'text-ink' : 'text-ink-muted')}>
                {value > 0 ? '+' : ''}
                {value}
                {max ? <span className="font-normal text-ink-muted"> / {max}</span> : null}
              </dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}
