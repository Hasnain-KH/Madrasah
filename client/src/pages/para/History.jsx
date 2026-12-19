import { useState } from 'react';
import {
  BookOpenCheck,
  CalendarDays,
  Check,
  Clock3,
  FileText,
  Minus,
  Printer,
  RefreshCw,
} from 'lucide-react';
import {
  categories,
  clock,
  id,
  name,
  sequence,
  compatibleAttempts,
  mistakeTotal,
  categoryCount,
  percent,
  localDay,
  tracker,
  useWords,
} from './core.js';

function Breakdown({ test, previous }) {
  const { w, l } = useWords();
  const old = compatibleAttempts(test, previous) ? previous : null;
  const marks = (t) => t.obtainedMarks + '/' + t.totalMarks;
  const points = old
    ? Number(((100 * (test.obtainedMarks - old.obtainedMarks)) / test.totalMarks).toFixed(1))
    : 0;
  function countRow(key) {
    const read = (t) => (key ? categoryCount(t, key) : mistakeTotal(t));
    const current = read(test),
      prior = old && read(old);
    const difference = prior != null && current != null ? prior - current : null;
    return (
      <tr key={key || 'total'}>
        <th scope="row">{key ? l(key) : w('Total mistakes', 'کل غلطیاں')}</th>
        {old && <td>{prior ?? '—'}</td>}
        <td>{current ?? '—'}</td>
        {old && (
          <td className={difference > 0 ? 'pc-better' : difference < 0 ? 'pc-more' : ''}>
            {difference == null ? (
              '—'
            ) : difference === 0 ? (
              w('Same', 'برابر')
            ) : (
              <>
                {Math.abs(difference)} {difference > 0 ? w('fewer', 'کم') : w('more', 'زیادہ')}
              </>
            )}
          </td>
        )}
      </tr>
    );
  }
  return (
    <section className="pc-chart">
      <h3>{old ? w('Attempt comparison', 'کوششوں کا موازنہ') : w('Mistake breakdown', 'غلطیوں کی تفصیل')}</h3>
      {old && (
        <p className="pc-points">
          {w('Change', 'فرق')}{' '}
          <bdi dir="ltr">
            {points > 0 ? '+' : ''}
            {points}
          </bdi>{' '}
          {w('percentage points', 'فیصدی پوائنٹس')}
        </p>
      )}
      <table className={'pc-table' + (old ? ' pc-compare' : '')}>
        <thead>
          <tr>
            <th scope="col">{w('Measure', 'تفصیل')}</th>
            {old && (
              <th scope="col">
                {w('Previous', 'پچھلی')} · {old.attemptNumber}
              </th>
            )}
            <th scope="col">
              {old ? (
                <>
                  {w('Current', 'موجودہ')} · {test.attemptNumber}
                </>
              ) : (
                w('Count', 'تعداد')
              )}
            </th>
            {old && <th scope="col">{w('Change', 'فرق')}</th>}
          </tr>
        </thead>
        <tbody>
          {old && (
            <>
              <tr>
                <th scope="row">{w('Marks', 'نمبر')}</th>
                <td dir="ltr">{marks(old)}</td>
                <td dir="ltr">{marks(test)}</td>
                <td dir="ltr">
                  {Number((test.obtainedMarks - old.obtainedMarks).toFixed(2)) > 0 ? '+' : ''}
                  {Number((test.obtainedMarks - old.obtainedMarks).toFixed(2))}
                </td>
              </tr>
              <tr>
                <th scope="row">{w('Percentage', 'فیصد')}</th>
                <td dir="ltr">{percent(old)}%</td>
                <td dir="ltr">{percent(test)}%</td>
                <td dir="ltr">
                  {points > 0 ? '+' : ''}
                  {points}
                </td>
              </tr>
              <tr>
                <th scope="row">{w('Result', 'نتیجہ')}</th>
                <td>{old.result ? l(old.result) : '—'}</td>
                <td>{test.result ? l(test.result) : '—'}</td>
                <td>—</td>
              </tr>
              {old.durationMs > 0 && test.durationMs > 0 && (
                <tr>
                  <th scope="row">{w('Duration', 'دورانیہ')}</th>
                  <td dir="ltr">{clock(old.durationMs)}</td>
                  <td dir="ltr">{clock(test.durationMs)}</td>
                  <td>—</td>
                </tr>
              )}
            </>
          )}
          {categories.map(countRow)}
        </tbody>
        <tfoot>{countRow(null)}</tfoot>
      </table>
      {(mistakeTotal(test) === null || (old && mistakeTotal(old) === null)) && (
        <small>{w('Data unavailable', 'معلومات دستیاب نہیں')} · —</small>
      )}
    </section>
  );
}

