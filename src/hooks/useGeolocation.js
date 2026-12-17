import { useCallback, useState } from 'react';

/**
 * One-shot, user-initiated location. No watchPosition / background tracking.
 * The position stays in memory on this device only.
 */
export function useGeolocation() {
  const [position, setPosition] = useState(null);
  const [status, setStatus] = useState('idle'); // idle | locating | ready | denied | unavailable | error
  const [accuracy, setAccuracy] = useState(null);

  const request = useCallback(() => {
    return new Promise((resolve) => {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        setStatus('unavailable');
        resolve(null);
        return;
      }
      setStatus('locating');
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const p = { lat: pos.coords.latitude, lng: pos.coords.longitude };
          setPosition(p);
          setAccuracy(pos.coords.accuracy);
          setStatus('ready');
          resolve(p);
        },
        (err) => {
          setStatus(err.code === 1 ? 'denied' : err.code === 2 ? 'unavailable' : 'error');
          resolve(null);
        },
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 },
      );
    });
  }, []);

  const clear = useCallback(() => {
    setPosition(null);
    setStatus('idle');
  }, []);

  return { position, status, accuracy, request, clear };
}
