import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Bike, Car, Clock3, Flag, Heart, LogIn, MapPin, Navigation, ParkingSquare, Share2, ShieldAlert, Info } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { AvailabilityBadge, LegalBadge, PartnerBadge, TrustBreakdown, VerifiedBadge } from './Badges';
import { Explanation } from './ZoneCard';
import { Button, Card, DemoBadge, Modal } from '../common/ui';
import ParkingReportForm from '../forms/ParkingReportForm';
import ComplaintForm from '../forms/ComplaintForm';
import CheckInPanel from './CheckInPanel';
import { buildDirectionsUrl } from '../../utils/url';
import { formatDistance } from '../../utils/distance';
import { formatTime12 } from '../../utils/legal';
import { can } from '../../utils/permissions';
import { addFavourite, fetchFavourites, fetchMyRecentReports, removeFavourite } from '../../services/parkingService';
import { signedPhotoUrls } from '../../services/contributorService';
import { checkReportAllowed } from '../../utils/antiSpam';
import { errorMessageKey, logError } from '../../utils/errorHandler';
import { cn } from '../../utils/format';

function useCooldown(userId, zoneId) {
  const [cooldown, setCooldown] = useState(0);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!userId) return undefined;
    let active = true;
    fetchMyRecentReports(userId)
      .then((reports) => {
        const res = checkReportAllowed(reports, zoneId);
        if (active) setCooldown(res.ok ? 0 : res.retryAfterSec || 0);
      })
      .catch(() => active && setCooldown(0));
    return () => {
      active = false;
    };
  }, [userId, zoneId, tick]);
  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const id = setInterval(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(id);
  }, [cooldown]);
  return [cooldown, () => setTick((x) => x + 1)];
}

/**
 * Parking detail panel (bottom sheet on phones, side panel on desktop, full page on /lane/:id).
 * Legal verification and reported availability are always shown separately.
 */