function Notes({ test }) {
  const { w, l, phrase, date } = useWords();
  const notes = [
    [w('Examiner remarks', 'ممتحن کے تاثرات'), test.remarks],
    [w('Mistake notes', 'غلطیوں کے نوٹس'), test.mistakes],
    [w('Revision guidance', 'دہرائی کی ہدایت'), test.nextRecommendation],
    [w('Reason for retest', 'دوبارہ امتحان کی وجہ'), test.retestReason],
  ];
  return (
    <div className="pc-notes">
      {test.quickRemarks?.length > 0 && <p>{test.quickRemarks.map(phrase).join(' · ')}</p>}
      {notes.map(
        ([title, body]) =>
          body && (
            <section key={title}>
              <h3>{title}</h3>
              <p dir="auto">{body}</p>
            </section>
          ),
      )}
      {test.weakPortions?.length > 0 && (
        <section>
          <h3>{w('Weak portions', 'مزید مشق کے مقامات')}</h3>
          {test.weakPortions.map((p, i) => (
            <p key={i}>
              {[
                p.category && l(p.category),
                p.surah,
                p.from && [p.from, p.to].filter(Boolean).join('–'),
                p.page,
                p.instruction,
              ]
                .filter(Boolean)
                .map((part, j) => (
                  <span key={j}>
                    {j > 0 ? ' · ' : ''}
                    <bdi>{part}</bdi>
                  </span>
                ))}
            </p>
          ))}
        </section>
      )}
      {test.suggestedDate && (
        <p>
          <b>{w('Suggested retest', 'دوبارہ امتحان کی مجوزہ تاریخ')}</b> ·{' '}
          <bdi>{date(test.suggestedDate)}</bdi>
        </p>
      )}
    </div>
  );
}

