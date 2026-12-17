import { useEffect } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';

/** leaflet.heat expects a global `L`; load it lazily after exposing Leaflet. */
let heatLoader = null;
function loadHeat() {
  if (!heatLoader) {
    window.L = window.L || L;
    heatLoader = import('leaflet.heat');
  }
  return heatLoader;
}

export default function HeatmapLayer({ points }) {
  const map = useMap();
  useEffect(() => {
    let layer = null;
    let cancelled = false;
    loadHeat().then(() => {
      if (cancelled || !window.L.heatLayer) return;
      const max = Math.max(1, ...points.map((p) => p[2] || 1));
      layer = window.L.heatLayer(points, { radius: 28, blur: 22, maxZoom: 17, max, minOpacity: 0.35 }).addTo(map);
    });
    return () => {
      cancelled = true;
      if (layer) map.removeLayer(layer);
    };
  }, [map, points]);
  return null;
}
