import { useI18n } from '../../context/I18nContext.jsx';
import * as api from '../../api/client.js';

export const categories = ['hifz', 'tajweed', 'talaffuz', 'luqma', 'hesitation'];
export const remarks = [
  'excellent',
  'veryGood',
  'good',
  'review',
  'tajweed',
  'talaffuz',
  'fluency',
  'hesitation',
  'weak',
  'repeat',
  'prepare',
];
const terms = {
  hifz: ['Hifz mistakes', 'حفظ کی غلطیاں'],
  tajweed: ['Tajweed mistakes', 'تجوید کی غلطیاں'],
  talaffuz: ['Pronunciation', 'تلفظ کی غلطیاں'],
  luqma: ['Luqma', 'لقمہ'],
  hesitation: ['Hesitation', 'توقف'],
  excellent: ['Excellent work', 'بہترین کارکردگی'],
  veryGood: ['Very good', 'بہت اچھا'],
  good: ['Good work', 'اچھی کارکردگی'],
  review: ['More revision', 'مزید دہرائی کریں'],
  fluency: ['Improve fluency', 'روانی بہتر کریں'],
  weak: ['Revise weak portions', 'کمزور حصے دہرائیں'],
  repeat: ['Repeat this Para', 'یہ پارہ دہرائیں'],
  prepare: ['Prepare for retest', 'دوبارہ امتحان کی تیاری کریں'],
  pass: ['Passed', 'کامیاب'],
  fail: ['Retest required', 'دوبارہ امتحان درکار'],
  scheduled: ['Scheduled', 'وقت مقرر'],
  pending_exam: ['Pending', 'منتظر'],
  cancelled: ['Cancelled', 'منسوخ'],
  completed: ['Completed', 'مکمل'],
  none: ['Not started', 'شروع نہیں ہوا'],
  draft: ['Draft', 'مسودہ'],
  exam: ['First test', 'پہلا امتحان'],
  retest: ['Retest', 'دوبارہ امتحان'],
  eligible: ['Ready', 'تیار'],
  saved: ['Assigned', 'مقرر'],
  failed: ['Failed to assign', 'تقرری ناکام'],
  duplicate: ['Already assigned', 'پہلے ہی مقرر ہے'],
  busy: ['Time conflict', 'وقت کا ٹکراؤ'],
  queue: ['Test queue', 'امتحان کی فہرست'],
  assignments: ['Completions', 'مکمل پارے'],
  progress: ['Hifz progress', 'حفظ کی پیش رفت'],
  reports: ['Reports', 'رپورٹیں'],
  today: ['Today', 'آج'],
  tomorrow: ['Tomorrow', 'کل'],
  week: ['This week', 'یہ ہفتہ'],
  month: ['This month', 'یہ مہینہ'],
  range: ['Custom dates', 'تاریخ منتخب کریں'],
  all: ['All dates', 'تمام تاریخیں'],
  saving: ['Saving draft…', 'مسودہ محفوظ ہو رہا ہے…'],
  synced: ['Draft saved', 'مسودہ محفوظ ہے'],
  dirty: ['Unsaved changes', 'تبدیلیاں محفوظ نہیں ہوئیں'],
  offline: ['Offline · Waiting to reconnect', 'آف لائن ۔ رابطے کا انتظار ہے'],
  conflict: ['Newer changes exist. Reload to review them.', 'نئی تبدیلیاں موجود ہیں۔ دوبارہ لوڈ کریں۔'],
  error: ['Draft not saved', 'مسودہ محفوظ نہیں ہوا'],
  fresh: ['New test', 'نیا امتحان'],
};
export function useWords() {
  const { t, isUrdu, dir } = useI18n();
  const w = (en, ur) => (isUrdu ? ur : en);
  const l = (key) => terms[key]?.[isUrdu ? 1 : 0] || t(key);
  const phrase = (key) =>
    ({
      tajweed: w('Improve Tajweed', 'تجوید بہتر کریں'),
      talaffuz: w('Improve pronunciation', 'تلفظ بہتر کریں'),
      hesitation: w('Reduce hesitation', 'رکاوٹ کم کریں'),
    })[key] || l(key);
  const date = (value) =>
    value
      ? new Intl.DateTimeFormat(isUrdu ? 'ur-PK' : 'en-GB', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
          timeZone: 'UTC',
        }).format(new Date(value))
      : '—';
  return { w, l, phrase, date, dir, t };
}
export const id = (value) => value?._id || value;
export const name = (student) => [student?.firstName, student?.lastName].filter(Boolean).join(' ');
export const day = (date) => date?.slice(0, 10) || '';
export function localDay(d = new Date()) {
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}
export function range(key, now = new Date()) {
  const add = (n) => localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + n));
  const monday = (now.getDay() + 6) % 7;
  return (
    {
      today: [add(0), add(0)],
      tomorrow: [add(1), add(1)],
      week: [add(-monday), add(6 - monday)],
      month: [add(1 - now.getDate()), localDay(new Date(now.getFullYear(), now.getMonth() + 1, 0))],
    }[key] || ['', '']
  );
}
export const total = (counts) => (counts ? categories.reduce((sum, key) => sum + counts[key], 0) : null);
export const elapsed = (data, now = Date.now()) =>
  (data.durationMs || 0) + (data.startedAt ? Math.max(0, now - data.startedAt) : 0);
