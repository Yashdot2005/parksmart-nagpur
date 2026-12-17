import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { LogIn, LogOut, ParkingCircle, TimerReset } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Button, Card, Segmented } from '../common/ui';
import { checkIn, checkOut, fetchOpenSession } from '../../services/parkingService';
import { errorMessageKey, logError } from '../../utils/errorHandler';
import { durationMinutes, formatDuration } from '../../utils/format';
import { useNow } from '../../hooks/useAsync';
import { Bike, Car } from 'lucide-react';

/**
 * Check-in / check-out for one lane. The database guarantees one open session
 * per driver (unique index) and re-checks legality, capacity and QR validity.
 * A QR scan does NOT prove physical occupancy.
 */
export default function CheckInPanel({ zone, item, vehicle: initialVehicle = '2w', qrToken = null }) {
  const { t } = useTranslation();
  const { user, role, profile } = useAuth();
  const toast = useToast();
  const location = useLocation();
  const now = useNow(30000);
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [vehicle, setVehicle] = useState(profile?.preferred_vehicle || initialVehicle);
  const signedIn = Boolean(user && role);

  const load = useCallback(async () => {
    if (!signedIn) return;
    try {
      setOpen(await fetchOpenSession(user.id));
    } catch (err) {
      logError('open session', err);
    }
  }, [signedIn, user]);

  useEffect(() => {
    load();
  }, [load]);

  if (!signedIn) {
    return (
      <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-ink-soft">{t('session.loginToCheckIn')}</p>
        <Link
          to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-surface-line bg-white px-4 text-sm font-semibold text-ink hover:border-brand-teal"
        >
          <LogIn className="h-4 w-4" aria-hidden="true" />
          {t('nav.signIn')}
        </Link>
      </Card>
    );
  }

  const run = async (fn, successKey) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await fn();
      toast.success(successKey);
      await load();
    } catch (err) {
      setError(errorMessageKey(err));
      await load();
    } finally {
      setBusy(false);
    }
  };

  const openHere = open && open.zone_id === zone.id;
  const openElsewhere = open && open.zone_id !== zone.id;
  const canCheckIn = item.usable && (vehicle === '2w' ? zone.capacity_2w > 0 : zone.capacity_4w > 0);

  return (
    <Card className="p-4">
      <p className="flex items-center gap-2 text-sm font-semibold text-ink">
        <ParkingCircle className="h-5 w-5 text-brand-teal" aria-hidden="true" />
        {t('session.title')}
      </p>
      {openHere ? (
        <div className="mt-3 space-y-3">
          <p className="flex items-center gap-1.5 text-sm text-ink-soft">
            <TimerReset className="h-4 w-4" aria-hidden="true" />
            {t('session.parkedFor', { duration: formatDuration(durationMinutes(open.checked_in_at, now)) })}
          </p>
          <Button variant="danger" className="w-full" icon={LogOut} loading={busy} onClick={() => run(() => checkOut(), 'session.checkedOut')}>
            {t('session.checkOut')}
          </Button>
        </div>
      ) : openElsewhere ? (
        <p className="mt-2 text-sm text-warn">{t('session.openElsewhere', { name: open.parking_zones?.name || '' })}</p>
      ) : (
        <div className="mt-3 space-y-3">
          <Segmented
            label={t('vehicle.label')}
            value={vehicle}
            onChange={setVehicle}
            className="w-full"
            options={[
              { value: '2w', label: t('vehicle.2wShort'), icon: Bike },
              { value: '4w', label: t('vehicle.4wShort'), icon: Car },
            ]}
          />
          <Button
            className="w-full"
            variant="teal"
            loading={busy}
            disabled={!canCheckIn}
            onClick={() => run(() => checkIn({ zoneId: zone.id, vehicle, qrToken }), 'session.checkedIn')}
          >
            {qrToken ? t('session.checkInQr') : t('session.checkIn')}
          </Button>
          {!item.usable ? <p className="text-xs text-danger">{t('session.notLegalNow')}</p> : null}
          {item.usable && !canCheckIn ? <p className="text-xs text-danger">{t('errors.vehicleNotAllowed')}</p> : null}
        </div>
      )}
      {error ? (
        <p role="alert" className="mt-2 text-sm font-medium text-danger">
          {t(error)}
        </p>
      ) : null}
      <p className="mt-3 text-[11px] text-ink-muted">{t('session.qrDisclaimer')}</p>
    </Card>
  );
}
