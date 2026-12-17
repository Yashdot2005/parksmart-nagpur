import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Crosshair, List, Map as MapIcon, SlidersHorizontal, Sparkles, ChevronUp, ChevronDown, LocateFixed, Radio } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useZones } from '../../hooks/useZones';
import { useGeolocation } from '../../hooks/useGeolocation';
import { useNow } from '../../hooks/useAsync';
import { useIsDesktop } from '../../hooks/useMediaQuery';
import { useAuth } from '../../context/AuthContext';
import { rankZones } from '../../utils/recommend';
import ZoneCard from '../../components/parking/ZoneCard';
import ZoneDetail from '../../components/parking/ZoneDetail';
import { DEFAULT_FILTERS, FilterPanel, SearchBox, VehicleToggle, activeFilterCount, applyFilters } from '../../components/parking/FilterBar';
import { Button, EmptyState, ErrorState, Modal, Segmented, SkeletonList, Spinner } from '../../components/common/ui';
import LanguageSelector from '../../components/common/LanguageSelector';
import { hasChosenLanguage, setLanguage } from '../../i18n';
import { logSearchEvent } from '../../services/parkingService';
import { cn } from '../../utils/format';

const ParkingMap = lazy(() => import('../../components/map/ParkingMap'));

function LocationNote() {
  const { t } = useTranslation();
  return <p className="text-xs text-ink-muted">{t('privacy.locationNotice')}</p>;
}

function WelcomeModal() {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(() => !hasChosenLanguage());
  const close = () => {
    setLanguage(i18n.language);
    setOpen(false);
  };
  return (
    <Modal open={open} onClose={close} title={t('welcome.title')} size="sm">
      <p className="text-sm text-ink-soft">{t('welcome.body')}</p>
      <p className="mb-2 mt-4 text-sm font-semibold text-ink">{t('welcome.chooseLanguage')}</p>
      <LanguageSelector variant="buttons" />
      <div className="mt-4 rounded-xl bg-warn-soft/70 px-3 py-2 text-xs text-ink">{t('welcome.legalNote')}</div>
      <Button className="mt-4 w-full" onClick={close}>
        {t('welcome.start')}
      </Button>
    </Modal>
  );
}

