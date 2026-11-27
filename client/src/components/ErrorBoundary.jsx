import { Component } from 'react';
import { AlertTriangle, RotateCcw, ShieldCheck } from 'lucide-react';
import { I18nContext } from '../context/I18nContext.jsx';

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static contextType = I18nContext;

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    // Keep diagnostics in the browser console; never render raw error details to users.
    // eslint-disable-next-line no-console
    console.error('Unhandled UI error', error, info);
  }

  render() {
    if (!this.state.error) return this.props.children;
    const t = this.context?.t || ((key) => key);

    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas p-4 sm:p-8">
        <div className="card w-full max-w-lg p-7 text-center shadow-cardHover sm:p-9">
          <span className="icon-tile mx-auto h-14 w-14 rounded-2xl bg-danger-50 text-danger-600">
            <AlertTriangle className="h-7 w-7" />
          </span>
          <h1 className="mt-5 text-page font-extrabold text-ink-900">{t('errorTitle')}</h1>
          <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-ink-500">
            {t('errorHint')}
          </p>
          <button
            type="button"
            className="btn-primary mt-6"
            onClick={() => window.location.reload()}
          >
            <RotateCcw className="h-4 w-4" />
            {t('reloadPage')}
          </button>
          <p className="mt-5 inline-flex items-center gap-1.5 text-xs text-ink-400">
            <ShieldCheck className="h-3.5 w-3.5" />
            {t('systemName')}
          </p>
        </div>
      </div>
    );
  }
}
