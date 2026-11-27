import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { tr } from '../utils/feedback.js';

const variants = {
  success: {
    icon: CheckCircle2,
    shell: 'border-success-100 bg-white',
    tile: 'bg-success-50 text-success-600',
    accent: 'bg-success-500',
  },
  error: {
    icon: AlertCircle,
    shell: 'border-danger-100 bg-white',
    tile: 'bg-danger-50 text-danger-600',
    accent: 'bg-danger-500',
  },
  warning: {
    icon: AlertTriangle,
    shell: 'border-warning-100 bg-white',
    tile: 'bg-warning-50 text-warning-600',
    accent: 'bg-warning-500',
  },
  info: {
    icon: Info,
    shell: 'border-info-100 bg-white',
    tile: 'bg-info-50 text-info-600',
    accent: 'bg-info-500',
  },
};

export default function Toast({ variant = 'success', title, description, visible, id, onDismiss }) {
  const style = variants[variant] || variants.info;
  const Icon = style.icon;
  return (
    <div
      role="status"
      aria-live="polite"
      className={`pointer-events-auto relative flex w-[min(24rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border shadow-dialog transition duration-200 ${style.shell} ${
        visible ? 'animate-slide-up opacity-100' : 'translate-y-2 opacity-0'
      }`}
    >
      <span className={`absolute inset-y-0 start-0 w-1 ${style.accent}`} aria-hidden="true" />
      <div className="flex w-full items-start gap-3 ps-5 pe-3 py-3.5">
        <span className={`icon-tile h-9 w-9 ${style.tile}`}>
          <Icon className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-ink-900">{title}</p>
          {description && <p className="mt-0.5 break-words text-xs leading-relaxed text-ink-500">{description}</p>}
        </div>
        <button
          type="button"
          className="btn-icon -me-1 -mt-1 h-7 w-7"
          aria-label={tr('dismissNotification')}
          onClick={() => onDismiss ? onDismiss() : toast.dismiss(id)}
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
