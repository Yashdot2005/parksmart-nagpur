import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { QrCode } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { fetchZone, fetchZoneStatus, resolveQrToken } from '../../services/parkingService';
import { scoreZone } from '../../utils/recommend';
import { useNow } from '../../hooks/useAsync';
import ZoneDetail from '../../components/parking/ZoneDetail';
import { Badge, Card, ErrorState, Spinner } from '../../components/common/ui';
import { errorMessageKey } from '../../utils/errorHandler';
import { QR_TOKEN_PATTERN } from '../../utils/url';
import { useAuth } from '../../context/AuthContext';

const QR_SESSION_KEY = 'parksmart.qr';

/** QR token is kept only in this tab's memory/sessionStorage for check-in. */
function readQrForZone(zoneId) {
  try {
    const raw = JSON.parse(sessionStorage.getItem(QR_SESSION_KEY) || 'null');
    if (raw && raw.zoneId === zoneId && QR_TOKEN_PATTERN.test(raw.token) && Date.now() - raw.at < 30 * 60 * 1000) return raw.token;
  } catch {
    /* ignore */
  }
  return null;
}

/** Public lane status page (/lane/:id) - the page a lane QR code leads to. */
export function LanePage() {
  const { t } = useTranslation();
  const { id } = useParams();
  const { profile } = useAuth();
  const now = useNow(30000);
  const [zone, setZone] = useState(null);
  const [status, setStatus] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const qrToken = readQrForZone(id);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [z, s] = await Promise.all([fetchZone(id), fetchZoneStatus([id])]);
      setZone(z);
      setStatus(s[id] || null);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const vehicle = profile?.preferred_vehicle || '2w';
  const item = useMemo(() => (zone ? scoreZone(zone, { vehicle, status, now }) : null), [zone, vehicle, status, now]);

  return (
    <div className="mx-auto max-w-2xl px-4 py-5">
      {qrToken ? (
        <Badge tone="brand" icon={QrCode} className="mb-3">
          {t('qr.scannedBadge')}
        </Badge>
      ) : null}
      {loading ? <Spinner /> : null}
      {error ? (
        <Card className="p-5">
          <p className="font-semibold text-ink">{t(errorMessageKey(error))}</p>
          <p className="mt-1 text-sm text-ink-muted">{t('zone.notPublic')}</p>
        </Card>
      ) : null}
      {item ? (
        <Card className="p-4 sm:p-6">
          <ZoneDetail item={item} vehicle={vehicle} standalone qrToken={qrToken} onChanged={load} />
        </Card>
      ) : null}
    </div>
  );
}

/** /q/:token - resolves a scanned QR code, then forwards to the lane page. */
export function QrResolvePage() {
  const { t } = useTranslation();
  const { token } = useParams();
  const navigate = useNavigate();
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;
    resolveQrToken(token)
      .then((zoneId) => {
        if (!active) return;
        try {
          sessionStorage.setItem(QR_SESSION_KEY, JSON.stringify({ zoneId, token, at: Date.now() }));
        } catch {
          /* ignore */
        }
        // replace: the token does not stay in browser history
        navigate(`/lane/${zoneId}`, { replace: true });
      })
      .catch((err) => active && setError(err));
    return () => {
      active = false;
    };
  }, [token, navigate]);

  if (error) {
    return (
      <div className="mx-auto max-w-md px-4 py-10">
        <ErrorState error={error} />
        <p className="mt-3 text-sm text-ink-soft">{t(errorMessageKey(error))}</p>
        <p className="mt-1 text-xs text-ink-muted">{t('qr.expiredHelp')}</p>
      </div>
    );
  }
  return <Spinner className="min-h-[50vh]" label={t('qr.resolving')} />;
}
