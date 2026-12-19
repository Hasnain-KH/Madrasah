import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  Cloud,
  Ear,
  Maximize,
  Minimize,
  VolumeX,
  Mic,
  Minus,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Timer,
  Trash2,
  Undo2,
  Waves,
} from 'lucide-react';
import {
  categories,
  clock,
  counter,
  elapsed,
  localDay,
  name,
  remarks,
  score,
  total,
  undo,
  useWords,
  zero,
} from './core.js';
import { cue, useConfirm } from './feedback.js';
import { useDraft } from './useDraft.js';
import { Attempt } from './History.jsx';

const icons = [BookOpen, Waves, Mic, Ear, Pause];
function TimerBar({ data, set }) {
  const { w } = useWords();
  const confirm = useConfirm();
  const [, tick] = useState(0);
  useEffect(() => {
    if (!data.startedAt) return;
    const id = setInterval(() => tick((t) => t + 1), 500);
    return () => clearInterval(id);
  }, [data.startedAt]);
  const toggle = () =>
    set(data.startedAt ? { durationMs: elapsed(data), startedAt: undefined } : { startedAt: Date.now() });
  return (
    <div className="pc-timer">
      <Timer />
      <b dir="ltr">{clock(elapsed(data))}</b>
      <button
        type="button"
        aria-label={data.startedAt ? w('Pause', 'وقفہ') : w('Start timer', 'وقت شروع کریں')}
        onClick={toggle}
      >
        {data.startedAt ? <Pause /> : <Play />}
      </button>
      <button
        type="button"
        aria-label={w('Reset timer', 'وقت صفر کریں')}
        onClick={async () => {
          if (await confirm(w('Reset timer?', 'وقت صفر کریں؟'))) set({ durationMs: 0, startedAt: undefined });
        }}
      >
        <RotateCcw />
      </button>
    </div>
  );
}

