import {
  cloneElement,
  isValidElement,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Inbox,
  Info,
  Loader2,
  MoreVertical,
  X,
} from 'lucide-react';
import { createPortal } from 'react-dom';
import { useI18n } from '../context/I18nContext.jsx';

export function Card({ children, className = '', ...props }) {
  return <section className={`card ${className}`} {...props}>{children}</section>;
}

export function SectionHeader({ title, subtitle, actions, icon: Icon }) {
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
      <div className="flex min-w-0 items-start gap-3">
        {Icon && <span className="icon-tile h-10 w-10 bg-brand-50 text-brand-700"><Icon className="h-5 w-5" /></span>}
        <div className="min-w-0">
          <h2 className="text-section font-bold text-ink-900">{title}</h2>
          {subtitle && <p className="mt-1 text-sm leading-relaxed text-ink-500">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

const statusStyles = {
  present: 'bg-success-50 text-success-700',
  active: 'bg-success-50 text-success-700',
  approved: 'bg-success-50 text-success-700',
  passed: 'bg-success-50 text-success-700',
  pass: 'bg-success-50 text-success-700',
  completed: 'bg-success-50 text-success-700',
  submitted: 'bg-info-50 text-info-700',
  reviewed: 'bg-brand-50 text-brand-700',
  scheduled: 'bg-warning-50 text-warning-700',
  pending: 'bg-warning-50 text-warning-700',
  pending_exam: 'bg-warning-50 text-warning-700',
  late: 'bg-warning-50 text-warning-700',
  half_day: 'bg-warning-50 text-warning-700',
  correction_requested: 'bg-warning-50 text-warning-700',
  absent: 'bg-danger-50 text-danger-700',
  rejected: 'bg-danger-50 text-danger-700',
  fail: 'bg-danger-50 text-danger-700',
  failed: 'bg-danger-50 text-danger-700',
  leave: 'bg-info-50 text-info-700',
  left: 'bg-info-50 text-info-700',
  leaveclass: 'bg-info-50 text-info-700',
  joined: 'bg-success-50 text-success-700',
  online: 'bg-success-50 text-success-700',
  live: 'bg-info-50 text-info-700',
  verified: 'bg-success-50 text-success-700',
  succeeded: 'bg-success-50 text-success-700',
  cancelled: 'bg-surface-sunken text-ink-600',
  cancel: 'bg-surface-sunken text-ink-600',
  unconfigured: 'bg-surface-sunken text-ink-600',
  needsfollowup: 'bg-warning-50 text-warning-700',
  needs_followup: 'bg-warning-50 text-warning-700',
  inactive: 'bg-surface-sunken text-ink-600',
  draft: 'bg-surface-sunken text-ink-600',
};

const badgeLabels = {
  cancel: 'cancelled',
  cancelled: 'cancelled',
  live: 'live',
  left: 'leaveClass',
  leaveclass: 'leaveClass',
  joined: 'present',
  needsfollowup: 'needsFollowUp',
  needs_followup: 'needsFollowUp',
  succeeded: 'completed',
  unconfigured: 'unconfigured',
};

export function Badge({ value, label }) {
  const { t } = useI18n();
  const normalized = String(value ?? '').trim().toLowerCase().replaceAll(' ', '_');
  const key = badgeLabels[normalized] || normalized;
  const translated = t(key);
  const text = label || (translated === key ? String(value ?? '—').replaceAll('_', ' ') : translated);
  return <span className={`badge ${statusStyles[normalized] || 'bg-surface-sunken text-ink-600'}`}>{text}</span>;
}

export function Spinner({ label, fullPage = false }) {
  const { t } = useI18n();
  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex flex-col items-center justify-center gap-3 text-ink-500 ${fullPage ? 'min-h-screen' : 'min-h-[220px]'}`}
    >
      <span className="icon-tile h-12 w-12 bg-brand-50 text-brand-600">
        <Loader2 className="h-6 w-6 animate-spin" />
      </span>
      <span className="text-sm font-medium">{label || t('loading')}</span>
    </div>
  );
}

export function SkeletonRows({ count = 4, columns = 4 }) {
  return (
    <div className="divide-y divide-line" aria-hidden="true">
      {Array.from({ length: count }).map((_, row) => (
        <div key={row} className="flex items-center gap-4 px-4 py-4">
          {Array.from({ length: columns }).map((__, column) => (
            <span key={column} className="skeleton h-3 flex-1" style={{ maxWidth: column === 0 ? '30%' : undefined }} />
          ))}
        </div>
      ))}
    </div>
  );
}

export function EmptyState({ title, hint, icon: Icon = Inbox, action }) {
  const { t } = useI18n();
  return (
    <div className="flex min-h-[240px] flex-col items-center justify-center gap-2 px-6 py-8 text-center">
      <span className="icon-tile h-14 w-14 bg-surface-sunken text-ink-400">
        <Icon className="h-7 w-7" />
      </span>
      <p className="mt-2 font-semibold text-ink-800">{title || t('noData')}</p>
      <p className="max-w-sm text-sm leading-relaxed text-ink-500">{hint || t('noDataHint')}</p>
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }) {
  const { t } = useI18n();
  return (
    <div className="flex min-h-[240px] flex-col items-center justify-center gap-3 px-6 py-8 text-center">
      <span className="icon-tile h-14 w-14 bg-danger-50 text-danger-600">
        <AlertTriangle className="h-7 w-7" />
      </span>
      <p className="font-semibold text-ink-800">{t('errorTitle')}</p>
      <p className="max-w-md text-sm leading-relaxed text-ink-500">{message || t('errorHint')}</p>
      {onRetry && <button type="button" className="btn-secondary mt-1" onClick={onRetry}>{t('retry')}</button>}
    </div>
  );
}

const alertVariants = {
  success: { icon: CheckCircle2, className: 'alert-success' },
  error: { icon: AlertCircle, className: 'alert-error' },
  warning: { icon: AlertTriangle, className: 'alert-warning' },
  info: { icon: Info, className: 'alert-info' },
};

export function Alert({ variant = 'info', title, children }) {
  const style = alertVariants[variant] || alertVariants.info;
  const Icon = style.icon;
  return (
    <div className={style.className} role={variant === 'error' ? 'alert' : 'status'}>
      <Icon className="mt-0.5 h-5 w-5 shrink-0" />
      <div className="min-w-0">
        {title && <p className="font-bold">{title}</p>}
        {children && <div className="text-sm leading-relaxed opacity-90">{children}</div>}
      </div>
    </div>
  );
}

export function ModalFooter({ children, className = '' }) {
  return <div className={`mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-line pt-4 ${className}`}>{children}</div>;
}

export function Modal({ open, onClose, title, description, children, wide = false }) {
  const { t } = useI18n();
  const dialogRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const titleId = useId();
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return undefined;
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusables = () => Array.from(
      dialogRef.current?.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])') || [],
    );
    const frame = requestAnimationFrame(() => {
      const first = focusables()[0];
      (first || dialogRef.current)?.focus?.();
    });

    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onCloseRef.current?.();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = focusables();
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus?.();
    };
  }, [open]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink-950/55 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onMouseDown={(event) => event.target === event.currentTarget && onClose?.()}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-3xl bg-surface shadow-dialog outline-none animate-dialog-in sm:rounded-3xl ${wide ? 'sm:max-w-3xl' : 'sm:max-w-lg'}`}
      >
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-line bg-surface px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <h3 id={titleId} className="text-section font-bold text-ink-900">{title}</h3>
            {description && <p className="mt-1 text-sm leading-relaxed text-ink-500">{description}</p>}
          </div>
          <button type="button" className="btn-icon" onClick={onClose} aria-label={t('close')}>
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">{children}</div>
      </div>
    </div>
  );
}