export default function ExplorePage() {
  const { t } = useTranslation();
  const { profile } = useAuth();
  const isDesktop = useIsDesktop();
  const now = useNow(30000);
  const [params, setParams] = useSearchParams();
  const { zones, statusById, loading, error, reload, refreshStatus, realtime } = useZones();
  const geo = useGeolocation();
  const [filters, setFilters] = useState(() => ({ ...DEFAULT_FILTERS, vehicle: profile?.preferred_vehicle || '2w' }));
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [view, setView] = useState('map');
  const [sheetExpanded, setSheetExpanded] = useState(false);
  const [flyTarget, setFlyTarget] = useState(null);
  const selectedId = params.get('zone');
  const searchLogTimer = useRef(null);

  const ranked = useMemo(
    () => rankZones(zones, { userLocation: geo.position, vehicle: filters.vehicle, statusById, now }),
    [zones, geo.position, filters.vehicle, statusById, now],
  );
  const filtered = useMemo(() => applyFilters(ranked, filters), [ranked, filters]);
  const best = useMemo(() => ranked.filter((r) => r.usable && r.compatible).slice(0, 3), [ranked]);
  const selected = ranked.find((r) => r.zone.id === selectedId) || null;

  const select = (id) => {
    const next = new URLSearchParams(params);
    if (id) next.set('zone', id);
    else next.delete('zone');
    setParams(next, { replace: !id });
    const item = ranked.find((r) => r.zone.id === id);
    if (item) {
      setFlyTarget({ lat: item.zone.latitude, lng: item.zone.longitude, at: Date.now() });
      logSearchEvent({ zoneId: id, vehicle: filters.vehicle });
    }
  };

  // anonymous, debounced demand signal - coordinates coarsened on device
  useEffect(() => {
    if (!filters.query && !filters.area) return undefined;
    clearTimeout(searchLogTimer.current);
    searchLogTimer.current = setTimeout(() => {
      const coarse = geo.position ? { lat: Math.round(geo.position.lat * 1000) / 1000, lng: Math.round(geo.position.lng * 1000) / 1000 } : null;
      logSearchEvent({ area: filters.area || null, query: filters.query || null, vehicle: filters.vehicle, location: coarse });
    }, 1500);
    return () => clearTimeout(searchLogTimer.current);
  }, [filters.query, filters.area, filters.vehicle, geo.position]);

  const locate = async () => {
    const p = await geo.request();
    if (p) setFlyTarget({ ...p, at: Date.now() });
  };

  const filterCount = activeFilterCount(filters);

  const list = (
    <div className="space-y-2.5">
      {loading ? <SkeletonList rows={4} /> : null}
      {error ? <ErrorState error={error} onRetry={reload} /> : null}
      {!loading && !error && filtered.length === 0 ? (
        <EmptyState
          title={t('map.noResults')}
          description={t('map.noResultsHint')}
          action={
            <Button variant="outline" size="sm" onClick={() => setFilters({ ...DEFAULT_FILTERS, vehicle: filters.vehicle })}>
              {t('map.filters.reset')}
            </Button>
          }
        />
      ) : null}
      {filtered.map((item) => (
        <ZoneCard key={item.zone.id} item={item} onSelect={select} selected={item.zone.id === selectedId} />
      ))}
    </div>
  );

  const bestNearMe = (
    <section aria-labelledby="best-near-me">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 id="best-near-me" className="flex items-center gap-1.5 text-sm font-bold text-brand-deep">
          <Sparkles className="h-4 w-4 text-brand-teal" aria-hidden="true" />
          {t('rec.title')}
        </h2>
        {!geo.position ? (
          <Button variant="ghost" size="sm" icon={Crosshair} loading={geo.status === 'locating'} onClick={locate}>
            {t('map.useMyLocation')}
          </Button>
        ) : null}
      </div>
      {geo.status === 'denied' ? <p className="mb-2 text-xs text-warn">{t('map.gpsDenied')}</p> : null}
      {!geo.position ? <p className="mb-2 text-xs text-ink-muted">{t('rec.noLocation')}</p> : null}
      <div className="space-y-2">
        {loading ? <SkeletonList rows={2} /> : null}
        {!loading && best.length === 0 ? <p className="rounded-xl bg-surface-bg px-3 py-2 text-sm text-ink-soft">{t('rec.none')}</p> : null}
        {best.map((item, i) => (
          <ZoneCard key={item.zone.id} item={item} rank={i + 1} onSelect={select} selected={item.zone.id === selectedId} compact />
        ))}
      </div>
    </section>
  );

  const detail = selected ? (
    <ZoneDetail item={selected} vehicle={filters.vehicle} onBack={() => select(null)} onChanged={refreshStatus} />
  ) : selectedId && !loading ? (
    <EmptyState title={t('errors.notFound')} action={<Button onClick={() => select(null)}>{t('common.back')}</Button>} />
  ) : null;

  const controls = (
    <div className="space-y-2.5">
      <SearchBox value={filters.query} onChange={(query) => setFilters((f) => ({ ...f, query }))} />
      <div className="flex items-center gap-2">
        <VehicleToggle value={filters.vehicle} onChange={(vehicle) => setFilters((f) => ({ ...f, vehicle }))} size="sm" />
        <Button variant="outline" size="sm" icon={SlidersHorizontal} onClick={() => setFiltersOpen(true)} className="ml-auto" aria-haspopup="dialog">
          {t('map.filters.title')}
          {filterCount ? <span className="rounded-full bg-brand px-1.5 text-[11px] text-white">{filterCount}</span> : null}
        </Button>
      </div>
      <label className="flex min-h-[40px] items-center gap-2 text-sm font-semibold text-ink">
        <input type="checkbox" className="h-5 w-5 accent-brand-teal" checked={filters.legalNow} onChange={(e) => setFilters((f) => ({ ...f, legalNow: e.target.checked }))} />
        {t('map.filters.legalNow')}
      </label>
    </div>
  );

  const mapNode = (
    <Suspense fallback={<Spinner className="h-full" />}>
      <ParkingMap
        className="h-full w-full"
        items={filtered}
        selectedId={selectedId}
        onSelect={select}
        userLocation={geo.position}
        flyTarget={flyTarget}
      />
    </Suspense>
  );

  const legend = (
    <div className="pointer-events-auto flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-white/95 px-3 py-1.5 text-[11px] font-semibold text-ink-soft shadow-card">
      {[
        ['bg-ok-bright', 'avail.available'],
        ['bg-warn-bright', 'avail.limited'],
        ['bg-danger', 'avail.full'],
        ['bg-[#94A3B8]', 'avail.unknown'],
      ].map(([c, k]) => (
        <span key={k} className="flex items-center gap-1">
          <span className={cn('h-2.5 w-2.5 rounded-full', c)} aria-hidden="true" />
          {t(k)}
        </span>
      ))}
      <span className="flex items-center gap-1" title={t(`map.realtime.${realtime}`)}>
        <Radio className={cn('h-3 w-3', realtime === 'live' ? 'text-ok' : 'text-ink-muted')} aria-hidden="true" />
        {t(`map.realtime.${realtime}`)}
      </span>
    </div>
  );

  if (isDesktop) {
    return (
      <div className="flex h-[calc(100dvh-3.5rem)]">
        <h1 className="sr-only">{t('welcome.title')}</h1>
        <WelcomeModal />
        <aside className="flex w-[420px] shrink-0 flex-col border-r border-surface-line bg-surface-bg">
          <div className="space-y-3 overflow-y-auto p-4">
            {selected || selectedId ? (
              detail
            ) : (
              <>
                {controls}
                {bestNearMe}
                <LocationNote />
                <h2 className="pt-2 text-sm font-bold text-brand-deep">{t('map.allLanes', { count: filtered.length })}</h2>
                {list}
              </>
            )}
          </div>
        </aside>
        <div className="relative flex-1">
          {mapNode}
          <div className="pointer-events-none absolute left-3 top-3 z-[500]">{legend}</div>
          <button
            type="button"
            onClick={locate}
            className="absolute bottom-24 right-3 z-[500] flex h-11 w-11 items-center justify-center rounded-xl bg-white text-brand shadow-lift"
            aria-label={t('map.useMyLocation')}
          >
            <LocateFixed className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <Modal open={filtersOpen} onClose={() => setFiltersOpen(false)} title={t('map.filters.title')} size="sm">
          <FilterPanel filters={filters} setFilters={setFilters} onReset={() => setFilters({ ...DEFAULT_FILTERS, vehicle: filters.vehicle })} />
        </Modal>
      </div>
    );
  }

  /* ---------------- mobile / tablet ---------------- */
  return (
    <div className="relative h-[calc(100dvh-3.5rem-4.5rem-env(safe-area-inset-bottom))]">
      <h1 className="sr-only">{t('welcome.title')}</h1>
      <WelcomeModal />
      <div className="absolute inset-x-0 top-0 z-[600] space-y-2 bg-gradient-to-b from-surface-bg via-surface-bg/95 to-transparent px-3 pb-4 pt-3">
        {controls}
        <div className="flex items-center justify-between gap-2">
          <Segmented
            size="sm"
            label={t('map.viewLabel')}
            value={view}
            onChange={setView}
            options={[
              { value: 'map', label: t('map.mapView'), icon: MapIcon },
              { value: 'list', label: t('map.listView'), icon: List },
            ]}
          />
          <Button variant="outline" size="sm" icon={Crosshair} loading={geo.status === 'locating'} onClick={locate}>
            {t('map.nearMe')}
          </Button>
        </div>
      </div>

      {view === 'map' ? (
        <>
          <div className="absolute inset-0">{mapNode}</div>
          <div className="pointer-events-none absolute inset-x-3 top-[188px] z-[500]">{legend}</div>
          <section
            className={cn(
              'absolute inset-x-0 bottom-0 z-[700] flex flex-col rounded-t-3xl border-t border-surface-line bg-white shadow-lift transition-[max-height] duration-300',
              selected ? 'max-h-[82%]' : sheetExpanded ? 'max-h-[75%]' : 'max-h-[44%]',
            )}
            aria-label={selected ? selected.zone.name : t('rec.title')}
          >
            <button
              type="button"
              onClick={() => (selected ? select(null) : setSheetExpanded((v) => !v))}
              className="flex w-full flex-col items-center pt-2"
              aria-label={selected ? t('common.close') : sheetExpanded ? t('map.collapse') : t('map.expand')}
              aria-expanded={selected ? true : sheetExpanded}
            >
              <span className="h-1.5 w-10 rounded-full bg-surface-line" aria-hidden="true" />
              {!selected ? (sheetExpanded ? <ChevronDown className="h-4 w-4 text-ink-muted" aria-hidden="true" /> : <ChevronUp className="h-4 w-4 text-ink-muted" aria-hidden="true" />) : null}
            </button>
            <div className="overflow-y-auto overscroll-contain px-4 pb-4">
              {selected || selectedId ? (
                detail
              ) : (
                <div className="space-y-3">
                  {bestNearMe}
                  <LocationNote />
                  {sheetExpanded ? (
                    <>
                      <h2 className="pt-1 text-sm font-bold text-brand-deep">{t('map.allLanes', { count: filtered.length })}</h2>
                      {list}
                    </>
                  ) : null}
                </div>
              )}
            </div>
          </section>
        </>
      ) : (
        <div className="absolute inset-0 overflow-y-auto px-3 pb-6 pt-[200px]">
          {selected || selectedId ? (
            <div className="rounded-2xl bg-white p-4 shadow-card">{detail}</div>
          ) : (
            <div className="space-y-4">
              {bestNearMe}
              <LocationNote />
              <h2 className="text-sm font-bold text-brand-deep">{t('map.allLanes', { count: filtered.length })}</h2>
              {list}
            </div>
          )}
        </div>
      )}

      <Modal open={filtersOpen} onClose={() => setFiltersOpen(false)} title={t('map.filters.title')} size="sm">
        <FilterPanel filters={filters} setFilters={setFilters} onReset={() => setFilters({ ...DEFAULT_FILTERS, vehicle: filters.vehicle })} />
      </Modal>
    </div>
  );
}
