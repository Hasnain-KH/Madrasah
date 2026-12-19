import { useState } from 'react';
import { useWords } from './core.js';

const storageKey = 'mms.exam.preferences';
export function preferences() {
  try {
    return JSON.parse(localStorage.getItem(storageKey)) || {};
  } catch {
    return {};
  }
}
let context;
let last = -Infinity;
export function unlock() {
  try {
    if (!preferences().sound || !window.AudioContext) return;
    context ||= new window.AudioContext();
    if (context.state === 'suspended') context.resume().catch(() => {});
  } catch {
    /* Visual feedback remains available. */
  }
}
export function cue(ok = true) {
  const prefs = preferences();
  const warning = ok === 'warning';
  if (warning && !prefs.warning) return;
  if (!prefs.sound || !context || context.state !== 'running' || context.currentTime - last < 0.52) return;
  try {
    last = context.currentTime;
    const gain = context.createGain();
    gain.connect(context.destination);
    const end = last + (warning ? 0.22 : ok ? 0.46 : 0.29);
    gain.gain.setValueAtTime(0, last);
    const volume = Math.min(100, Math.max(0, prefs.volume ?? 35));
    gain.gain.linearRampToValueAtTime((warning ? 0.03 : 0.045) * (volume / 100), last + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.00001, end);
    const tone = context.createOscillator();
    tone.type = 'sine';
    tone.frequency.setValueAtTime(warning ? 392 : ok ? 440 : 330, last);
    tone.frequency.exponentialRampToValueAtTime(warning ? 349.23 : ok ? 659.25 : 246.94, last + 0.12);
    tone.connect(gain);
    tone.onended = () => {
      tone.disconnect();
      gain.disconnect();
    };
    tone.start(last);
    tone.stop(end);
  } catch {
    /* Audio is optional. */
  }
}
export function usePreferences() {
  const [prefs, set] = useState(preferences);
  return [
    prefs,
    (patch) => {
      const next = { ...prefs, ...patch };
      set(next);
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        /* private browsing */
      }
      if (next.sound) unlock();
    },
  ];
}
export function useConfirm() {
  const { w, dir } = useWords();
  return async (title, text = '', label = title) => {
    unlock();
    const fields = Array.isArray(text) ? text : null;
    const plain = fields ? fields.map(([k, v]) => k + ' · ' + v).join('\n') : text;
    if (!window.Swal) return window.confirm([title, plain].join('\n'));
    // All student and examiner data must stay text, including inside SweetAlert.
    const panel = document.createElement(fields ? 'dl' : 'p');
    if (fields) {
      panel.className = 'pc-confirm-summary';
      for (const [term, value] of fields) {
        const key = document.createElement('dt');
        const detail = document.createElement('dd');
        key.textContent = term;
        detail.textContent = value;
        detail.dir = 'auto';
        panel.append(key, detail);
      }
    } else panel.textContent = plain;
    const reply = await window.Swal.fire({
      icon: 'question',
      iconHtml: fields
        ? '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4v-2h6v2M8 13l3 3 5-6"/></svg>'
        : '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 16v-5m0-3h.01"/></svg>',
      titleText: title,
      html: panel,
      confirmButtonText: label,
      cancelButtonText: w('Review again', 'دوبارہ دیکھیں'),
      reverseButtons: true,
      focusCancel: true,
      returnFocus: true,
      showCancelButton: true,
      heightAuto: false,
      showClass: { popup: 'pc-dialog-in' },
      hideClass: { popup: 'pc-dialog-out' },
      customClass: { popup: 'para-confirm' + (preferences().dark ? ' night' : '') },
      willOpen: (node) => {
        node.dir = dir;
      },
      confirmButtonColor: '#086451',
      cancelButtonColor: '#536471',
    });
    return reply.isConfirmed;
  };
}
