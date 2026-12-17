import { useEffect, useState } from 'react';
import { MapContainer, TileLayer, Marker, useMap, useMapEvents } from 'react-leaflet';
import { Crosshair, MapPin } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { DEFAULT_CENTER, MAX_BOUNDS, TILE_ATTRIBUTION, TILE_URL, pickerIcon } from './mapConfig';
import { Button } from '../common/ui';
import FieldError from '../forms/FieldError';
import { isWithinNagpur } from '../../utils/distance';
import { cn } from '../../utils/format';

function ClickHandler({ onPick }) {
  useMapEvents({
    click(e) {
      onPick(e.latlng.lat, e.latlng.lng);
    },
  });
  return null;
}

function Recenter({ position }) {
  const map = useMap();
  useEffect(() => {
    if (position) map.setView([position.lat, position.lng], Math.max(map.getZoom(), 17));
  }, [map, position]);
  return null;
}

/**
 * Location picker for forms: tap the map or use GPS. Writes latitude/longitude
 * into the form (validated by Zod + database bounds). Errors render inline.
 */
export default function MapPicker({ form, latName = 'latitude', lngName = 'longitude', label }) {
  const { t } = useTranslation();
  const lat = form.watch(latName);
  const lng = form.watch(lngName);
  const [gpsState, setGpsState] = useState('idle');
  const [recenterTo, setRecenterTo] = useState(null);
  const error = form.formState.errors[latName] || form.formState.errors[lngName];
  const hasPoint = lat !== '' && lng !== '' && lat !== undefined && lng !== undefined && Number.isFinite(Number(lat)) && Number.isFinite(Number(lng));

  const setPoint = (la, ln, recenter = false) => {
    const opts = { shouldValidate: true, shouldDirty: true, shouldTouch: true };
    form.setValue(latName, la.toFixed(6), opts);
    form.setValue(lngName, ln.toFixed(6), opts);
    if (recenter) setRecenterTo({ lat: la, lng: ln });
  };

  const useGps = () => {
    if (!navigator.geolocation) {
      setGpsState('unavailable');
      return;
    }
    setGpsState('locating');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsState(isWithinNagpur(pos.coords.latitude, pos.coords.longitude) ? 'ok' : 'outside');
        setPoint(pos.coords.latitude, pos.coords.longitude, true);
      },
      (err) => setGpsState(err.code === 1 ? 'denied' : 'unavailable'),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  };

  return (
    <fieldset aria-describedby="f-location-error" aria-invalid={error ? 'true' : 'false'}>
      <legend className="mb-1.5 text-sm font-semibold text-ink">
        {label} <span className="text-danger" aria-hidden="true">*</span>
      </legend>
      <div className={cn('overflow-hidden rounded-2xl border', error ? 'border-danger' : 'border-surface-line')}>
        <MapContainer center={hasPoint ? [Number(lat), Number(lng)] : DEFAULT_CENTER} zoom={hasPoint ? 17 : 14} minZoom={11} maxBounds={MAX_BOUNDS} className="h-64 w-full sm:h-72">
          <TileLayer url={TILE_URL} attribution={TILE_ATTRIBUTION} maxZoom={19} />
          <ClickHandler onPick={(la, ln) => setPoint(la, ln)} />
          <Recenter position={recenterTo} />
          {hasPoint ? (
            <Marker
              position={[Number(lat), Number(lng)]}
              icon={pickerIcon}
              draggable
              eventHandlers={{ dragend: (e) => setPoint(e.target.getLatLng().lat, e.target.getLatLng().lng) }}
            />
          ) : null}
        </MapContainer>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" icon={Crosshair} loading={gpsState === 'locating'} onClick={useGps} id="f-location">
          {t('map.useGps')}
        </Button>
        <p className="flex min-w-0 items-center gap-1 text-xs text-ink-muted">
          <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {hasPoint ? `${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)}` : t('map.tapToSelect')}
        </p>
      </div>
      {gpsState === 'denied' ? <p className="mt-1 text-xs text-warn">{t('map.gpsDenied')}</p> : null}
      {gpsState === 'unavailable' ? <p className="mt-1 text-xs text-warn">{t('map.gpsUnavailable')}</p> : null}
      <input type="hidden" {...form.register(latName)} />
      <input type="hidden" {...form.register(lngName)} />
      <FieldError id="f-location-error" error={error} />
    </fieldset>
  );
}