export default function ZoneDetail({ item, onBack, vehicle = '2w', onChanged, standalone = false, qrToken = null }) {
  const Heading = standalone ? 'h1' : 'h2';
  const { t } = useTranslation();
  const { user, role } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const { zone } = item;
  const [modal, setModal] = useState(null);
  const [favourite, setFavourite] = useState(false);
  const [favBusy, setFavBusy] = useState(false);
  const [photo, setPhoto] = useState(null);
  const [cooldown, refreshCooldown] = useCooldown(user && role ? user.id : null, zone.id);
  const directions = buildDirectionsUrl(zone.latitude, zone.longitude, vehicle);
  const signedIn = Boolean(user && role);

  useEffect(() => {
    let active = true;
    if (zone.photo_url) signedPhotoUrls([zone.photo_url]).then((m) => active && setPhoto(m[zone.photo_url] || null)).catch(() => {});
    return () => {
      active = false;
    };
  }, [zone.photo_url]);

  useEffect(() => {
    if (!signedIn) return;
    fetchFavourites(user.id)
      .then((rows) => setFavourite((rows || []).some((r) => r.zone_id === zone.id)))
      .catch((e) => logError('favourites', e));
  }, [signedIn, user, zone.id]);

  const requireLogin = () => navigate(`/login?next=${encodeURIComponent(location.pathname + location.search)}`);

  const toggleFavourite = async () => {
    if (!signedIn) return requireLogin();
    setFavBusy(true);
    try {
      if (favourite) await removeFavourite(user.id, zone.id);
      else await addFavourite(user.id, zone.id);
      setFavourite(!favourite);
      toast.success(favourite ? 'fav.removed' : 'fav.added');
    } catch (err) {
      toast.error(errorMessageKey(err));
    } finally {
      setFavBusy(false);
    }
  };

  const share = async () => {
    const url = `${window.location.origin}/lane/${zone.id}`;
    try {
      if (navigator.share) await navigator.share({ title: zone.name, url });
      else {
        await navigator.clipboard.writeText(url);
        toast.success('zone.linkCopied');
      }
    } catch {
      /* user cancelled */
    }
  };

  return (
    <div className={cn('flex flex-col', !standalone && 'h-full')}>
      {onBack ? (
        <button type="button" onClick={onBack} className="mb-2 flex min-h-[40px] items-center gap-1 self-start rounded-lg pr-2 text-sm font-semibold text-brand hover:text-brand-deep">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {t('common.back')}
        </button>
      ) : null}

      {photo ? (
        <img src={photo} alt={t('zone.photoAlt', { name: zone.name })} className="mb-3 h-36 w-full rounded-2xl object-cover sm:h-44" loading="lazy" />
      ) : null}

      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <Heading className="break-words text-lg font-bold text-brand-deep">{zone.name}</Heading>
          <p className="mt-0.5 flex items-center gap-1 text-sm text-ink-muted">
            <MapPin className="h-4 w-4" aria-hidden="true" />
            {t(`areas.${zone.area}`)}
            {item.distanceM !== null ? ` · ${t('rec.away', { distance: formatDistance(item.distanceM) })}` : ''}
          </p>
        </div>
        <div className="flex shrink-0 gap-1">
          <button
            type="button"
            onClick={toggleFavourite}
            disabled={favBusy}
            aria-pressed={favourite}
            aria-label={favourite ? t('fav.remove') : t('fav.add')}
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-surface-line bg-white text-ink-soft hover:text-danger"
          >
            <Heart className={cn('h-5 w-5', favourite && 'fill-danger text-danger')} aria-hidden="true" />
          </button>
          <button type="button" onClick={share} aria-label={t('zone.share')} className="flex h-11 w-11 items-center justify-center rounded-xl border border-surface-line bg-white text-ink-soft hover:text-brand">
            <Share2 className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        <VerifiedBadge />
        {zone.has_partner ? <PartnerBadge /> : null}
        {zone.is_demo ? <DemoBadge /> : null}
      </div>

      {zone.is_demo ? <p className="mt-2 rounded-xl bg-[#EEF2FF] px-3 py-2 text-xs text-[#3730A3]">{t('demo.zoneNotice')}</p> : null}

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Card className="p-3.5">
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-muted">
            <Clock3 className="h-4 w-4" aria-hidden="true" />
            {t('zone.legalStatus')}
          </p>
          <div className="mt-2">
            <LegalBadge legal={item.legal} closed={item.closed} />
          </div>
          <p className="mt-2 text-sm text-ink-soft">
            {zone.allowed_from && zone.allowed_to
              ? t('zone.hours', { from: formatTime12(zone.allowed_from), to: formatTime12(zone.allowed_to) })
              : t('legal.allDay')}
          </p>
          {item.closed && zone.closure_reason ? <p className="mt-1 text-xs text-danger">{zone.closure_reason}</p> : null}
          <p className="mt-1 text-[11px] text-ink-muted">{t('zone.timezoneNote')}</p>
        </Card>
        <Card className="p-3.5">
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-muted">
            <ParkingSquare className="h-4 w-4" aria-hidden="true" />
            {t('zone.availability')}
          </p>
          <div className="mt-2">
            <AvailabilityBadge availability={item.availability} />
          </div>
          <p className="mt-2 text-sm text-ink-soft">
            {item.availability.status !== 'unknown'
              ? t('zone.reportedAgo', { count: Math.max(1, Math.round(item.availability.ageMinutes)) })
              : t('zone.availabilityNotConfirmed')}
          </p>
          <p className="mt-1 flex items-center gap-3 text-sm text-ink">
            <span className="flex items-center gap-1">
              <Bike className="h-4 w-4 text-ink-muted" aria-hidden="true" />
              {t('zone.capacity2w', { count: zone.capacity_2w })}
            </span>
            <span className="flex items-center gap-1">
              <Car className="h-4 w-4 text-ink-muted" aria-hidden="true" />
              {t('zone.capacity4w', { count: zone.capacity_4w })}
            </span>
          </p>
        </Card>
      </div>

      <div className="mt-3 flex items-start gap-1.5 rounded-xl bg-brand-mint/60 px-3 py-2">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
        <Explanation parts={item.explanation} className="text-brand-deep" />
      </div>

      {zone.restrictions ? (
        <div className="mt-3 flex gap-2 rounded-xl border border-warn/25 bg-warn-soft/60 px-3 py-2 text-sm text-ink">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-warn" aria-hidden="true" />
          <p className="break-words">{zone.restrictions}</p>
        </div>
      ) : null}
      {zone.road_notes ? <p className="mt-2 break-words text-sm text-ink-soft">{zone.road_notes}</p> : null}

      <div className="mt-4 grid grid-cols-2 gap-2">
        {directions ? (
          <a
            href={directions}
            target="_blank"
            rel="noopener noreferrer"
            className="col-span-2 inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-brand px-4 font-semibold text-white shadow-sm hover:bg-brand-deep focus-visible:ring-2 focus-visible:ring-brand-teal focus-visible:ring-offset-2"
          >
            <Navigation className="h-4 w-4" aria-hidden="true" />
            {t('zone.directions')}
          </a>
        ) : null}
        <Button variant="secondary" onClick={() => (signedIn ? setModal('report') : requireLogin())} icon={signedIn ? ParkingSquare : LogIn}>
          {t('zone.reportAvailability')}
        </Button>
        <Button variant="outline" onClick={() => (signedIn ? setModal('complaint') : requireLogin())} icon={Flag}>
          {t('zone.reportIncorrect')}
        </Button>
      </div>

      <div className="mt-4">
        <CheckInPanel zone={zone} item={item} vehicle={vehicle} qrToken={qrToken} />
      </div>

      <Card className="mt-4 p-4">
        <TrustBreakdown trust={item.trust} />
      </Card>

      {signedIn && can(role, 'partner.claim') && !zone.has_partner && role !== 'admin' ? (
        <p className="mt-4 text-center text-sm text-ink-muted">
          {t('partner.claimPrompt')}{' '}
          <Link to={`/partner/claim?zone=${zone.id}`} className="font-semibold text-brand underline-offset-2 hover:underline">
            {t('partner.claimLink')}
          </Link>
        </p>
      ) : null}

      <Modal open={modal === 'report'} onClose={() => setModal(null)} title={t('report.title')}>
        <ParkingReportForm
          zone={zone}
          cooldownSec={cooldown}
          onDone={() => {
            setModal(null);
            refreshCooldown();
            onChanged?.();
          }}
        />
      </Modal>
      <Modal open={modal === 'complaint'} onClose={() => setModal(null)} title={t('complaint.titleIncorrect')}>
        <ComplaintForm zone={zone} defaultCategory="wrong_info" onDone={() => setModal(null)} />
      </Modal>
    </div>
  );
}
