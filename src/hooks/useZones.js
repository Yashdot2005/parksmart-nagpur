import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchPublicZones, fetchZoneStatus, subscribeToZoneChanges } from '../services/parkingService';
import { logError } from '../utils/errorHandler';
import { useOnlineStatus } from './useOnlineStatus';

const POLL_MS = 60000;

/**
 * Approved zones + live status. Realtime when available, with a polling
 * fallback and a refresh after reconnecting (handles realtime disconnects).
 */
export function useZones() {
  const [zones, setZones] = useState([]);
  const [statusById, setStatusById] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [realtime, setRealtime] = useState('connecting');
  const online = useOnlineStatus();
  const debounce = useRef(null);

  const refreshStatus = useCallback(async () => {
    try {
      setStatusById(await fetchZoneStatus(null));
    } catch (err) {
      logError('zone status', err);
    }
  }, []);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [z, s] = await Promise.all([fetchPublicZones(), fetchZoneStatus(null)]);
      setZones(z);
      setStatusById(s);
    } catch (err) {
      logError('zones', err);
      setError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const unsubscribe = subscribeToZoneChanges(
      () => {
        clearTimeout(debounce.current);
        debounce.current = setTimeout(() => {
          fetchPublicZones().then(setZones).catch(() => {});
          refreshStatus();
        }, 800);
      },
      (s) => setRealtime(s === 'DEMO' ? 'demo' : s === 'SUBSCRIBED' ? 'live' : s === 'CHANNEL_ERROR' || s === 'TIMED_OUT' || s === 'CLOSED' ? 'offline' : 'connecting'),
    );
    const timer = setInterval(refreshStatus, POLL_MS);
    return () => {
      unsubscribe();
      clearInterval(timer);
      clearTimeout(debounce.current);
    };
  }, [refreshStatus]);

  useEffect(() => {
    if (online) refreshStatus();
  }, [online, refreshStatus]);

  return { zones, statusById, loading, error, reload: load, refreshStatus, realtime };
}