function Portions({ data, set, history }) {
  const { w, l } = useWords();
  const list = data.weakPortions;
  const change = (i, field, value) =>
    set({ weakPortions: list.map((item, j) => (i === j ? { ...item, [field]: value || undefined } : item)) });
  const add = (ref) => set({ weakPortions: [...list, { ...ref }] });
  const previous = history.find((item) => item.weakPortions?.length)?.weakPortions;
  return (
    <div className="pc-stack">
      {list.map((portion, i) => (
        <div key={i} className="pc-fields pc-portion">
          <label>
            {w('Surah', 'سورت')}
            <input
              maxLength={80}
              value={portion.surah || ''}
              onChange={(e) => change(i, 'surah', e.target.value)}
            />
          </label>
          <label>
            {w('Page or portion', 'صفحہ یا حصہ')}
            <input
              maxLength={100}
              value={portion.page || ''}
              onChange={(e) => change(i, 'page', e.target.value)}
            />
          </label>
          {['from', 'to'].map((key, index) => (
            <label key={key}>
              {index ? w('To ayah', 'آخری آیت') : w('From ayah', 'پہلی آیت')}
              <input
                type="number"
                min={index ? portion.from || 1 : 1}
                max="9999"
                value={portion[key] ?? ''}
                onChange={(e) => change(i, key, Number(e.target.value))}
              />
            </label>
          ))}
          <label>
            {w('Category', 'قسم')}
            <select value={portion.category || ''} onChange={(e) => change(i, 'category', e.target.value)}>
              <option value="">—</option>
              {categories.map((key) => (
                <option key={key} value={key}>
                  {l(key)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {w('Revision instructions', 'دہرائی کی ہدایت')}
            <input
              maxLength={300}
              value={portion.instruction || ''}
              onChange={(e) => change(i, 'instruction', e.target.value)}
            />
          </label>
          <button type="button" onClick={() => set({ weakPortions: list.filter((_, j) => i !== j) })}>
            <Trash2 />
            {w('Remove', 'ہٹائیں')}
          </button>
        </div>
      ))}
      <div className="pc-row">
        <button type="button" disabled={list.length >= 12} onClick={() => add({})}>
          <Plus />
          {w('Weak portion', 'کمزور حصہ')}
        </button>
        {!!previous?.length && (
          <button
            type="button"
            disabled={list.length + previous.length > 12}
            onClick={() => set({ weakPortions: [...list, ...previous] })}
          >
            {w('Reuse previous references', 'پچھلے حوالے استعمال کریں')}
          </button>
        )}
      </div>
    </div>
  );
}

export default function Exam({
  test,
  workspace,
  position,
  remaining,
  finish,
  exit,
  reload,
  focused,
  onFocusChange,
  soundOn,
  mute,
}) {
  const { w, l, phrase, date } = useWords();
  const confirm = useConfirm();
  const { data, set, status, busy, save, submit, dirty } = useDraft(test, workspace);
  const [more, expand] = useState(false);
  const [error, showError] = useState('');
  const [timer, showTimer] = useState(true);
  const [details, setDetails] = useState(false);
  const [locking, lock] = useState(false);
  const gate = useRef(false);
  const form = useRef();
  const heading = useRef();
  const marks = useRef();
  const student = workspace.student;
  const previous = workspace.history[0];
  const failed = data.result === 'fail';
  const disabled = busy || locking || status === 'conflict';
  useEffect(() => {
    heading.current?.focus();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);
  async function leave(discard) {
    if (gate.current) return;
    gate.current = true;
    try {
      if (discard && !(await confirm(w('Discard this draft?', 'مسودہ ختم کریں؟'), name(student)))) return;
      lock(true);
      if ((!dirty && !discard) || (await save(discard))) exit();
    } finally {
      gate.current = false;
      lock(false);
    }
  }
  async function publish(next) {
    if (gate.current || disabled || !form.current.reportValidity()) return;
    if (!data.result) return showError(w('Choose a result.', 'نتیجہ منتخب کریں۔'));
    if (
      data.weakPortions.some(
        (p) =>
          !(p.surah || p.page || p.category || p.instruction) ||
          (p.to && (!p.from || p.from > p.to)) ||
          (p.from && !p.surah && !p.page),
      )
    ) {
      return showError(
        w('Review the portion references and ayah ranges.', 'حصے اور آیات کا حوالہ درست کریں۔'),
      );
    }
    gate.current = true;
    showError('');
    try {
      if (
        !(await confirm(
          failed
            ? w('Confirm retest recommendation?', 'دوبارہ امتحان کی سفارش کریں؟')
            : w('Submit Para test result?', 'پارہ امتحان کا نتیجہ جمع کریں؟'),
          [
            [w('Student', 'طالب علم'), name(student)],
            [l('para'), String(test.paraNumber)],
            [w('Marks', 'نمبر'), score(data)],
            [w('Result', 'نتیجہ'), l(data.result)],
            ...(data.suggestedDate
              ? [[w('Suggested date', 'تجویز کردہ تاریخ'), date(data.suggestedDate)]]
              : []),
          ],
          w('Submit result', 'نتیجہ جمع کریں'),
        ))
      )
        return;
      const saved = await submit();
      if (saved) {
        if (!data.startedAt) cue();
        finish(saved, next);
      }
    } catch {
      if (!data.startedAt) cue(false);
      showError(
        w(
          'Save not confirmed. Your entries are still here. Retry to confirm.',
          'محفوظ ہونے کی تصدیق نہیں ہوئی۔ اندراج موجود ہے۔ دوبارہ کوشش کریں۔',
        ),
      );
    } finally {
      gate.current = false;
    }
  }
  function number(key, label, min, max, required = true) {
    return (
      <label>
        {label}
        <input
          ref={key === 'obtainedMarks' ? marks : undefined}
          required={required}
          type="number"
          inputMode="decimal"
          step={key === 'performanceRating' ? 1 : 'any'}
          min={min}
          max={max}
          value={data[key] ?? ''}
          onChange={(e) => set({ [key]: e.target.value === '' ? undefined : Number(e.target.value) })}
        />
      </label>
    );
  }
  const text = (key, label, max = 1000) => (
    <label>
      {label}
      <textarea
        rows="2"
        maxLength={max}
        value={data[key] || ''}
        onChange={(e) => set({ [key]: e.target.value })}
      />
    </label>
  );
  return (
    <form
      ref={form}
      className="pc-exam pc-enter"
      onSubmit={(e) => e.preventDefault()}
      onKeyDown={(event) => {
        if (focused && event.key === 'Escape' && !gate.current && !window.Swal?.isVisible?.())
          onFocusChange(false);
      }}
    >
      <div className="pc-between pc-exam-tools">
        <button
          type="button"
          className="pc-leave"
          aria-label={l('queue')}
          disabled={busy || locking}
          onClick={async () => {
            if (status !== 'conflict') return leave(false);
            if (
              await confirm(w('Leave without saving local changes?', 'تبدیلیاں محفوظ کیے بغیر واپس جائیں؟'))
            )
              exit();
          }}
        >
          <ArrowRight className="pc-back" />
          <span>{l('queue')}</span>
        </button>
        <small className="pc-position">
          {w('Student', 'طالب علم')} {position} · {remaining} {w('remaining', 'باقی')}
        </small>
        {soundOn && (
          <button type="button" className="pc-mute" aria-label={w('Quiet mode', 'خاموشی')} onClick={mute}>
            <VolumeX />
          </button>
        )}
        <button
          type="button"
          className="pc-focus-toggle"
          aria-pressed={!!focused}
          onClick={() => onFocusChange(!focused)}
        >
          {focused ? <Minimize /> : <Maximize />}
          {focused ? w('Exit focus', 'فوکس ختم کریں') : w('Focus mode', 'فوکس موڈ')}
        </button>
        {focused && (
          <button
            type="button"
            className="pc-jump"
            onClick={() => {
              marks.current.focus({ preventScroll: true });
              marks.current.scrollIntoView({ block: 'center', behavior: 'instant' });
            }}
          >
            {w('Marks', 'نمبر')}
          </button>
        )}
        <span className={'pc-sync ' + status} role="status">
          <Cloud />
          {l(status)}
        </span>
        {status === 'conflict' && (
          <button
            type="button"
            onClick={async () => {
              if (
                await confirm(
                  w(
                    'Replace local changes with the saved draft?',
                    'موجودہ تبدیلیوں کی جگہ محفوظ مسودہ کھولیں؟',
                  ),
                )
              )
                reload();
            }}
          >
            {w('Reload', 'دوبارہ کھولیں')}
          </button>
        )}
      </div>
      <div className="pc-scroll pc-stack" role="region" aria-label={name(student)} tabIndex={0}>
        <section className="pc-card pc-person">
          <div className="pc-identity">
            <h2 ref={heading} tabIndex="-1">
              <bdi>{name(student)}</bdi>
              <span className="pc-tag pass">
                {l('para')} {test.paraNumber}
              </span>
            </h2>
            {timer && <TimerBar data={data} set={set} />}
          </div>
          <div className="pc-between pc-subline">
            <small>
              <bdi dir="ltr">{student.admissionNumber}</bdi> · {l(test.attemptNumber > 1 ? 'retest' : 'exam')}{' '}
              {test.attemptNumber}
            </small>
            <button
              className="pc-link"
              type="button"
              aria-expanded={details}
              aria-controls="pc-info"
              onClick={() => setDetails(!details)}
            >
              {w('Details', 'تفصیل')} <ChevronDown />
            </button>
          </div>
          <div id="pc-info" hidden={!details}>
            <div className="pc-between pc-enter">
              <div>
                <small>
                  {l('teacher')} · <bdi>{student.assignedTeacher?.name || '—'}</bdi>　{l('examiner')} ·{' '}
                  <bdi>{test.examiner?.name || '—'}</bdi>
                </small>
                <small>
                  <bdi>
                    {[test.className || student.currentClass?.name, student.currentClass?.academicYear]
                      .filter(Boolean)
                      .join(' · ')}
                  </bdi>{' '}
                  <bdi>{date(workspace.examDate)}</bdi> <bdi dir="ltr">{workspace.time}</bdi>
                </small>
                <small>
                  <bdi dir="ltr">{workspace.passed}/30</bdi> · {l('progress')} · {w('Student', 'طالب علم')}{' '}
                  {position} · {remaining} {w('remaining', 'باقی')}
                </small>
              </div>
              <button type="button" onClick={() => showTimer(!timer)}>
                {timer ? w('Hide timer', 'گھڑی چھپائیں') : w('Show timer', 'گھڑی دکھائیں')}
              </button>
            </div>
          </div>
        </section>
        {previous && (
          <details className="pc-card">
            <summary>
              {w('Previous attempt', 'پچھلی کوشش')} · {l(previous.result)} · {score(previous)}
            </summary>
            <Attempt test={previous} />
          </details>
        )}
        <fieldset disabled={disabled} className="pc-exam-grid">
          <div className="pc-stack">
            <section className="pc-card pc-marking">
              <div className="pc-between">
                <h3>
                  {w('Mistakes', 'غلطیاں')}{' '}
                  <span className="pc-total" aria-live="polite">
                    {total(data.counts)}
                  </span>
                </h3>
                <div className="pc-row">
                  <button
                    type="button"
                    title={w('Undo', 'واپس')}
                    disabled={!data.undo?.length}
                    onClick={() => set(undo)}
                  >
                    <Undo2 />
                    {w('Undo', 'واپس')}
                  </button>
                  <button
                    type="button"
                    disabled={!total(data.counts)}
                    onClick={async () => {
                      if (await confirm(w('Reset all mistake counters?', 'تمام غلطیاں صفر کریں؟')))
                        set({ counts: zero(), undo: [] });
                    }}
                  >
                    <RefreshCw />
                    {w('Reset', 'صفر کریں')}
                  </button>
                </div>
              </div>
              {categories.map((key, i) => {
                const Icon = icons[i];
                const step = (delta) => (
                  <button
                    type="button"
                    className={delta === 1 ? 'pc-add' : ''}
                    aria-label={l(key) + (delta === 1 ? ' +' : ' −')}
                    disabled={delta === 1 ? data.counts[key] >= 9999 : !data.counts[key]}
                    onKeyDown={(e) => {
                      if (e.repeat) e.preventDefault();
                    }}
                    onClick={() => set((value) => counter(value, key, delta))}
                  >
                    {delta === 1 ? <Plus /> : <Minus />}
                  </button>
                );
                return (
                  <div className="pc-counter" key={key}>
                    <b>
                      <Icon />
                      {l(key)}
                    </b>
                    <div dir="ltr">
                      {step(-1)}
                      <output aria-label={l(key)}>
                        <span key={data.counts[key]}>{data.counts[key]}</span>
                      </output>
                      {step(1)}
                    </div>
                  </div>
                );
              })}
            </section>
            <section className="pc-card pc-stack">
              <h3>{w('Quick remarks', 'فوری تبصرے')}</h3>
              <div className="pc-row">
                {remarks
                  .filter((key, i) => more || i < 5 || data.quickRemarks.includes(key))
                  .map((key) => {
                    const selected = data.quickRemarks.includes(key);
                    return (
                      <button
                        type="button"
                        className="pc-chip"
                        aria-pressed={selected}
                        key={key}
                        onClick={() =>
                          set({
                            quickRemarks: selected
                              ? data.quickRemarks.filter((x) => x !== key)
                              : [...data.quickRemarks, key],
                          })
                        }
                      >
                        {selected && <Check />}
                        {phrase(key)}
                      </button>
                    );
                  })}
                <button type="button" aria-expanded={more} onClick={() => expand(!more)}>
                  <ChevronDown />
                  {more ? w('Less', 'کم') : w('More', 'مزید')}
                </button>
              </div>
              {text('remarks', w('Custom remarks', 'اضافی تبصرہ'))}
            </section>
          </div>
          <section className="pc-card pc-stack">
            <div className="pc-between">
              <h3>{w('Assessment', 'جائزہ')}</h3>
              <b dir="ltr">{score(data)}</b>
            </div>
            <div className="pc-fields">
              {number('totalMarks', w('Total marks', 'کل نمبر'), 1, 1000)}
              {number('obtainedMarks', w('Marks awarded', 'حاصل کردہ نمبر'), 0, data.totalMarks)}
            </div>
            <div className="pc-fields">
              {['pass', 'fail'].map((k) => (
                <button
                  type="button"
                  key={k}
                  className="pc-choice"
                  aria-pressed={data.result === k}
                  onClick={() =>
                    set({
                      result: k,
                      ...(k === 'pass' ? { suggestedDate: undefined, retestReason: undefined } : {}),
                    })
                  }
                >
                  {data.result === k && <Check />}
                  {l(k)}
                </button>
              ))}
            </div>
            {failed && (
              <div className="pc-stack pc-enter">
                {text('retestReason', w('Reason for retest', 'دوبارہ امتحان کی وجہ'), 300)}
                <label>
                  {w('Suggested date', 'تجویز کردہ تاریخ')}
                  <input
                    type="date"
                    min={localDay()}
                    value={data.suggestedDate || ''}
                    onChange={(e) => set({ suggestedDate: e.target.value })}
                  />
                </label>
                <small>
                  {w(
                    'An administrator confirms the date and assigns the examiner.',
                    'منتظم تاریخ کی تصدیق اور ممتحن مقرر کرے گا۔',
                  )}
                </small>
              </div>
            )}
            {text('nextRecommendation', w('Revision guidance', 'دہرائی کی ہدایت'), 500)}
            <Portions data={data} set={set} history={workspace.history} />
            <details>
              <summary>
                {w('Rating and mistake notes', 'درجہ اور غلطیوں کی تفصیل')} · {data.performanceRating}/5
              </summary>
              {number('performanceRating', w('Rating', 'درجہ'), 1, 5)}
              {text('mistakes', w('Mistake notes', 'غلطیوں کی تفصیل'))}
            </details>
            <button type="button" className="pc-link" onClick={() => leave(true)}>
              <Trash2 />
              {w('Discard draft', 'مسودہ ختم کریں')}
            </button>
          </section>
        </fieldset>
      </div>
      <div className="pc-actions pc-card" aria-busy={busy}>
        {error && (
          <span className="pc-error" role="alert">
            {error}
          </span>
        )}
        <button type="button" disabled={disabled || status === 'saving'} onClick={() => save(false, true)}>
          <Save />
          {w('Save draft', 'مسودہ محفوظ کریں')}
        </button>
        <button type="button" disabled={disabled} onClick={() => publish(false)}>
          {w('Save & return', 'محفوظ کریں اور واپس جائیں')}
        </button>
        <button type="button" className="pc-primary" disabled={disabled} onClick={() => publish(true)}>
          {busy ? w('Saving…', 'محفوظ ہو رہا ہے…') : w('Save & next student', 'محفوظ کریں اور اگلا طالب علم')}
          <ArrowRight className="pc-next" />
        </button>
      </div>
    </form>
  );
}
