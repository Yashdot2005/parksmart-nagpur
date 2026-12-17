import { MapContainer, TileLayer } from 'react-leaflet';
import { DEFAULT_CENTER, MAX_BOUNDS, TILE_ATTRIBUTION, TILE_URL } from '../../components/map/mapConfig';
import HeatmapLayer from '../../components/map/HeatmapLayer';

export default function HeatmapMap({ points }) {
  return (
    <MapContainer center={DEFAULT_CENTER} zoom={13} minZoom={11} maxBounds={MAX_BOUNDS} className="h-[60vh] w-full">
      <TileLayer url={TILE_URL} attribution={TILE_ATTRIBUTION} maxZoom={19} />
      <HeatmapLayer points={points} />
    </MapContainer>
  );
}
