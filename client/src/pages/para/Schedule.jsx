import { useRef, useState } from 'react';
import { CalendarDays, Check, ClipboardList, X } from 'lucide-react';
import * as api from '../../api/client.js';
import { id, localDay, name, useWords, day } from './core.js';
import { useConfirm, cue, unlock } from './feedback.js';
import notify from '../../utils/feedback.js';

export default function Schedule({ rows, examiners, students, tests, close, refresh, mode }) {
  const { l, w, t } = useWords();
  const confirm = useConfirm();
  const first = rows[0];
  const previous = tests.find((item) => item._id === first?.latestTest);
  const [plan, edit] = useState({
    examDate: day(first?.examDate || previous?.suggestedDate) || localDay(),
    examiner: '',
    time: first?.time || '',
    interval: 15,
  });
  const [preview, review] = useState(null);
  const [done, complete] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState(false);
  const guard = useRef(false);
  const [record, update] = useState({ completionDate: localDay(), paraNumber: 1, student: '', notes: '' });
  const change = (patch) => {
    review(null);
    edit({ ...plan, ...patch });
  };
  const isRecord = mode === 'record',
    moving = mode === 'move',
    cancel = mode === 'cancel';
  const title = isRecord
    ? t('paraCompletion')
    : moving
      ? w('Reschedule', 'وقت تبدیل کریں')
      : cancel
        ? w('Cancel test', 'امتحان منسوخ کریں')
        : rows.length === 1
          ? w('Assign examiner', 'ممتحن مقرر کریں')
          : w('Bulk assignment', 'اجتماعی تقرری');
  const action =
    !isRecord && !moving && !cancel && !preview ? w('Review schedule', 'شیڈول کا جائزہ لیں') : title;
  const send = async (e) => {
    e.preventDefault();
    if (guard.current) return;
    guard.current = true;
    setBusy(true);
    fail(false);
    unlock();
    try {
      const fields = {
        ...plan,
        time: plan.time || undefined,
        interval: plan.time ? Number(plan.interval) : undefined,
      };
      if (isRecord) {
        const completion = await api.post('/para/completions', record);
        if (!completion?._id) throw new Error('Completion not confirmed');
      } else if (moving || cancel) {
        if (
          !(await confirm(
            title,
            [name(first.student), l('para') + ' ' + first.paraNumber, fields.examDate, fields.time].join(
              ' · ',
            ),
          ))
        )
          return;
        const updated = await api.patch('/para/tests/' + first._id + '/schedule', {
          revision: first.revision || 0,
          action: mode,
          examDate: fields.examDate,
          time: fields.time,
        });
        if (updated?._id !== first._id || updated.status !== (cancel ? 'cancelled' : 'scheduled')) {
          throw new Error('Schedule not confirmed');
        }
      } else {
        const request = { ...fields, ids: rows.map((r) => r._id), preview: !preview };
        if (!preview) {
          review(await api.post('/para/bulk', request));
          return;
        }
        if (
          !(await confirm(
            title,
            examiners.find((x) => x._id === plan.examiner)?.name +
              ' · ' +
              plan.examDate +
              ' · ' +
              preview.rows.filter((r) => r.state === 'eligible').length,
          ))
        )
          return;
        const result = await api.post('/para/bulk', request);
        if (result?.preview !== false || !Array.isArray(result.rows)) {
          throw new Error('Assignment not confirmed');
        }
        complete(result);
        review(result);
        const saved = result.rows.filter((r) => r.state === 'saved').length;
        cue(saved === 0 ? false : saved === result.rows.length ? true : 'warning');
        if (saved) refresh();
        return;
      }
      cue();
      notify.success(w('Saved', 'محفوظ ہو گیا'));
      refresh();
      close();
    } catch {
      cue(false);
      fail(true);
    } finally {
      guard.current = false;
      setBusy(false);
    }
  };
  const count = (key) => preview?.rows.filter((r) => r.state === key).length || 0;
  return (
    <form className="pc-card pc-stack pc-enter" onSubmit={send}>
      <div className="pc-between">
        <h2>{title}</h2>
        <button type="button" disabled={busy} onClick={close}>
          <X />
          {w('Close', 'بند کریں')}
        </button>
      </div>
      {isRecord ? (
        <div className="pc-fields">
          <label>
            {w('Student', 'طالب علم')}
            <select
              required
              value={record.student}
              onChange={(e) => update({ ...record, student: e.target.value })}
            >
              <option value="">—</option>
              {students
                .filter((s) => s.isActive)
                .map((s) => (
                  <option key={s._id} value={s._id}>
                    {name(s)} · {s.admissionNumber}
                  </option>
                ))}
            </select>
          </label>
          <label>
            {l('para')}
            <input
              type="number"
              min="1"
              max="30"
              required
              value={record.paraNumber}
              onChange={(e) => update({ ...record, paraNumber: Number(e.target.value) })}
            />
          </label>
          <label>
            {w('Completion date', 'تاریخِ تکمیل')}
            <input
              required
              type="date"
              value={record.completionDate}
              onChange={(e) => update({ ...record, completionDate: e.target.value })}
            />
          </label>
          <label>
            {w('Notes', 'نوٹس')}
            <textarea
              maxLength={500}
              value={record.notes}
              onChange={(e) => update({ ...record, notes: e.target.value })}
            />
          </label>
        </div>
      ) : (
        <>
          {!cancel && (
            <fieldset className="pc-fields" disabled={!!done || busy}>
              {!moving && (
                <label>
                  {l('examiner')}
                  <select
                    required
                    value={plan.examiner}
                    onChange={(e) => change({ examiner: e.target.value })}
                  >
                    <option value="">—</option>
                    {examiners.map((x) => (
                      <option key={x._id} value={x._id}>
                        {x.name} ·{' '}
                        {tests.filter((t) => id(t.examiner) === x._id && t.status === 'scheduled').length}{' '}
                        {l('scheduled')}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                {l('date')}
                <input
                  type="date"
                  required
                  value={plan.examDate}
                  onChange={(e) => change({ examDate: e.target.value })}
                />
              </label>
              <label>
                {w('Time (optional)', 'وقت (اختیاری)')}
                <input type="time" value={plan.time} onChange={(e) => change({ time: e.target.value })} />
              </label>
              {plan.time && rows.length > 1 && (
                <label>
                  {w('Minutes between tests', 'امتحانات میں وقفہ (منٹ)')}
                  <input
                    type="number"
                    min="1"
                    max="180"
                    required
                    value={plan.interval}
                    onChange={(e) => change({ interval: e.target.value })}
                  />
                </label>
              )}
            </fieldset>
          )}
          {preview && (
            <p>
              {w('Already scheduled that day', 'اس دن پہلے سے مقرر')} · {preview.workload}
            </p>
          )}
          {rows.map((row, i) => (
            <div className="pc-between pc-line" key={row._id}>
              <b>
                {name(row.student)} · {row.student?.admissionNumber} · {l('para')} {row.paraNumber}
              </b>
              <span>
                {preview?.rows[i]?.time}{' '}
                {l(preview?.rows[i]?.state || (row.status === 'failed' ? 'fail' : row.status))}
              </span>
            </div>
          ))}
        </>
      )}
      {error && (
        <p role="alert" className="pc-error">
          {w(
            'Could not save. Check for an active draft, existing record or time conflict and retry.',
            'محفوظ نہیں ہوا۔ مسودہ، پہلے سے موجود ریکارڈ یا وقت کا ٹکراؤ دیکھیں اور دوبارہ کوشش کریں۔',
          )}
        </p>
      )}
      {done ? (
        <div className="pc-between" role="status">
          <b>
            {l('saved')} {count('saved')} · {w('Skipped', 'چھوڑ دیے')} {count('busy') + count('duplicate')} ·{' '}
            {l('failed')} {count('failed')}
          </b>
          <button className="pc-primary" type="button" onClick={close}>
            <Check />
            {w('Done', 'مکمل')}
          </button>
        </div>
      ) : (
        <button className="pc-primary" disabled={busy || (preview && !count('eligible'))}>
          {preview ? <ClipboardList /> : <CalendarDays />}
          {busy ? w('Please wait…', 'انتظار کریں…') : action}
        </button>
      )}
    </form>
  );
}
