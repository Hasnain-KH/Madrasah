import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BookOpenCheck,
  Eye,
  EyeOff,
  Languages,
  Loader2,
  LockKeyhole,
  LogOut,
  ShieldCheck,
} from 'lucide-react';
import notify from '../utils/feedback.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../context/I18nContext.jsx';
import { Alert, Field, InlineNote } from '../components/Ui.jsx';

const PASSWORD_PATTERN = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{12,}$/;

export default function ChangePassword() {
  const { user, changePassword, logout } = useAuth();
  const { t, toggle, language } = useI18n();
  const navigate = useNavigate();
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [show, setShow] = useState(false);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  const update = (field) => (event) => {
    setForm((current) => ({ ...current, [field]: event.target.value }));
    setErrors((current) => ({ ...current, [field]: '' }));
  };

  const submit = async (event) => {
    event.preventDefault();
    const nextErrors = {};
    if (!form.currentPassword) nextErrors.currentPassword = t('passwordRequired');
    if (!PASSWORD_PATTERN.test(form.newPassword)) nextErrors.newPassword = t('weakPassword');
    if (form.newPassword !== form.confirmPassword) nextErrors.confirmPassword = t('passwordsDoNotMatch');
    setErrors(nextErrors);
    setFormError('');
    if (Object.keys(nextErrors).length) return;

    setBusy(true);
    try {
      const updatedUser = await changePassword({
        currentPassword: form.currentPassword,
        newPassword: form.newPassword,
      });
      notify.success(t('passwordUpdated'));
      navigate(`/${updatedUser.role}`, { replace: true });
    } catch (error) {
      const message =
        error?.response?.data?.error?.message ||
        (error?.response?.status === 400 ? t('currentPasswordIncorrect') : t('passwordUpdateFailed'));
      setFormError(message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4 py-8 sm:px-8 sm:py-12">
      <div className="w-full max-w-[30rem]">
        <div className="mb-6 flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="icon-tile h-10 w-10 rounded-xl bg-brand-600 text-white shadow-sm">
              <BookOpenCheck className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="truncate font-extrabold text-ink-900">{t('appName')}</p>
              <p className="truncate text-[11px] text-ink-500">{t('systemName')}</p>
            </div>
          </div>
          <button
            className="btn-ghost btn-sm"
            type="button"
            onClick={toggle}
            aria-label={`${t('language')}: ${language.toUpperCase()}`}
          >
            <Languages className="h-4 w-4" />
            <span>{language.toUpperCase()}</span>
          </button>
        </div>

        <div className="card p-6 shadow-cardHover sm:p-8">
          <span className="icon-tile h-12 w-12 rounded-2xl bg-brand-50 text-brand-700">
            <LockKeyhole className="h-6 w-6" />
          </span>
          <h1 className="mt-5 text-page font-extrabold text-ink-900">{t('changePassword')}</h1>
          <p className="mt-1.5 text-sm leading-relaxed text-ink-500">
            {user?.mustChangePassword ? t('mustChangePassword') : t('changePasswordHint')}
          </p>

          {user?.mustChangePassword && (
            <div className="mt-4">
              <Alert variant="warning" title={t('mustChangePassword')}>
                {t('changePasswordHint')}
              </Alert>
            </div>
          )}

          {formError && (
            <div className="mt-4">
              <Alert variant="error" title={t('errorTitle')}>{formError}</Alert>
            </div>
          )}

          <form onSubmit={submit} noValidate className="mt-6 space-y-4" aria-busy={busy}>
            <Field label={t('currentPassword')} error={errors.currentPassword} required>
              <div className="relative">
                <LockKeyhole className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
                <input
                  className={`input ps-10 pe-11 ${errors.currentPassword ? 'input-error' : ''}`}
                  type={show ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={form.currentPassword}
                  onChange={update('currentPassword')}
                  disabled={busy}
                />
              </div>
            </Field>

            <Field label={t('newPassword')} error={errors.newPassword} hint={t('passwordPolicy')} required>
              <div className="relative">
                <LockKeyhole className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
                <input
                  className={`input ps-10 pe-11 ${errors.newPassword ? 'input-error' : ''}`}
                  type={show ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={form.newPassword}
                  onChange={update('newPassword')}
                  disabled={busy}
                />
              </div>
            </Field>

            <Field label={t('confirmPassword')} error={errors.confirmPassword} required>
              <div className="relative">
                <LockKeyhole className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
                <input
                  className={`input ps-10 pe-11 ${errors.confirmPassword ? 'input-error' : ''}`}
                  type={show ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={form.confirmPassword}
                  onChange={update('confirmPassword')}
                  disabled={busy}
                />
              </div>
            </Field>

            <button
              type="button"
              className="btn-ghost btn-sm"
              onClick={() => setShow((value) => !value)}
              aria-label={show ? t('hidePassword') : t('showPassword')}
              aria-pressed={show}
            >
              {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              {show ? t('hidePassword') : t('showPassword')}
            </button>

            <InlineNote icon={ShieldCheck}>{t('changePasswordHint')}</InlineNote>

            <button className="btn-primary w-full py-3" disabled={busy} type="submit">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
              {busy ? t('loading') : t('updatePassword')}
            </button>
          </form>

          <button className="btn-ghost mt-4 w-full" type="button" onClick={logout} disabled={busy}>
            <LogOut className="h-4 w-4" />
            {t('logout')}
          </button>
        </div>
      </div>
    </div>
  );
}
