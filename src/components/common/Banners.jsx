import { WifiOff, FlaskConical, ShieldAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { isSupabaseConfigured, privilegedKeyDetected } from '../../services/supabaseClient';

export function OfflineBanner() {
  const online = useOnlineStatus();
  const { t } = useTranslation();
  if (online) return null;
  return (
    <div role="status" className="flex items-center justify-center gap-2 bg-warn-soft px-3 py-1.5 text-center text-xs font-semibold text-warn">
      <WifiOff className="h-4 w-4" aria-hidden="true" />
      {t('errors.offlineBanner')}
    </div>
  );
}

/** Shown when the app runs without a Supabase project: read-only DEMO DATA preview. */
export function ConfigBanner() {
  const { t } = useTranslation();
  if (privilegedKeyDetected) {
    return (
      <div role="alert" className="flex items-center justify-center gap-2 bg-danger px-3 py-2 text-center text-xs font-semibold text-white">
        <ShieldAlert className="h-4 w-4" aria-hidden="true" />
        {t('demo.privilegedKey')}
      </div>
    );
  }
  if (isSupabaseConfigured) return null;
  return (
    <div role="status" className="flex items-center justify-center gap-2 bg-[#EEF2FF] px-3 py-1.5 text-center text-xs font-semibold text-[#3730A3]">
      <FlaskConical className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{t('demo.notConfigured')}</span>
    </div>
  );
}