export function Attempt({ test, previous, print = false }) {
  const { w, l, date } = useWords();
  const student = test.student;
  const graded = Number.isFinite(test.obtainedMarks) && test.totalMarks > 0;
  return (
    <article className="pc-attempt">
      {print && (
        <header className="pc-report-identity">
          <div>
            <small>
              {w('Student', 'طالب علم')} · <bdi dir="ltr">{student.admissionNumber || '—'}</bdi>
            </small>
            <h2>
              <bdi>{name(student)}</bdi>
            </h2>
          </div>
          {test._id && (
            <div>
              <small>{w('Exam reference', 'امتحان کا حوالہ')}</small>
              <bdi dir="ltr">{test._id}</bdi>
            </div>
          )}
        </header>
      )}
      <div className="pc-between pc-attempt-title">
        <b>
          {l('para')} {test.paraNumber} · {l('attempt')} {test.attemptNumber ?? '—'}
        </b>
        <span className={'pc-tag ' + (test.result || test.status)}>{l(test.result || test.status)}</span>
      </div>
      <div className="pc-meta">
        {print && (
          <>
            <div>
              <small>{w('Class / group', 'جماعت / حلقہ')}</small>
              <bdi>{test.className || student.currentClass?.name || '—'}</bdi>
            </div>
            <div>
              <small>{l('teacher')}</small>
              <bdi>{student.assignedTeacher?.name || '—'}</bdi>
            </div>
          </>
        )}
        <div>
          <small>{l('examiner')}</small>
          <bdi>{test.examiner?.name || '—'}</bdi>
        </div>
        <div>
          <small>{w('Examination date', 'تاریخ امتحان')}</small>
          <bdi>{date(test.examDate)}</bdi> <bdi dir="ltr">{test.time}</bdi>
        </div>
      </div>
      {test.status === 'completed' && (
        <>
          <div className="pc-scores">
            <div>
              <small>{w('Marks', 'نمبر')}</small>
              <b dir="ltr">{graded ? test.obtainedMarks + '/' + test.totalMarks : '—'}</b>
            </div>
            <div>
              <small>{w('Percentage', 'فیصد')}</small>
              <b dir="ltr">{graded ? percent(test) + '%' : '—'}</b>
            </div>
            <div>
              <small>{w('Rating', 'درجہ')}</small>
              <b dir="ltr">{test.performanceRating ? test.performanceRating + '/5' : '—'}</b>
            </div>
            <div>
              <small>{w('Duration', 'دورانیہ')}</small>
              <b dir="ltr">{test.durationMs > 0 ? clock(test.durationMs) : '—'}</b>
            </div>
          </div>
          {test.counts || compatibleAttempts(test, previous) ? (
            <Breakdown test={test} previous={previous} />
          ) : (
            <p>
              {w('Total mistakes', 'کل غلطیاں')} · <span>{w('Data unavailable', 'معلومات دستیاب نہیں')}</span>
            </p>
          )}
          <Notes test={test} />
        </>
      )}
    </article>
  );
}

