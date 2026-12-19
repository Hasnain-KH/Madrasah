import {
  CalendarDays,
  ClipboardCheck,
  Clock3,
  Search,
  SlidersHorizontal,
  BookOpenCheck,
  Play,
  History,
  CalendarClock,
  X,
} from 'lucide-react';
import { day, id, localDay, name, range, score, useWords } from './core.js';

export function Metrics({ tests, pending }) {
  const { w, l } = useWords();
  const today = localDay();
  const [start, end] = range('month');
  const active = tests.filter((test) => test.status === 'scheduled');
  const done = tests.filter((test) => test.status === 'completed');
  const passed = done.filter((test) => test.result === 'pass').length;
  const count = done.length + active.length;
  const percent = count ? Math.round((done.length / count) * 100) : 0;
  const cards = [
    [
      CalendarDays,
      w('Today’s tests', 'آج کے امتحانات'),
      active.filter((t) => day(t.examDate) === today).length,
    ],
    [Clock3, w('Pending tests', 'باقی امتحانات'), active.length],
    [ClipboardCheck, l('completed'), done.length],
    [BookOpenCheck, l('pass'), passed],
  ];
  return (
    <section className="pc-metrics">
      <div className="pc-cards">
        {cards.map(([Icon, label, value], i) => (
          <div key={label} className="pc-card" style={{ '--pc-i': i }}>
            <span className="pc-icon">
              <Icon />
            </span>
            <div>
              <small>{label}</small>
              <strong key={value}>{value}</strong>
            </div>
            {i === 2 && (
              <svg className="pc-ring" viewBox="0 0 40 40" aria-label={percent + '%'} role="img">
                <circle cx="20" cy="20" r="16" />
                <circle cx="20" cy="20" r="16" pathLength="100" strokeDasharray={percent + ' 100'} />
              </svg>
            )}
          </div>
        ))}
      </div>
      <div className="pc-strip">
        {[
          [w('Overdue', 'تاریخ گزر گئی'), active.filter((t) => day(t.examDate) < today).length],
          [w('Upcoming', 'آئندہ'), active.filter((t) => day(t.examDate) > today).length],
          [w('My drafts', 'میرے مسودے'), active.filter((t) => t.hasDraft).length],
          [l('fail'), pending],
          [
            w('Completed this month', 'اس ماہ مکمل'),
            done.filter(
              (t) => day(t.publishedAt || t.examDate) >= start && day(t.publishedAt || t.examDate) <= end,
            ).length,
          ],
        ].map(([text, value]) => (
          <span key={text}>
            {text} <b>{value}</b>
          </span>
        ))}
      </div>
    </section>
  );
}
export function Filters({ filters, change, rows, states }) {
  const { l, w } = useWords();
  const control = (key, title, options) => (
    <label>
      {title}
      <select value={filters[key] || ''} onChange={(e) => change({ [key]: e.target.value })}>
        <option value="">{w('All', 'تمام')}</option>
        {[...new Map(options.filter(([k]) => k)).entries()].map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <div className="pc-filters">
      <div className="pc-row">
        <label className="pc-search">
          <Search />
          <input
            type="search"
            placeholder={w('Student, ID, examiner or Para', 'طالب علم، نمبر، ممتحن یا پارہ')}
            aria-label={w('Search', 'تلاش')}
            value={filters.query || ''}
            onChange={(e) => change({ query: e.target.value })}
          />
        </label>
        <select
          aria-label={w('Dates', 'تاریخیں')}
          value={filters.when || 'all'}
          onChange={(e) => change({ when: e.target.value })}
        >
          {['all', 'today', 'tomorrow', 'week', 'month', 'range'].map((k) => (
            <option key={k} value={k}>
              {l(k)}
            </option>
          ))}
        </select>
        <button onClick={() => change({ advanced: !filters.advanced })} aria-expanded={!!filters.advanced}>
          <SlidersHorizontal />
          {w('Filters', 'فلٹر')}
        </button>
        {Object.values(filters).some(Boolean) && (
          <button onClick={() => change(null)}>
            <X />
            {w('Clear', 'صاف کریں')}
          </button>
        )}
      </div>
      {filters.when === 'range' && (
        <div className="pc-fields">
          {['from', 'to'].map((k, i) => (
            <label key={k}>
              {i ? w('To', 'تک') : w('From', 'سے')}
              <input type="date" value={filters[k] || ''} onChange={(e) => change({ [k]: e.target.value })} />
            </label>
          ))}
        </div>
      )}
      {filters.advanced && (
        <div className="pc-fields pc-enter">
          {control(
            'state',
            l('status'),
            states.map((k) => [k, l(k === 'failed' ? 'fail' : k)]),
          )}
          {control(
            'teacher',
            l('teacher'),
            rows.map((x) => [id(x.student?.assignedTeacher), x.student?.assignedTeacher?.name]),
          )}
          {control(
            'examiner',
            l('examiner'),
            rows.map((x) => [id(x.examiner), x.examiner?.name]),
          )}
          {control(
            'group',
            w('Class', 'جماعت'),
            rows.map((x) => Array(2).fill(x.student?.currentClass?.name || x.className)),
          )}
          {control(
            'student',
            w('Student', 'طالب علم'),
            rows.map((x) => [id(x.student), name(x.student) + ' · ' + x.student?.admissionNumber]),
          )}
          {control(
            'para',
            l('para'),
            Array.from({ length: 30 }, (_, i) => [i + 1, i + 1]),
          )}
        </div>
      )}
    </div>
  );
}

export function StudentLine({
  row,
  mode,
  selected,
  toggle,
  admin,
  canStart,
  open,
  manage,
  history,
  previous,
}) {
  const { l, w, date } = useWords();
  const s = row.student;
  const title = name(s);
  const completion = mode === 'assignments';
  const active = row.status === 'scheduled';
  const state = { failed: 'fail', passed: 'pass' }[row.status] || row.result || row.status;
  const photo = s?.photoUrl;
  return (
    <article className="pc-student">
      <div className="pc-who">
        {completion && admin && (
          <input
            type="checkbox"
            aria-label={title + ' ' + row.paraNumber}
            disabled={active}
            checked={selected}
            onChange={toggle}
          />
        )}
        {photo?.startsWith('https://') ? (
          <img src={photo} alt="" loading="lazy" referrerPolicy="no-referrer" />
        ) : (
          <span className="pc-avatar" aria-hidden="true">
            {s?.firstName?.[0]}
            {s?.lastName?.[0]}
          </span>
        )}
        <div>
          <b>
            <bdi>{title}</bdi>
          </b>
          <small>
            <bdi dir="ltr">{s?.admissionNumber}</bdi>
            {(row.className || s?.currentClass?.name) && (
              <>
                {' '}
                · <bdi>{row.className || s.currentClass.name}</bdi>
              </>
            )}
          </small>
        </div>
      </div>
      <div>
        <b>
          {l('para')} {row.paraNumber}
        </b>
        <small>
          {completion
            ? row.recordedBy?.name
            : l(row.attemptNumber > 1 ? 'retest' : 'exam') + ' · ' + row.attemptNumber}
        </small>
      </div>
      <div>
        <b>
          <bdi>{date(row.examDate || row.completionDate)}</bdi> <bdi dir="ltr">{row.time}</bdi>
        </b>
        <small>
          {l('teacher')} · <bdi>{s?.assignedTeacher?.name || '—'}</bdi>
        </small>
        {row.examiner && (
          <small>
            {l('examiner')} · <bdi>{row.examiner.name}</bdi>
          </small>
        )}
      </div>
      <div>
        <span className={'pc-tag ' + state}>{l(state)}</span>
        {row.result && <small dir="ltr">{score(row)}</small>}
        {previous && active && (
          <small>
            {w('Previous', 'پچھلا')} · {l(previous.result)} {score(previous)}
          </small>
        )}
        {previous?.suggestedDate && completion && (
          <small>
            {w('Suggested', 'تجویز')} · {date(previous.suggestedDate)}
          </small>
        )}
      </div>
      <div className="pc-row pc-end">
        {canStart && (
          <button className="pc-primary" onClick={open}>
            <Play />
            {row.hasDraft ? w('Resume test', 'جاری رکھیں') : w('Start test', 'امتحان شروع کریں')}
          </button>
        )}
        {admin && completion && !active && (
          <button onClick={() => manage('assign', [row])}>
            <CalendarDays />
            {row.latestTest ? l('retest') : w('Assign', 'مقرر کریں')}
          </button>
        )}
        {admin && active && !completion && (
          <>
            <button onClick={() => manage('move', [row])}>
              <CalendarClock />
              {w('Reschedule', 'تبدیل کریں')}
            </button>
            <button
              aria-label={w('Cancel test', 'امتحان منسوخ کریں')}
              onClick={() => manage('cancel', [row])}
            >
              <X />
            </button>
          </>
        )}
        {history && (
          <button
            onClick={history}
            aria-label={w('History for ', 'سابقہ ریکارڈ ') + title}
            title={w('History', 'سابقہ ریکارڈ')}
          >
            <History />
          </button>
        )}
      </div>
    </article>
  );
}
