import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Download, Printer, QrCode, ShieldOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAsync } from '../../hooks/useAsync';
import { useToast } from '../../context/ToastContext';
import { fetchQrOverview, generateQrCodes, revokeQr } from '../../services/adminService';
import { Badge, Button, Card, EmptyState, ErrorState, Modal, PageHeader, ResponsiveTable, SkeletonList } from '../../components/common/ui';
import { QrSettingsForm, RevokeReasonForm } from '../../components/verification/AdminForms';
import { qrUrlForToken } from '../../utils/url';
import { formatDateTime, cn } from '../../utils/format';

const SIZE_PX = { small: 160, medium: 220, large: 300 };

/**
 * Printable lane sticker. The token exists only in memory for this page view;
 * it is never written to storage, logs or the URL.
 */
export function QrSticker({ token, name, area, size = 'medium', errorCorrection = 'M', includeArea = true, download = false }) {
  const { t } = useTranslation();
  const [src, setSrc] = useState(null);
  useEffect(() => {
    let active = true;
    QRCode.toDataURL(qrUrlForToken(token), { errorCorrectionLevel: errorCorrection, width: SIZE_PX[size] * 2, margin: 1, color: { dark: '#123C35', light: '#FFFFFF' } })
      .then((url) => active && setSrc(url))
      .catch(() => active && setSrc(null));
    return () => {
      active = false;
    };
  }, [token, size, errorCorrection]);

  const fileName = `parksmart-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}.png`;
  return (
    <div className="qr-sticker flex flex-col items-center rounded-2xl border-2 border-brand-deep bg-white p-3 text-center" style={{ width: SIZE_PX[size] + 32 }}>
      <p className="text-[11px] font-extrabold uppercase tracking-widest text-brand">ParkSmart Nagpur</p>
      {src ? <img src={src} alt={t('qr.alt', { name })} width={SIZE_PX[size]} height={SIZE_PX[size]} /> : <div style={{ width: SIZE_PX[size], height: SIZE_PX[size] }} />}
      <p className="mt-1 line-clamp-2 text-sm font-bold text-brand-deep">{name}</p>
      {includeArea ? <p className="text-xs text-ink-muted">{t(`areas.${area}`)}</p> : null}
      <p className="mt-1 text-[10px] text-ink-muted">{t('qr.stickerFooter')}</p>
      {download && src ? (
        <a href={src} download={fileName} className="no-print mt-2 inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-brand-mint px-3 text-xs font-semibold text-brand-deep">
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          {t('qr.downloadPng')}
        </a>
      ) : null}
    </div>
  );
}

export default function QrPage() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const { data, loading, error, reload } = useAsync(() => fetchQrOverview(), []);
  const [batch, setBatch] = useState(null); // { codes, settings }
  const [revoking, setRevoking] = useState(null);
  const zones = data || [];
  const byId = Object.fromEntries(zones.map((z) => [z.zone_id, z]));

  return (
    <div>
      <div className="no-print">
        <PageHeader icon={QrCode} title={t('qr.title')} subtitle={t('qr.subtitle')} />
        {loading ? <SkeletonList rows={2} /> : null}
        {error ? <ErrorState error={error} onRetry={reload} /> : null}
        {data && zones.length === 0 ? <EmptyState icon={QrCode} title={t('qr.noLanes')} /> : null}
        {zones.length ? (
          <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <Card className="p-4 sm:p-5">
              <h2 className="mb-3 font-bold text-brand-deep">{t('qr.settingsTitle')}</h2>
              <QrSettingsForm
                zones={zones}
                onGenerate={async (settings) => {
                  const codes = await generateQrCodes(settings.zoneIds);
                  setBatch({ codes, settings });
                  toast.success('qr.generated');
                  reload();
                }}
              />
            </Card>
            <div>
              <h2 className="mb-2 font-bold text-brand-deep">{t('qr.statusTitle')}</h2>
              <ResponsiveTable
                caption={t('qr.statusTitle')}
                rows={zones}
                rowKey="zone_id"
                mobileTitle={(z) => z.name}
                columns={[
                  { key: 'name', header: t('admin.zone.name'), hideOnMobile: true, render: (z) => z.name },
                  { key: 'status', header: t('qr.status'), render: (z) => <Badge tone={z.qr_active ? 'ok' : 'neutral'}>{z.qr_active ? t('qr.active') : t('qr.none')}</Badge> },
                  { key: 'created', header: t('qr.created'), render: (z) => (z.qr_created_at ? formatDateTime(z.qr_created_at, i18n.language) : '—') },
                ]}
                actions={(z) =>
                  z.qr_active ? (
                    <Button variant="dangerOutline" size="sm" icon={ShieldOff} onClick={() => setRevoking(z)}>
                      {t('qr.revoke')}
                    </Button>
                  ) : null
                }
              />
            </div>
          </div>
        ) : null}
      </div>

      {batch ? (
        <section className="mt-6">
          <div className="no-print mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-bold text-brand-deep">{t('qr.sheetTitle', { count: batch.codes.length })}</h2>
              <p className="text-xs text-warn">{t('qr.onceWarning')}</p>
            </div>
            <Button icon={Printer} onClick={() => window.print()}>
              {t('qr.printSheet')}
            </Button>
          </div>
          <div className={cn('print-area flex flex-wrap justify-center gap-4 sm:justify-start')}>
            {batch.codes.flatMap((c) =>
              Array.from({ length: Number(batch.settings.copies) || 1 }).map((_, i) => (
                <QrSticker
                  key={`${c.zone_id}-${i}`}
                  token={c.token}
                  name={byId[c.zone_id]?.name || ''}
                  area={byId[c.zone_id]?.area || 'Sadar'}
                  size={batch.settings.size}
                  errorCorrection={batch.settings.errorCorrection}
                  includeArea={batch.settings.includeArea}
                  download={i === 0}
                />
              )),
            )}
          </div>
        </section>
      ) : null}

      <Modal open={Boolean(revoking)} onClose={() => setRevoking(null)} title={t('qr.revokeTitle', { name: revoking?.name || '' })} size="sm">
        <p className="mb-3 text-sm text-ink-soft">{t('qr.revokeExplain')}</p>
        <RevokeReasonForm
          submitLabel={t('qr.revoke')}
          onSave={async (reason) => {
            await revokeQr(revoking.zone_id, reason);
            toast.success('qr.revoked');
            setRevoking(null);
            reload();
          }}
        />
      </Modal>
    </div>
  );
}