export function Field({ label, error, hint, children, className = '', required = false }) {
  const generatedId = useId();
  const childId = isValidElement(children) ? (children.props.id || generatedId) : generatedId;
  const errorId = `${generatedId}-error`;
  const hintId = `${generatedId}-hint`;
  const child = isValidElement(children)
    ? cloneElement(children, {
      id: childId,
      'aria-invalid': Boolean(error),
      'aria-describedby': error ? errorId : hint ? hintId : children.props['aria-describedby'],
    })
    : children;
  return (
    <div className={`block min-w-0 ${className}`}>
      {label && (
        <label className="label" htmlFor={childId}>
          {label}
          {required && <span className="text-danger-600" aria-hidden="true"> *</span>}
        </label>
      )}
      {child}
      {hint && !error && <span id={hintId} className="mt-1.5 block text-xs leading-relaxed text-ink-500">{hint}</span>}
      {error && <span id={errorId} role="alert" className="mt-1.5 block text-xs font-semibold text-danger-600">{error}</span>}
    </div>
  );
}

export function DataTable({ columns, rows = [], empty, loading, rowKey = (row) => row._id }) {
  const { t } = useI18n();
  if (loading) {
    return (
      <div className="overflow-hidden" aria-busy="true">
        <div
          className="grid gap-4 border-b border-line bg-surface-muted px-4 py-3"
          style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))` }}
        >
          {columns.map((column) => <span key={column.key} className="skeleton h-3" />)}
        </div>
        <SkeletonRows count={5} columns={columns.length} />
      </div>
    );
  }
  if (!rows.length) return <EmptyState {...empty} />;
  return (
    <div className="-mx-4 overflow-x-auto sm:-mx-5">
      <table className="w-full min-w-[720px] border-collapse">
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.key} className="table-head">{column.header}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)} className="table-row">
              {columns.map((column) => (
                <td key={column.key} className="table-cell break-words">
                  {column.render ? column.render(row) : row[column.key] ?? '—'}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Pagination({ meta, onChange }) {
  const { t } = useI18n();
  if (!meta || meta.pages <= 1) return null;
  return (
    <nav aria-label={t('pagination')} className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 text-sm text-ink-500 sm:px-5">
      <span>{t('pageOf').replace('{page}', meta.page).replace('{pages}', meta.pages).replace('{total}', meta.total ?? 0)}</span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          className="btn-secondary btn-sm"
          disabled={!meta.hasPrev}
          aria-label={t('previous')}
          onClick={() => onChange(meta.page - 1)}
        >
          <ChevronLeft className="h-4 w-4 flip-x" />
          <span className="hidden sm:inline">{t('previous')}</span>
        </button>
        <span className="rounded-lg bg-surface-muted px-2.5 py-1 text-xs font-bold text-ink-700">{meta.page} / {meta.pages}</span>
        <button
          type="button"
          className="btn-secondary btn-sm"
          disabled={!meta.hasNext}
          aria-label={t('next')}
          onClick={() => onChange(meta.page + 1)}
        >
          <span className="hidden sm:inline">{t('next')}</span>
          <ChevronRight className="h-4 w-4 flip-x" />
        </button>
      </div>
    </nav>
  );
}

const statTones = {
  brand: 'bg-brand-50 text-brand-700',
  success: 'bg-success-50 text-success-700',
  warning: 'bg-warning-50 text-warning-700',
  danger: 'bg-danger-50 text-danger-700',
  info: 'bg-info-50 text-info-700',
  sky: 'bg-info-50 text-info-700',
  amber: 'bg-warning-50 text-warning-700',
  rose: 'bg-danger-50 text-danger-700',
  violet: 'bg-brand-50 text-brand-700',
};

export function StatCard({ icon: Icon, label, value, hint, tone = 'brand', loading = false }) {
  return (
    <Card className="card-interactive flex min-w-0 items-center gap-3 p-4 sm:gap-4 sm:p-5" aria-busy={loading}>
      <span className={`icon-tile h-11 w-11 shrink-0 sm:h-12 sm:w-12 ${statTones[tone] || statTones.brand}`}>
        <Icon className="h-5 w-5 sm:h-6 sm:w-6" />
      </span>
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase leading-tight tracking-wide text-ink-500">{label}</p>
        {loading ? <span className="mt-2 block h-7 w-16 skeleton" aria-label="…" /> : (
          <p className="mt-1 break-words text-xl font-extrabold tracking-tight text-ink-900 sm:text-2xl">{value ?? '—'}</p>
        )}
        {hint && <p className="mt-0.5 text-xs leading-snug text-ink-400">{hint}</p>}
      </div>
    </Card>
  );
}

export function PageHeader({ title, subtitle, eyebrow, icon: Icon, children }) {
  const { t } = useI18n();
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="flex min-w-0 items-start gap-3">
        {Icon && <span className="icon-tile h-12 w-12 rounded-2xl bg-brand-600 text-white shadow-sm"><Icon className="h-6 w-6" /></span>}
        <div className="min-w-0">
          {eyebrow && <p className="mb-1 text-xs font-bold uppercase tracking-[.14em] text-brand-700">{eyebrow}</p>}
          <h1 className="text-page font-extrabold text-ink-900">{title}</h1>
          {subtitle && <p className="mt-1 max-w-2xl text-sm leading-relaxed text-ink-500">{subtitle}</p>}
        </div>
      </div>
      <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">{children}</div>
    </div>
  );
}

export function Toolbar({ children }) {
  return <div className="mb-4 flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-surface p-3 sm:gap-3 sm:p-4">{children}</div>;
}

export function ActionMenu({ label, children }) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 0 });
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const menuId = useId();

  useLayoutEffect(() => {
    if (!open) return undefined;
    const positionMenu = () => {
      const trigger = triggerRef.current?.getBoundingClientRect();
      const menu = menuRef.current;
      if (!trigger || !menu) return;

      const { width, height } = menu.getBoundingClientRect();
      const rtl = document.documentElement.dir === 'rtl';
      const preferredLeft = rtl ? trigger.left : trigger.right - width;
      const left = Math.max(8, Math.min(preferredLeft, window.innerWidth - width - 8));
      const below = trigger.bottom + height + 8 <= window.innerHeight;
      const top = below
        ? trigger.bottom + 6
        : Math.max(8, trigger.top - height - 6);
      setPosition({ top, left });
    };

    positionMenu();
    menuRef.current?.querySelector('[role="menuitem"]')?.focus();
    window.addEventListener('resize', positionMenu);
    window.addEventListener('scroll', positionMenu, true);

    const onPointerDown = (event) => {
      if (!menuRef.current?.contains(event.target) && !triggerRef.current?.contains(event.target)) {
        setOpen(false);
      }
    };
    const onFocusIn = (event) => {
      if (!menuRef.current?.contains(event.target) && !triggerRef.current?.contains(event.target)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event) => {
      const items = Array.from(menuRef.current?.querySelectorAll('[role="menuitem"]:not(:disabled)') || []);
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
        return;
      }
      if (!items.length) return;
      const currentIndex = items.indexOf(document.activeElement);
      if (currentIndex === -1) return;
      let nextIndex;
      if (event.key === 'ArrowDown') nextIndex = (currentIndex + 1) % items.length;
      else if (event.key === 'ArrowUp') nextIndex = (currentIndex - 1 + items.length) % items.length;
      else if (event.key === 'Home') nextIndex = 0;
      else if (event.key === 'End') nextIndex = items.length - 1;
      else return;
      event.preventDefault();
      items[nextIndex]?.focus();
    };

    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('resize', positionMenu);
      window.removeEventListener('scroll', positionMenu, true);
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div className="inline-flex">
      <button
        ref={triggerRef}
        type="button"
        className="btn-icon"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        title={label}
        onClick={() => setOpen((current) => !current)}
      >
        <MoreVertical className="h-4 w-4" aria-hidden="true" />
      </button>
      {open && createPortal(
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label={label}
          className="action-menu-popup"
          style={{ top: position.top, left: position.left }}
          onClick={() => setOpen(false)}
        >
          {children}
        </div>,
        document.body,
      )}
    </div>
  );
}

export function ActionMenuItem({
  children,
  onClick,
  disabled = false,
  title,
  tone = 'default',
}) {
  return (
    <button
      type="button"
      role="menuitem"
      className={`action-menu-item ${tone === 'danger' ? 'action-menu-item-danger' : ''}`}
      onClick={onClick}
      disabled={disabled}
      title={title}
    >
      {children}
    </button>
  );
}

export function TextRow({ label, value }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line py-2.5 last:border-0">
      <span className="text-sm text-ink-500">{label}</span>
      <span className="min-w-0 break-words text-start text-sm font-semibold text-ink-800">{value ?? '—'}</span>
    </div>
  );
}

export function Tabs({ tabs, active, onChange }) {
  const { t } = useI18n();
  const refs = useRef([]);
  return (
    <div role="tablist" aria-label={t('sections')} className="mb-5 flex flex-wrap gap-1 rounded-xl border border-line bg-surface-muted p-1">
      {tabs.map((tab, index) => (
        <button
          key={tab.key}
          ref={(node) => { refs.current[index] = node; }}
          type="button"
          role="tab"
          aria-selected={active === tab.key}
          onClick={() => onChange(tab.key)}
          onKeyDown={(event) => {
            if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
            event.preventDefault();
            const step = event.key === 'ArrowRight' ? 1 : -1;
            const next = (index + step + tabs.length) % tabs.length;
            onChange(tabs[next].key);
            refs.current[next]?.focus();
          }}
          className={`rounded-lg px-3.5 py-2 text-sm font-semibold transition ${
            active === tab.key ? 'bg-surface text-brand-700 shadow-sm' : 'text-ink-500 hover:bg-surface/70 hover:text-ink-800'
          }`}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  recordName,
  confirmLabel,
  cancelLabel,
  tone = 'danger',
  reversible = false,
  busy = false,
}) {
  const { t } = useI18n();
  const onCloseRef = useRef(onClose);
  const onConfirmRef = useRef(onConfirm);
  const isDanger = tone === 'danger';
  onCloseRef.current = onClose;
  onConfirmRef.current = onConfirm;

  useEffect(() => {
    const swal = typeof window !== 'undefined' ? window.Swal : null;
    if (!open || !swal) return undefined;

    let closedByParent = false;
    const warning = isDanger && !reversible ? `${t('cannotUndo')}\n\n` : '';
    const record = recordName ? `\n\n${t('selectedRecord')}: ${recordName}` : '';
    swal.fire({
      title: title || t('confirmAction'),
      text: `${warning}${description || t('confirmDescription')}${record}`,
      icon: isDanger ? 'warning' : 'question',
      showCancelButton: true,
      confirmButtonText: confirmLabel || t('confirm'),
      cancelButtonText: cancelLabel || t('cancel'),
      confirmButtonColor: isDanger ? '#c32b43' : '#137c59',
      reverseButtons: true,
      focusCancel: true,
      showLoaderOnConfirm: true,
      allowOutsideClick: () => !swal.isLoading(),
      preConfirm: async () => {
        try {
          await onConfirmRef.current?.();
        } catch {
          swal.showValidationMessage(t('actionFailed'));
        }
        return false;
      },
    }).then((result) => {
      if (result.dismiss && !closedByParent) onCloseRef.current?.();
    });

    return () => {
      closedByParent = true;
      swal.close();
    };
  }, [open, title, description, recordName, confirmLabel, cancelLabel, isDanger, t]);

  if (typeof window !== 'undefined' && window.Swal) return null;

  return (
    <Modal open={open} onClose={onClose} title={title || t('confirmAction')} wide={false}>
      <Alert variant={isDanger ? 'warning' : 'info'} title={reversible || !isDanger ? t('pleaseConfirm') : t('cannotUndo')}>
        {description || t('confirmDescription')}
      </Alert>
      {recordName && (
        <div className="mt-4 rounded-xl border border-line bg-surface-muted px-4 py-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">{t('selectedRecord')}</p>
          <p className="mt-1 break-words font-bold text-ink-900">{recordName}</p>
        </div>
      )}
      <ModalFooter>
        <button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>
          {cancelLabel || t('cancel')}
        </button>
        <button
          type="button"
          className={isDanger ? 'btn-danger' : 'btn-primary'}
          onClick={onConfirm}
          disabled={busy}
        >
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          {confirmLabel || t('confirm')}
        </button>
      </ModalFooter>
    </Modal>
  );
}

export function PromptDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  label,
  placeholder,
  initialValue = '',
  confirmLabel,
  multiline = false,
  busy = false,
}) {
  const { t } = useI18n();
  const [value, setValue] = useState(initialValue);
  useEffect(() => { if (open) setValue(initialValue); }, [open, initialValue]);
  const submit = () => { if (value.trim()) onConfirm(value.trim()); };
  return (
    <Modal open={open} onClose={onClose} title={title} description={description}>
      <Field label={label || t('details')} required>
        {multiline ? (
          <textarea className="textarea" value={value} placeholder={placeholder} onChange={(event) => setValue(event.target.value)} rows={4} />
        ) : (
          <input className="input" value={value} placeholder={placeholder} onChange={(event) => setValue(event.target.value)} />
        )}
      </Field>
      <ModalFooter>
        <button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>{t('cancel')}</button>
        <button type="button" className="btn-primary" onClick={submit} disabled={busy || !value.trim()}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          {confirmLabel || t('confirm')}
        </button>
      </ModalFooter>
    </Modal>
  );
}

export function IconButton({ icon: Icon, label, className = '', ...props }) {
  return (
    <button type="button" className={`btn-icon ${className}`} aria-label={label} title={label} {...props}>
      <Icon className="h-4 w-4" />
    </button>
  );
}

export function InlineNote({ children, icon: Icon = Info }) {
  return (
    <p className="flex items-start gap-2 rounded-xl border border-brand-100 bg-brand-50 px-3 py-2 text-xs leading-relaxed text-brand-800">
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}