const glyph = { pass: Check, scheduled: CalendarDays, fail: RefreshCw, pending_exam: Clock3, none: Minus };
export function Progress({ student, tests, completions, openReport, initial, canRead = true, individual }) {
  const { l, w, date } = useWords();
  const [selected, select] = useState(initial);
  const { grid, passed } = tracker(tests, completions);
  const done = tests.filter((t) => t.status === 'completed').sort(sequence);
  const scheduled = tests.filter((t) => t.status === 'scheduled').sort(sequence);
  const retests = done.filter((t) => t.attemptNumber > 1).length;
  const active = grid.find((item) => item.number === selected);
  return (
    <section className="pc-card pc-stack">
      <div className="pc-between pc-progress-heading">
        <div>
          <small>
            <bdi dir="ltr">{student.admissionNumber}</bdi>{' '}
            {student.currentClass?.name && (
              <>
                · <bdi>{student.currentClass.name}</bdi>
              </>
            )}{' '}
            {student.assignedTeacher?.name && (
              <>
                · <bdi>{student.assignedTeacher.name}</bdi>
              </>
            )}
          </small>
          <h2>
            <bdi>{name(student)}</bdi>
          </h2>
        </div>
        {openReport && (
          <button onClick={openReport}>
            <FileText />
            {w('Student report', 'طالب علم کی رپورٹ')}
          </button>
        )}
      </div>
      {canRead && (
        <>
          <div className="pc-between">
            <h3>
              <bdi dir="ltr">
                {passed}/30 · {Math.round((100 * passed) / 30)}%
              </bdi>
            </h3>
            <span>
              {30 - passed} {w('remaining', 'باقی')} · {retests}{' '}
              {w(retests === 1 ? 'retest' : 'retests', retests === 1 ? 'دوبارہ امتحان' : 'دوبارہ امتحانات')}
            </span>
          </div>
          <progress max="30" value={passed} aria-label={l('progress')} />
          <small>
            {w('Last test', 'آخری امتحان')} · {date(done.at(-1)?.examDate)} {' / '}
            {w('Next scheduled', 'اگلا امتحان')} · {date(scheduled[0]?.examDate)}
          </small>
          <div className="pc-grid30">
            {grid.map((p) => {
              const Icon = glyph[p.state] || Minus;
              return (
                <button
                  key={p.number}
                  className={p.state}
                  aria-label={l('para') + ' ' + p.number + ' · ' + l(p.state)}
                  aria-pressed={p.number === selected}
                  disabled={!p.attempts.length && !openReport}
                  onClick={() => select(p.number)}
                >
                  <Icon />
                  {String(p.number).padStart(2, '0')}
                  {p.passed && p.state !== 'pass' && <Check />}
                </button>
              );
            })}
          </div>
          <div className="pc-row">
            {Object.entries(glyph).map(([key, Icon]) => (
              <small className={'pc-tag ' + key} key={key}>
                <Icon />
                {l(key)}
              </small>
            ))}
          </div>
        </>
      )}
      {openReport && (
        <div className="pc-stack">
          {active && (
            <div className="pc-between">
              <h3>
                {l('para')} {selected} · {l(active.state)}
              </h3>
              <button onClick={() => select(null)}>{w('All attempts', 'تمام کوششیں')}</button>
            </div>
          )}
          <Attempts tests={active ? active.attempts : tests} individual={individual} />
        </div>
      )}
    </section>
  );
}
export function Attempts({ tests, print, individual }) {
  const { l, w } = useWords();
  if (!tests.length) return <small>{w('No recorded attempts', 'کوئی امتحان درج نہیں')}</small>;
  return [...tests]
    .sort((a, b) => b.attemptNumber - a.attemptNumber || sequence(b, a))
    .map((test) => {
      const previous = tests
        .filter(
          (t) =>
            id(t.student) === id(test.student) &&
            id(t.paraCompletion) === id(test.paraCompletion) &&
            t.paraNumber === test.paraNumber &&
            t.status === 'completed' &&
            t.attemptNumber < test.attemptNumber,
        )
        .sort((a, b) => b.attemptNumber - a.attemptNumber)[0];
      return (
        <div className="pc-record" key={test._id}>
          <Attempt test={test} previous={previous} print={print} />
          {individual && (
            <button onClick={() => individual(test)}>
              <Printer />
              {w('Individual report', 'انفرادی رپورٹ')}
            </button>
          )}
        </div>
      );
    });
}
export function Report({ school, student, tests, completions, close }) {
  const { w, l, date } = useWords();
  const [logoFailed, setLogoFailed] = useState(false);
  return (
    <div className={'pc-report pc-card pc-stack' + (tests.length === 1 ? ' pc-single' : '')}>
      <div className="pc-between pc-screen">
        <button onClick={close}>{w('Back', 'واپس')}</button>
        <button
          className="pc-primary"
          onClick={async () => {
            await document.fonts?.ready;
            const logo = document.querySelector('.pc-brand img');
            if (logo) await logo.decode().catch(() => {});
            window.print();
          }}
        >
          <Printer />
          {w('Print / Save PDF', 'پرنٹ / پی ڈی ایف محفوظ کریں')}
        </button>
      </div>
      <header className="pc-brand">
        <div className="pc-row">
          {school?.logo?.startsWith('https://') && !logoFailed ? (
            <img
              src={school.logo}
              alt=""
              width="54"
              height="54"
              referrerPolicy="no-referrer"
              onError={() => setLogoFailed(true)}
            />
          ) : (
            <BookOpenCheck aria-hidden="true" />
          )}
          <div>
            {school?.name && (
              <strong>
                <bdi>{school.name}</bdi>
              </strong>
            )}
            <h2>{w('Para examination report', 'پارہ امتحان رپورٹ')}</h2>
          </div>
        </div>
        <small>
          {w('Generated', 'تاریخ اجرا')} · <bdi>{date(localDay())}</bdi> · {tests.length}{' '}
          {w(tests.length === 1 ? 'record' : 'records', 'ریکارڈ')}
        </small>
      </header>
      {student && <Progress student={student} tests={tests} completions={completions} />}
      <Attempts tests={tests} print />
      <div className="pc-sign">
        <div>{w('Examiner signature', 'ممتحن کے دستخط')}</div>
        <div>{w('Authorized signature', 'مجاز دستخط')}</div>
      </div>
    </div>
  );
}
