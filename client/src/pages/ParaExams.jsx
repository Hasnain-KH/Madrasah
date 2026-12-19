import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpenCheck,
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  FileText,
  Moon,
  Plus,
  Printer,
  RefreshCw,
  Settings2,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import * as api from '../api/client.js';
import notify from '../utils/feedback.js';
import { filterRows, id, loadCenter, name, sequence, useWords } from './para/core.js';
import { usePreferences } from './para/feedback.js';
import { Filters, Metrics, StudentLine } from './para/Queue.jsx';
import Schedule from './para/Schedule.jsx';
import Exam from './para/Exam.jsx';
import { Progress, Report } from './para/History.jsx';
import './para/center.css';
import './para/surface.css';
import './para/report.css';

const icons = { queue: ClipboardList, assignments: CalendarPlus, progress: BookOpenCheck, reports: FileText };
const empty = { tests: [], students: [], completions: [], examiners: [] };

export default function ParaExams() {
  const { user, role } = useAuth();
  return <Center key={user?._id || user?.id || role} role={role} />;
}
function Center({ role }) {
  const admin = role === 'admin';
  const parent = role === 'parent';
  const { w, l, t } = useWords();
  const [prefs, prefer] = usePreferences();
  const [data, store] = useState(empty);
  const [tab, switchTo] = useState(parent ? 'progress' : 'queue');
  const [filters, filter] = useState({});
  const [selected, select] = useState([]);
  const [page, turn] = useState(0);
  const [focus, show] = useState(null);
  const [editor, edit] = useState(null);
  const [focused, setFocused] = useState(false);
  const [action, manage] = useState(null);
  const [report, print] = useState(null);
  const [loading, load] = useState(true);
  const [error, fail] = useState(false);
  const [inQueue, onlyMine] = useState(true);
  const [options, toggle] = useState(false);
  const [saved, receipt] = useState(false);
  const [opening, starting] = useState(false);
  const request = useRef();
  const sequenceId = useRef(0);
  const pending = useRef(false);
  const details = tab === 'progress' || tab === 'reports';
  async function refresh() {
    request.current?.abort();
    const c = new AbortController();
    request.current = c;
    fail(false);
    load(true);
    try {
      const next = await loadCenter(c.signal, details);
      if (!c.signal.aborted) {
        store(next);
        return next;
      }
    } catch {
      if (!c.signal.aborted) fail(true);
    } finally {
      if (!c.signal.aborted) load(false);
    }
  }
  useEffect(() => {
    refresh();
    return () => request.current?.abort();
  }, [details]);
  const { tests, students, completions, examiners, examinerId, school } = data;
  const roster = useMemo(() => new Map(students.map((s) => [s._id, s])), [students]);
  const perCompletion = useMemo(() => {
    const map = new Map();
    for (const item of tests) {
      const list = map.get(item.paraCompletion) || [];
      list.push(item);
      map.set(item.paraCompletion, list);
    }
    return map;
  }, [tests]);
  const records = useMemo(
    () =>
      completions
        .map((c) => ({
          ...c,
          student: roster.get(c.student),
          examiner: perCompletion.get(c._id)?.find((x) => x._id === c.latestTest)?.examiner,
        }))
        .filter((c) => c.student)
        .sort((a, b) => b.completionDate.localeCompare(a.completionDate)),
    [completions, roster, perCompletion],
  );
  const assignments = tab === 'assignments';
  const canStart = (row) =>
    role === 'teacher' && examinerId && id(row.examiner) === examinerId && row.status === 'scheduled';
  const mine = examinerId && inQueue && tab === 'queue';
  const source = assignments ? records : mine ? tests.filter(canStart) : tests;
  const rows = filterRows(source, filters).sort((a, b) => {
    if (assignments) return 0;
    if (a.status === b.status) return a.status === 'scheduled' ? sequence(a, b) : sequence(b, a);
    return a.status === 'scheduled' ? -1 : b.status === 'scheduled' ? 1 : 0;
  });
  const queue = rows.filter(canStart);
  const chunk = rows.slice(page * 12, page * 12 + 12);
  const targets = records.filter((row) => selected.includes(row._id));
  const student = roster.get(focus?.student) || students[0];
  const history = tests.filter((test) => id(test.student) === id(student));
  const completionsForStudent = records.filter((row) => id(row.student) === id(student));
  function changeTab(next) {
    switchTo(next);
    filter({});
    turn(0);
    select([]);
    manage(null);
    print(null);
  }
  async function start(test, position = 1) {
    if (pending.current) return;
    pending.current = true;
    starting(true);
    try {
      const workspace = await api.get('/para/tests/' + test._id + '/workspace');
      edit({ test, workspace, key: ++sequenceId.current, position });
    } catch {
      notify.error(w('Could not open test. Refresh the queue.', 'امتحان نہیں کھلا۔ فہرست تازہ کریں۔'));
    } finally {
      pending.current = false;
      starting(false);
    }
  }
  async function finish(result, next) {
    const position = editor.position;
    edit(null);
    receipt(true);
    turn(0);
    const updated = await refresh();
    if (next && updated) {
      const eligible = filterRows(updated.tests, filters)
        .filter((row) => row.status === 'scheduled' && id(row.examiner) === updated.examinerId)
        .sort(sequence);
      const nextTest = eligible.find((x) => id(x.student) !== id(result.student)) || eligible[0];
      if (nextTest) return start(nextTest, position + 1);
    }
    setFocused(false);
  }
  useEffect(() => {
    if (saved) {
      const handle = setTimeout(() => receipt(false), 3500);
      return () => clearTimeout(handle);
    }
  }, [saved]);
  const individual = (test) => print({ tests: [test] });
  const openAction = (mode, items) => {
    manage({ mode, items });
    window.scrollTo({ top: 0, behavior: 'instant' });
  };
  const tabs = parent ? ['progress', 'queue', 'reports'] : ['queue', 'assignments', 'progress', 'reports'];
  return (
    <div className={'pc' + (prefs.dark ? ' night' : '') + (editor && focused ? ' pc-focus' : '')} aria-busy={loading || opening}>
      <header className="pc-between pc-top">
        <div className="pc-row">
          <span className="pc-logo">
            <BookOpenCheck />
          </span>
          <div>
            <small>{w('Quran memorisation', 'حفظِ قرآن')}</small>
            <h1>{t('paraExams')}</h1>
          </div>
        </div>
        <div className="pc-row">
          {!editor && !parent && !action && !report && (
            <button className="pc-primary" onClick={() => openAction('record', [])}>
              <Plus />
              {t('paraCompletion')}
            </button>
          )}
          <button
            aria-label={w('Sound settings', 'آواز کی ترتیبات')}
            aria-expanded={options}
            onClick={() => toggle(!options)}
          >
            {prefs.sound ? <Volume2 /> : <VolumeX />}
            <Settings2 />
          </button>
          <button
            aria-label={w('Change theme', 'رنگ تبدیل کریں')}
            onClick={() => prefer({ dark: !prefs.dark })}
          >
            {prefs.dark ? <Sun /> : <Moon />}
          </button>
        </div>
      </header>
      {options && (
        <section className="pc-card pc-between pc-enter">
          <label className="pc-row">
            <input
              type="checkbox"
              checked={!!prefs.sound}
              onChange={(e) => prefer({ sound: e.target.checked })}
            />
            {w('Sound effects', 'صوتی تاثرات')}
          </label>
          {admin && (
            <label className="pc-row">
              <input
                type="checkbox"
                disabled={!prefs.sound}
                checked={!!prefs.warning}
                onChange={(e) => prefer({ warning: e.target.checked })}
              />
              {w('Alert for partial assignments', 'جزوی تقرری پر صوتی اطلاع')}
            </label>
          )}
          <label>
            {w('Volume', 'آواز')}
            <input
              type="range"
              min="0"
              max="100"
              value={prefs.volume ?? 35}
              onChange={(e) => prefer({ volume: Number(e.target.value) })}
            />
          </label>
          <button onClick={() => prefer({ sound: false })}>
            <VolumeX />
            {w('Quiet mode', 'خاموشی')}
          </button>
        </section>
      )}
      {saved && (
        <span className="pc-success" role="status">
          <CheckCircle2 />
          {w('Result saved', 'نتیجہ محفوظ ہو گیا')}
        </span>
      )}
      {editor ? (
        <Exam
          key={editor.key}
          {...editor}
          focused={focused}
          onFocusChange={(value) => {
            toggle(false);
            setFocused(value);
          }}
          soundOn={!!prefs.sound}
          mute={() => prefer({sound:false})}
          remaining={Math.max(queue.length - 1, 0)}
          finish={finish}
          reload={() => start(editor.test, editor.position)}
          exit={() => {
            setFocused(false);
            edit(null);
            refresh();
          }}
        />
      ) : action ? (
        <Schedule
          {...{ students, examiners, tests, refresh }}
          rows={action.items}
          mode={action.mode}
          close={() => {
            manage(null);
            select([]);
          }}
        />
      ) : report ? (
        <Report {...report} school={school} close={() => print(null)} />
      ) : (
        <>
          {!parent && (
            <Metrics
              tests={examinerId && inQueue ? tests.filter((x) => id(x.examiner) === examinerId) : tests}
              pending={
                tests.filter(
                  (x) =>
                    x.result === 'fail' &&
                    (!examinerId || !inQueue || id(x.examiner) === examinerId) &&
                    !perCompletion
                      .get(x.paraCompletion)
                      ?.some((n) => n.attemptNumber > x.attemptNumber && n.status === 'completed'),
                ).length
              }
            />
          )}
          <nav className="pc-tabs" aria-label={t('paraExams')}>
            {tabs.map((key) => {
              const Icon = icons[key];
              return (
                <button key={key} aria-pressed={tab === key} onClick={() => changeTab(key)}>
                  <Icon />
                  {parent && key === 'queue' ? w('Tests', 'امتحانات') : l(key)}
                </button>
              );
            })}
            <button aria-label={w('Refresh', 'تازہ کریں')} onClick={refresh} disabled={loading}>
              <RefreshCw />
            </button>
          </nav>
          {error ? (
            <div className="pc-error" role="alert">
              {w('Unable to refresh.', 'تازہ معلومات دستیاب نہیں۔')}{' '}
              <button onClick={refresh}>{w('Retry', 'دوبارہ کوشش')}</button>
            </div>
          ) : loading ? (
            <div className="pc-loading" role="status">
              {t('loading')}
            </div>
          ) : tab === 'progress' ? (
            <div key={tab} className="pc-stack pc-enter">
              <label>
                {w('Student', 'طالب علم')}
                <select value={id(student) || ''} onChange={(e) => show({ student: e.target.value })}>
                  {students.map((s) => (
                    <option key={s._id} value={s._id}>
                      {name(s)} · {s.admissionNumber}
                    </option>
                  ))}
                </select>
              </label>
              {student ? (
                <Progress
                  key={id(student)}
                  student={student}
                  tests={history}
                  completions={completionsForStudent}
                  initial={focus?.para}
                  individual={individual}
                  openReport={() => print({ tests: history, student, completions: completionsForStudent })}
                />
              ) : (
                <p>{t('noRecords')}</p>
              )}
            </div>
          ) : (
            <section key={tab} className="pc-card pc-stack pc-enter">
              <div className="pc-between">
                <h2>
                  {l(tab)} <span className="pc-total">{rows.length}</span>
                </h2>
                {examinerId && tab === 'queue' && (
                  <label className="pc-row">
                    <input
                      type="checkbox"
                      checked={inQueue}
                      onChange={(e) => {
                        onlyMine(e.target.checked);
                        turn(0);
                        filter({});
                      }}
                    />
                    {w('My scheduled tests', 'میرے مقررہ امتحانات')}
                  </label>
                )}
                {assignments && admin && (
                  <div className="pc-row">
                    <button
                      onClick={() =>
                        select(
                          selected.length
                            ? []
                            : rows
                                .filter((r) => r.status !== 'scheduled')
                                .slice(0, 50)
                                .map((x) => x._id),
                        )
                      }
                    >
                      {selected.length
                        ? w('Clear selection', 'انتخاب ختم کریں')
                        : w('Select eligible (up to 50)', 'اہل منتخب کریں (۵۰ تک)')}
                    </button>
                    <button
                      className="pc-primary"
                      disabled={!targets.length}
                      onClick={() => openAction('assign', targets)}
                    >
                      {w('Assign examiner', 'ممتحن مقرر کریں')} · {selected.length}
                    </button>
                  </div>
                )}
                {tab === 'reports' && (
                  <button
                    className="pc-primary"
                    disabled={!rows.length}
                    onClick={() => print({ tests: rows })}
                  >
                    <Printer />
                    {w('Preview report', 'رپورٹ دیکھیں')}
                  </button>
                )}
              </div>
              <Filters
                rows={source}
                filters={filters}
                change={(patch) => {
                  filter(patch ? { ...filters, ...patch } : {});
                  turn(0);
                  select([]);
                }}
                states={
                  assignments
                    ? ['pending_exam', 'scheduled', 'passed', 'failed']
                    : ['scheduled', 'draft', 'completed', 'pass', 'fail', 'cancelled']
                }
              />
              {!rows.length && (
                <div className="pc-empty">
                  <ClipboardList />
                  {t('noRecords')}
                </div>
              )}
              <div>
                {chunk.map((row) => {
                  const previous = perCompletion
                    .get(assignments ? row._id : row.paraCompletion)
                    ?.filter(
                      (item) =>
                        item.status === 'completed' &&
                        (assignments || item.attemptNumber < row.attemptNumber),
                    )
                    .sort((a, b) => b.attemptNumber - a.attemptNumber)[0];
                  return (
                    <StudentLine
                      key={row._id}
                      {...{ row, previous, admin }}
                      mode={tab}
                      selected={selected.includes(row._id)}
                      toggle={() =>
                        select(
                          selected.includes(row._id)
                            ? selected.filter((x) => x !== row._id)
                            : [...selected, row._id].slice(0, 50),
                        )
                      }
                      open={() => start(row)}
                      manage={openAction}
                      canStart={tab === 'queue' && canStart(row)}
                      history={
                        tab === 'reports'
                          ? () => individual(row)
                          : roster.has(id(row.student))
                            ? () => {
                                show({ student: id(row.student), para: row.paraNumber });
                                changeTab('progress');
                              }
                            : null
                      }
                    />
                  );
                })}
              </div>
              {rows.length > 12 && (
                <div className="pc-between">
                  <button disabled={!page} onClick={() => turn(page - 1)}>
                    <ChevronLeft className="flip-x" />
                    {w('Previous', 'پچھلا')}
                  </button>
                  {page + 1} / {Math.ceil(rows.length / 12)}
                  <button disabled={(page + 1) * 12 >= rows.length} onClick={() => turn(page + 1)}>
                    {w('Next', 'اگلا')}
                    <ChevronRight className="flip-x" />
                  </button>
                </div>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
