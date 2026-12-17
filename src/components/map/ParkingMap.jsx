import { useEffect } from 'react';
import { MapContainer, TileLayer, Marker, Tooltip, useMap, ZoomControl } from 'react-leaflet';
import { useTranslation } from 'react-i18next';
import { DEFAULT_CENTER, DEFAULT_ZOOM, MAX_BOUNDS, TILE_ATTRIBUTION, TILE_URL, markerIcon, userLocationIcon } from './mapConfig';

function FlyTo({ target }) {
  const map = useMap();
  useEffect(() => {
    if (target) map.flyTo([target.lat, target.lng], Math.max(map.getZoom(), 16), { duration: 0.6 });
  }, [map, target]);
  return null;
}

function InvalidateOnResize() {
  const map = useMap();
  useEffect(() => {
    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(map.getContainer());
    return () => ro.disconnect();
  }, [map]);
  return null;
}

/**
 * items: ranked results from rankZones() (zone, availability, usable...)
 */
export default function ParkingMap({ items, selectedId, onSelect, userLocation, flyTarget, className }) {
  const { t } = useTranslation();
  return (
    <MapContainer
      center={DEFAULT_CENTER}
      zoom={DEFAULT_ZOOM}
      minZoom={11}
      maxBounds={MAX_BOUNDS}
      maxBoundsViscosity={0.8}
      zoomControl={false}
      className={className}
      aria-label={t('map.ariaLabel')}
    >
      <TileLayer url={TILE_URL} attribution={TILE_ATTRIBUTION} maxZoom={19} />
      <ZoomControl position="bottomright" />
      <InvalidateOnResize />
      <FlyTo target={flyTarget} />
      {items.map((item) => (
        <Marker
          key={item.zone.id}
          position={[item.zone.latitude, item.zone.longitude]}
          icon={markerIcon(item.availability.status, { selected: item.zone.id === selectedId, notLegal: !item.usable })}
          title={item.zone.name}
          keyboard
          eventHandlers={{ click: () => onSelect(item.zone.id) }}
        >
          <Tooltip direction="top" offset={[0, -30]}>
            {item.zone.name}
          </Tooltip>
        </Marker>
      ))}
      {userLocation ? <Marker position={[userLocation.lat, userLocation.lng]} icon={userLocationIcon} title={t('map.yourLocation')} interactive={false} /> : null}
    </MapContainer>
  );
}
