import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Camera, CameraOff, ScanLine } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button, Card, PageHeader } from '../../components/common/ui';
import { parseScannedQr } from '../../utils/url';
import { logError } from '../../utils/errorHandler';

/**
 * Camera QR scanner. The camera starts only after the user taps "Start" and
 * stops when leaving the page. Scanned text is accepted only if it is one of
 * our own lane codes - arbitrary URLs are never opened.
 */
export default function ScanPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const scannerRef = useRef(null);
  const [state, setState] = useState('idle'); // idle | starting | scanning | denied | error
  const [invalid, setInvalid] = useState(false);

  const stop = async () => {
    const s = scannerRef.current;
    scannerRef.current = null;
    if (s) {
      try {
        if (s.isScanning) await s.stop();
        s.clear();
      } catch (e) {
        logError('scanner stop', e);
      }
    }
  };

  useEffect(() => () => void stop(), []);

  const start = async () => {
    setInvalid(false);
    setState('starting');
    try {
      const { Html5Qrcode } = await import('html5-qrcode');
      const scanner = new Html5Qrcode('qr-reader', { verbose: false });
      scannerRef.current = scanner;
      await scanner.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: (w, h) => ({ width: Math.min(260, w * 0.8), height: Math.min(260, h * 0.8) }) },
        async (text) => {
          const token = parseScannedQr(text);
          if (!token) {
            setInvalid(true);
            return;
          }
          await stop();
          navigate(`/q/${token}`);
        },
        () => {},
      );
      setState('scanning');
    } catch (err) {
      logError('scanner start', err);
      await stop();
      setState(/permission|notallowed/i.test(String(err?.name || err)) ? 'denied' : 'error');
    }
  };

  return (
    <div className="mx-auto max-w-lg px-4 py-5">
      <PageHeader icon={ScanLine} title={t('scan.title')} subtitle={t('scan.subtitle')} />
      <Card className="overflow-hidden p-3">
        <div id="qr-reader" className="aspect-square w-full overflow-hidden rounded-xl bg-brand-deep/90" aria-label={t('scan.viewfinder')} />
        <div className="mt-3 flex gap-2">
          {state === 'scanning' ? (
            <Button variant="outline" className="w-full" icon={CameraOff} onClick={() => stop().then(() => setState('idle'))}>
              {t('scan.stop')}
            </Button>
          ) : (
            <Button className="w-full" icon={Camera} loading={state === 'starting'} onClick={start}>
              {t('scan.start')}
            </Button>
          )}
        </div>
        {invalid ? (
          <p role="alert" className="mt-2 text-sm font-medium text-danger">
            {t('scan.notOurCode')}
          </p>
        ) : null}
        {state === 'denied' ? (
          <p role="alert" className="mt-2 text-sm font-medium text-danger">
            {t('scan.denied')}
          </p>
        ) : null}
        {state === 'error' ? (
          <p role="alert" className="mt-2 text-sm font-medium text-danger">
            {t('scan.error')}
          </p>
        ) : null}
      </Card>
      <p className="mt-3 text-xs text-ink-muted">{t('scan.privacy')}</p>
      <p className="mt-1 text-xs text-ink-muted">{t('session.qrDisclaimer')}</p>
    </div>
  );
}
