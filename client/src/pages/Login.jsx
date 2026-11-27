import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  BookOpenCheck,
  CheckCircle2,
  Eye,
  EyeOff,
  Languages,
  Loader2,
  LockKeyhole,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import notify from '../utils/feedback.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../context/I18nContext.jsx';
import { Alert, Field, Spinner } from '../components/Ui.jsx';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function Login() {
  const { login, isAuthenticated, user, loading } = useAuth();
  const { t, toggle, language } = useI18n();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  if (loading) return <Spinner fullPage />;
  if (isAuthenticated) {
    return <Navigate to={user?.mustChangePassword ? '/change-password' : '/'} replace />;
  }

  const submit = async (event) => {
    event.preventDefault();
    const errors = {};
    if (!EMAIL_PATTERN.test(email.trim())) errors.email = t('invalidEmail');
    if (!password) errors.password = t('passwordRequired');
    setFieldErrors(errors);
    setFormError('');
    if (Object.keys(errors).length) return;

    setBusy(true);
    try {
      const signedInUser = await login(email, password, remember);
      notify.success(`${t('welcome')}, ${signedInUser.name}!`);
      navigate(signedInUser.mustChangePassword ? '/change-password' : `/${signedInUser.role}`, {
        replace: true,
      });
    } catch (error) {
      const message =
        error?.code === 'ERR_NETWORK'
          ? t('networkError')
          : error?.response?.data?.error?.message || t('loginFailed');
      setFormError(message);
    } finally {
      setBusy(false);
    }
  };

  const features = [t('featureAccess'), t('featureHistory'), t('featureReports'), t('featureMobile')];

  return (
    <div className="min-h-screen bg-canvas lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <section className="relative hidden overflow-hidden bg-brand-900 p-10 text-white lg:flex lg:flex-col lg:justify-between xl:p-14">
        <div className="pointer-events-none absolute -end-28 -top-28 h-96 w-96 rounded-full bg-white/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-36 -start-24 h-[28rem] w-[28rem] rounded-full bg-brand-400/20 blur-3xl" />
        <div className="relative flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-white/15 ring-1 ring-white/20 backdrop-blur">
            <BookOpenCheck className="h-6 w-6" />
          </span>
          <div className="min-w-0">
            <p className="text-lg font-extrabold">{t('appName')}</p>
            <p className="text-xs text-white/70">{t('systemName')}</p>
          </div>
        </div>

        <div className="relative max-w-xl">
          <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-xs font-bold ring-1 ring-white/15">
            <ShieldCheck className="h-4 w-4" />
            {t('secureWorkspace')}
          </span>
          <h1 className="mt-6 text-display font-extrabold leading-tight">{t('loginHeroTitle')}</h1>
          <p className="mt-5 max-w-lg text-sm leading-relaxed text-white/80 sm:text-base">
            {t('loginHeroSubtitle')}
          </p>
          <div className="mt-8 grid gap-3 sm:grid-cols-2">
            {features.map((feature) => (
              <div
                key={feature}
                className="flex items-start gap-2.5 rounded-2xl bg-white/10 px-4 py-3 text-sm font-semibold ring-1 ring-white/10 backdrop-blur"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-200" />
                <span>{feature}</span>
              </div>
            ))}
          </div>
        </div>

        <p className="relative text-xs text-white/60">© {new Date().getFullYear()} {t('systemName')}</p>
      </section>

      <section className="flex items-center justify-center px-4 py-8 sm:px-8 sm:py-12">
        <div className="w-full max-w-[27rem]">
          <div className="mb-6 flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5 lg:hidden">
              <span className="icon-tile h-10 w-10 rounded-xl bg-brand-600 text-white shadow-sm">
                <BookOpenCheck className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <p className="truncate font-extrabold text-ink-900">{t('appName')}</p>
                <p className="truncate text-[11px] text-ink-500">{t('systemName')}</p>
              </div>
            </div>
            <button
              className="btn-ghost btn-sm ms-auto"
              onClick={toggle}
              type="button"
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
            <h2 className="mt-5 text-page font-extrabold text-ink-900">{t('signInTitle')}</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-ink-500">{t('signInSubtitle')}</p>

            {formError && (
              <div className="mt-5">
                <Alert variant="error" title={t('errorTitle')}>{formError}</Alert>
              </div>
            )}

            <form onSubmit={submit} noValidate className="mt-7 space-y-5" aria-busy={busy}>
              <Field label={t('email')} error={fieldErrors.email} required>
                <div className="relative">
                  <Mail className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
                  <input
                    type="email"
                    autoComplete="email"
                    required
                    maxLength={254}
                    value={email}
                    onChange={(event) => {
                      setEmail(event.target.value);
                      setFieldErrors((current) => ({ ...current, email: '' }));
                    }}
                    className={`input ps-10 ${fieldErrors.email ? 'input-error' : ''}`}
                    placeholder="you@madrasa.local"
                    disabled={busy}
                  />
                </div>
              </Field>

              <Field label={t('password')} error={fieldErrors.password} hint={t('passwordHint')} required>
                <div className="relative">
                  <LockKeyhole className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    minLength={1}
                    value={password}
                    onChange={(event) => {
                      setPassword(event.target.value);
                      setFieldErrors((current) => ({ ...current, password: '' }));
                    }}
                    className={`input ps-10 pe-11 ${fieldErrors.password ? 'input-error' : ''}`}
                    disabled={busy}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((value) => !value)}
                    className="absolute end-1.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-ink-500 transition hover:bg-ink-100 hover:text-ink-800"
                    aria-label={showPassword ? t('hidePassword') : t('showPassword')}
                    title={showPassword ? t('hidePassword') : t('showPassword')}
                    aria-pressed={showPassword}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </Field>

              <label className="flex cursor-pointer items-start gap-2.5 text-sm leading-relaxed text-ink-700">
                <input
                  type="checkbox"
                  className="checkbox mt-0.5"
                  checked={remember}
                  onChange={(event) => setRemember(event.target.checked)}
                  disabled={busy}
                />
                <span>{t('rememberMe')}</span>
              </label>

              <button type="submit" className="btn-primary w-full py-3" disabled={busy}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                {busy ? t('loading') : t('signIn')}
              </button>
            </form>

            <div className="mt-6 rounded-2xl border border-line bg-surface-muted p-4 text-center">
              <p className="text-sm font-semibold leading-relaxed text-ink-700">{t('noAccount')}</p>
              <p className="mt-1 text-xs leading-relaxed text-ink-500">{t('resetByAdmin')}</p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