export function clock(ms) {
  const seconds = Math.floor(ms / 1000);
  return [Math.floor(seconds / 60), seconds % 60].map((x) => String(x).padStart(2, '0')).join(':');
}
export const zero = () => Object.fromEntries(categories.map((k) => [k, 0]));
export function counter(state, key, step) {
  const value = Math.max(0, Math.min(9999, state.counts[key] + step));
  if (value === state.counts[key]) return state;
  return {
    ...state,
    counts: { ...state.counts, [key]: value },
    undo: [...(state.undo || []).slice(-99), state.counts],
  };
}
export function undo(state) {
  return state.undo?.length ? { ...state, counts: state.undo.at(-1), undo: state.undo.slice(0, -1) } : state;
}
export const score = (test) =>
  test.totalMarks && test.obtainedMarks != null
    ? test.obtainedMarks +
      '/' +
      test.totalMarks +
      ' · ' +
      Number(((100 * test.obtainedMarks) / test.totalMarks).toFixed(1)) +
      '%'
    : '—';
export function compatibleAttempts(current, previous) {
  if (!previous || !current || !id(current.student) || !id(current.paraCompletion)) return false;
  return (
    current.status === 'completed' &&
    previous.status === 'completed' &&
    current.attemptNumber > previous.attemptNumber &&
    id(current.student) === id(previous.student) &&
    id(current.paraCompletion) === id(previous.paraCompletion) &&
    current.paraNumber === previous.paraNumber &&
    Number.isInteger(current.paraNumber) &&
    current.totalMarks > 0 &&
    current.totalMarks === previous.totalMarks &&
    [current, previous].every(
      (t) =>
        Number.isFinite(t.totalMarks) &&
        Number.isFinite(t.obtainedMarks) &&
        t.obtainedMarks >= 0 &&
        t.obtainedMarks <= t.totalMarks,
    )
  );
}

export const percent = (test) => Number(((test.obtainedMarks * 100) / test.totalMarks).toFixed(1));
export const categoryCount = (test, key) =>
  Number.isInteger(test?.counts?.[key]) && test.counts[key] >= 0 ? test.counts[key] : null;
export const mistakeTotal = (test) =>
  categories.every((key) => categoryCount(test, key) !== null) ? total(test.counts) : null;

export function tracker(tests, completions) {
  const grid = Array.from({ length: 30 }, (_, i) => {
    const number = i + 1;
    const attempts = tests
      .filter((x) => x.paraNumber === number)
      .sort((a, b) => b.attemptNumber - a.attemptNumber);
    const latest = attempts.find((x) => x.status !== 'cancelled');
    const passed = attempts.some((x) => x.status === 'completed' && x.result === 'pass');
    const state =
      latest?.result ||
      latest?.status ||
      (completions.some((c) => c.paraNumber === number) ? 'pending_exam' : 'none');
    return { number, state, passed, attempts };
  });
  return { grid, passed: grid.filter((p) => p.passed).length };
}
export const sequence = (a, b) =>
  [day(a.examDate), a.time || '23:59', a._id]
    .join()
    .localeCompare([day(b.examDate), b.time || '23:59', b._id].join());
export async function loadCenter(signal, details = false) {
  const result = { students: [], tests: [], completions: [], examiners: [] };
  for (let page = 1; ; page++) {
    const response = await api.getAbortable(
      '/para/center',
      { page, limit: 200, details: details ? 'yes' : 'no' },
      signal,
    );
    for (const key of ['students', 'tests', 'completions', 'examiners']) result[key].push(...response[key]);
    if (!response.more) return { ...result, school: response.school, examinerId: response.examinerId };
  }
}
export function filterRows(rows, filters) {
  const [from, to] = filters.when === 'range' ? [filters.from, filters.to] : range(filters.when);
  return rows.filter((row) => {
    const s = row.student;
    const date = day(row.examDate || row.completionDate);
    return (
      (!from || date >= from) &&
      (!to || date <= to) &&
      (!filters.teacher || id(s?.assignedTeacher) === filters.teacher) &&
      (!filters.examiner || id(row.examiner) === filters.examiner) &&
      (!filters.group || (s?.currentClass?.name || row.className) === filters.group) &&
      (!filters.student || id(s) === filters.student) &&
      (!filters.para || row.paraNumber === Number(filters.para)) &&
      (!filters.state || [row.status, row.result, row.hasDraft ? 'draft' : null].includes(filters.state)) &&
      (!filters.query ||
        [name(s), s?.admissionNumber, row.examiner?.name, row.paraNumber]
          .join(' ')
          .toLowerCase()
          .includes(filters.query.trim().toLowerCase()))
    );
  });
}
