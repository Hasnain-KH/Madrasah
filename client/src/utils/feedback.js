import { createElement } from 'react';
import toast from 'react-hot-toast';
import Toast from '../components/Toast.jsx';

const durations = { success: 3800, info: 4200, warning: 5000, error: 6000 };

let translate = (key) => key;
let currentLanguage = 'en';

export function setTranslator(fn, language = 'en') {
  if (typeof fn === 'function') translate = fn;
  currentLanguage = language;
}

export const tr = (key) => translate(key);

// Call-site fallbacks are written in English. When the UI is in another
// language, use the localized generic message instead of leaking English.
function fallbackMessage(fallback) {
  return currentLanguage === 'en' ? fallback : tr('genericError');
}

function stableId(variant, title, description = '') {
  const raw = `${variant}:${title}:${description}`;
  let hash = 0;
  for (let index = 0; index < raw.length; index += 1) hash = (hash * 31 + raw.charCodeAt(index)) | 0;
  return `mms-toast-${variant}-${Math.abs(hash)}`;
}

function show(variant, title, description) {
  const id = stableId(variant, title, description);
  if (typeof window !== 'undefined' && window.Swal && !window.Swal.isLoading()) {
    window.Swal.fire({
      toast: true,
      position: currentLanguage === 'ur' ? 'top-start' : 'top-end',
      icon: variant,
      title,
      text: description,
      showConfirmButton: false,
      showCloseButton: true,
      timer: durations[variant] || durations.info,
      timerProgressBar: true,
      customClass: { popup: 'mms-swal-toast' },
    });
    return id;
  }

  toast.custom(
    (current) => createElement(Toast, {
      ...current,
      id,
      variant,
      title,
      description,
      onDismiss: () => toast.dismiss(id),
    }),
    { id, duration: durations[variant] || durations.info },
  );
  return id;
}

export function messageOf(error, fallback = tr('genericError')) {
  const status = error?.response?.status;
  const serverMessage = error?.response?.data?.error?.message;
  if (!error?.response) return fallbackMessage(fallback);
  if (status === 400 || status === 409) return serverMessage || fallbackMessage(fallback);
  if (status === 401) return tr('sessionExpired');
  if (status === 403) return /password change required/i.test(serverMessage || '')
    ? tr('passwordChangeRequired')
    : tr('noPermission');
  if (status === 404) return tr('recordNotFound');
  if (status === 429) return tr('tooManyRequests');
  // Provider errors (backup webhook, Jitsi 503) carry an explicit server
  // reason. Show it instead of hiding it behind a generic 5xx message.
  if (status >= 500) return serverMessage || tr('serverError');
  return serverMessage || fallbackMessage(fallback);
}

export const notify = {
  success: (title, description) => show('success', title, description),
  error: (title, description) => show('error', title, description),
  warning: (title, description) => show('warning', title, description),
  info: (title, description) => show('info', title, description),
  apiError: (error, fallback) => show('error', tr('requestFailed'), messageOf(error, fallback)),
  apiSuccess: (title, error) => {
    if (error) notify.apiError(error);
    else show('success', title);
  },
  dismiss: () => toast.dismiss(),
};

export default notify;
