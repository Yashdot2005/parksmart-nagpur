import { Component } from 'react';
import i18n from '../../i18n';
import { logError } from '../../utils/errorHandler';

/**
 * Global error boundary: shows a short, friendly message and never a stack
 * trace or internal details (A10).
 */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    logError('render', { error, info });
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    const t = i18n.t.bind(i18n);
    return (
      <div role="alert" className="flex min-h-[60vh] items-center justify-center p-6">
        <div className="max-w-md rounded-2xl border border-surface-line bg-white p-6 text-center shadow-card">
          <h1 className="text-lg font-bold text-brand-deep">{t('errors.boundaryTitle')}</h1>
          <p className="mt-2 text-sm text-ink-muted">{t('errors.boundaryBody')}</p>
          <div className="mt-5 flex justify-center gap-2">
            <button
              type="button"
              className="min-h-[44px] rounded-xl bg-brand px-4 font-semibold text-white"
              onClick={() => {
                this.setState({ hasError: false });
                window.location.assign('/');
              }}
            >
              {t('errors.goHome')}
            </button>
            <button type="button" className="min-h-[44px] rounded-xl border border-surface-line px-4 font-semibold" onClick={() => window.location.reload()}>
              {t('common.retry')}
            </button>
          </div>
        </div>
      </div>
    );
  }
}
