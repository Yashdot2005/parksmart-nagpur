import { Search, SlidersHorizontal, Bike, Car, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Segmented, Button } from '../common/ui';
import { AREAS } from '../../utils/validation';
import { cn } from '../../utils/format';

export const DEFAULT_FILTERS = Object.freeze({
  query: '',
  vehicle: '2w',
  area: '',
  availability: 'any',
  legalNow: false,
  minTrust: 0,
});

export function applyFilters(items, filters) {
  const q = filters.query.trim().toLowerCase();
  return items.filter(({ zone, availability, usable, trust }) => {
    if (q && !`${zone.name} ${zone.area}`.toLowerCase().includes(q)) return false;
    if (filters.area && zone.area !== filters.area) return false;
    if (filters.vehicle === '2w' && !(zone.capacity_2w > 0)) return false;
    if (filters.vehicle === '4w' && !(zone.capacity_4w > 0)) return false;
    if (filters.availability !== 'any' && availability.status !== filters.availability) return false;
    if (filters.legalNow && !usable) return false;
    if (trust.score < filters.minTrust) return false;
    return true;
  });
}

export function activeFilterCount(f) {
  return [f.area, f.availability !== 'any', f.legalNow, f.minTrust > 0].filter(Boolean).length;
}

export function SearchBox({ value, onChange }) {
  const { t } = useTranslation();
  return (
    <label className="relative block">
      <span className="sr-only">{t('map.searchLabel')}</span>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" aria-hidden="true" />
      <input
        type="search"
        value={value}
        maxLength={80}
        onChange={(e) => onChange(e.target.value)}
        placeholder={t('map.searchPlaceholder')}
        className="block min-h-[44px] w-full rounded-xl border border-surface-line bg-white py-2 pl-9 pr-9 text-[15px] shadow-sm placeholder:text-ink-muted/70 focus:border-brand-teal focus:outline-none focus:ring-2 focus:ring-brand-teal/25"
      />
      {value ? (
        <button type="button" onClick={() => onChange('')} className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-ink-muted" aria-label={t('common.clear')}>
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      ) : null}
    </label>
  );
}

export function VehicleToggle({ value, onChange, size }) {
  const { t } = useTranslation();
  return (
    <Segmented
      label={t('vehicle.label')}
      value={value}
      onChange={onChange}
      size={size}
      options={[
        { value: '2w', label: t('vehicle.2wShort'), icon: Bike },
        { value: '4w', label: t('vehicle.4wShort'), icon: Car },
      ]}
    />
  );
}

/** Full filter panel (used inline on desktop and inside a sheet on mobile). */
export function FilterPanel({ filters, setFilters, onReset }) {
  const { t } = useTranslation();
  const set = (patch) => setFilters((f) => ({ ...f, ...patch }));
  const chip = (active) =>
    cn(
      'min-h-[40px] rounded-full border px-3 text-sm font-semibold transition',
      active ? 'border-brand bg-brand text-white' : 'border-surface-line bg-white text-ink-soft hover:border-brand-teal',
    );
  return (
    <div className="space-y-4">
      <div>
        <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-muted">{t('map.filters.area')}</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={chip(!filters.area)} onClick={() => set({ area: '' })} aria-pressed={!filters.area}>
            {t('map.filters.allAreas')}
          </button>
          {AREAS.map((a) => (
            <button key={a} type="button" className={chip(filters.area === a)} onClick={() => set({ area: a })} aria-pressed={filters.area === a}>
              {t(`areas.${a}`)}
            </button>
          ))}
        </div>
      </div>
      <div>
        <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-muted">{t('map.filters.availability')}</p>
        <div className="flex flex-wrap gap-2">
          {['any', 'available', 'limited', 'full', 'unknown'].map((s) => (
            <button key={s} type="button" className={chip(filters.availability === s)} onClick={() => set({ availability: s })} aria-pressed={filters.availability === s}>
              {s === 'any' ? t('map.filters.any') : s === 'unknown' ? t('avail.notConfirmed') : t(`avail.${s}`)}
            </button>
          ))}
        </div>
      </div>
      <label className="flex min-h-[44px] items-center justify-between gap-3 rounded-xl border border-surface-line bg-white px-3">
        <span className="text-sm font-semibold text-ink">{t('map.filters.legalNow')}</span>
        <input type="checkbox" className="h-5 w-5 accent-brand-teal" checked={filters.legalNow} onChange={(e) => set({ legalNow: e.target.checked })} />
      </label>
      <div>
        <label htmlFor="min-trust" className="mb-1.5 flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-ink-muted">
          <span>{t('map.filters.minTrust')}</span>
          <span className="text-sm normal-case text-ink">{filters.minTrust}</span>
        </label>
        <input
          id="min-trust"
          type="range"
          min={0}
          max={100}
          step={10}
          value={filters.minTrust}
          onChange={(e) => set({ minTrust: Number(e.target.value) })}
          className="w-full accent-brand-teal"
        />
      </div>
      <Button variant="ghost" size="sm" icon={SlidersHorizontal} onClick={onReset}>
        {t('map.filters.reset')}
      </Button>
    </div>
  );
}
