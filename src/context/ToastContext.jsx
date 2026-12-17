import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { CheckCircle2, AlertTriangle, Info, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '../utils/format';

const ToastContext = createContext(null);

/**
 * Lightweight toasts for success / general feedback. Field validation errors
 * are NEVER shown only as toasts - they appear inline under each field.
 */
export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const idRef = useRef(0);
  const { t } = useTranslation();

  const dismiss = useCallback((id) => setToasts((list) => list.filter((x) => x.id !== id)), []);

  const show = useCallback(
    (tone, messageKey, params) => {
      idRef.current += 1;
      const id = idRef.current;
      setToasts((list) => [...list.slice(-2), { id, tone, messageKey, params }]);
      setTimeout(() => dismiss(id), tone === 'error' ? 7000 : 4500);
    },
    [dismiss],
  );

  const api = useMemo(
    () => ({
      success: (key, params) => show('success', key, params),
      error: (key, params) => show('error', key, params),
      info: (key, params) => show('info', key, params),
    }),
    [show],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        className="pointer-events-none fixed inset-x-0 bottom-20 z-[1200] flex flex-col items-center gap-2 px-3 md:bottom-6 md:items-end md:pr-6"
        aria-live="polite"
        role="status"
      >
        {toasts.map((toast) => {
          const Icon = toast.tone === 'success' ? CheckCircle2 : toast.tone === 'error' ? AlertTriangle : Info;
          return (
            <div
              key={toast.id}
              className={cn(
                'pointer-events-auto flex w-full max-w-sm items-start gap-2 rounded-xl border bg-white px-3 py-2.5 text-sm shadow-lift',
                toast.tone === 'success' && 'border-ok/30',
                toast.tone === 'error' && 'border-danger/30',
                toast.tone === 'info' && 'border-brand-teal/30',
              )}
            >
              <Icon
                className={cn(
                  'mt-0.5 h-4 w-4 shrink-0',
                  toast.tone === 'success' && 'text-ok',
                  toast.tone === 'error' && 'text-danger',
                  toast.tone === 'info' && 'text-brand-teal',
                )}
                aria-hidden="true"
              />
              <p className="flex-1 text-ink">{t(toast.messageKey, toast.params)}</p>
              <button
                type="button"
                onClick={() => dismiss(toast.id)}
                className="-m-1 rounded p-1 text-ink-muted hover:text-ink"
                aria-label={t('common.dismiss')}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) return { success: () => {}, error: () => {}, info: () => {} };
  return ctx;
}
