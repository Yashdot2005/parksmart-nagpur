import { Bike, Car, MapPin, Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { AvailabilityBadge, LegalBadge, TrustPill } from './Badges';
import { DemoBadge } from '../common/ui';
import { formatDistance } from '../../utils/distance';
import { cn } from '../../utils/format';

/** One-line "why" explanation from recommend.js parts. */
export function Explanation({ parts, className }) {
  const { t } = useTranslation();
  const text = parts.map((p) => t(p.key, p.params)).join(', ');
  return <p className={cn('text-xs text-ink-soft', className)}>{text.charAt(0).toUpperCase() + text.slice(1)}.</p>;
}

export default function ZoneCard({ item, onSelect, selected, rank, compact = false }) {
  const { t } = useTranslation();
  const { zone } = item;
  return (
    <button
      type="button"
      onClick={() => onSelect(zone.id)}
      aria-current={selected ? 'true' : undefined}
      className={cn(
        'block w-full rounded-2xl border bg-white p-3.5 text-left shadow-card transition',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-teal',
        selected ? 'border-brand-teal ring-1 ring-brand-teal' : 'border-surface-line/70 hover:border-brand-teal/60',
        !item.usable && 'opacity-80',
      )}
    >
      <div className="flex items-start gap-3">
        {rank ? (
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand text-xs font-bold text-white" aria-label={t('rec.rank', { rank })}>
            {rank}
          </span>
        ) : null}
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <p className="min-w-0 truncate font-semibold text-ink">{zone.name}</p>
            {item.distanceM !== null ? <span className="shrink-0 text-xs font-semibold text-ink-soft">{formatDistance(item.distanceM)}</span> : null}
          </div>
          <p className="mt-0.5 flex items-center gap-1 text-xs text-ink-muted">
            <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
            {t(`areas.${zone.area}`)}
            <span aria-hidden="true">·</span>
            <Bike className="h-3.5 w-3.5" aria-label={t('vehicle.2w')} /> {zone.capacity_2w}
            <Car className="ml-1 h-3.5 w-3.5" aria-label={t('vehicle.4w')} /> {zone.capacity_4w}
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <LegalBadge legal={item.legal} closed={item.closed} />
            <AvailabilityBadge availability={item.availability} />
            {!compact ? <TrustPill trust={item.trust} /> : null}
            {zone.is_demo ? <DemoBadge /> : null}
          </div>
          {rank ? (
            <div className="mt-2 flex items-start gap-1">
              <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-teal" aria-hidden="true" />
              <Explanation parts={item.explanation} />
            </div>
          ) : null}
        </div>
      </div>
    </button>
  );
}
