import { useEffect, useState } from 'react';
import {
  CalendarDays, CheckCircle2, ClipboardCheck, Clock3, GraduationCap,
  Inbox, Pencil, Plus, Search, SlidersHorizontal, UserRound,
} from 'lucide-react';
import * as api from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../context/I18nContext.jsx';
import {
  Badge, Card, DataTable, ErrorState, Field, InlineNote, Modal, ModalFooter,
  PageHeader, StatCard, Tabs, Toolbar,
} from '../components/Ui.jsx';
import notify, { messageOf } from '../utils/feedback.js';

export default function ParaExams() {
  const { role, user } = useAuth();
  const { t } = useI18n();
  const isStaff = role === 'admin' || role === 'teacher';
  const examinerId = user?.profileRef ? String(user.profileRef) : null;
  const isAssignedExaminer = (row) =>
    Boolean(examinerId && String(row.examiner?._id || row.examiner) === examinerId);
  const [tab, setTab] = useState('tests');
  const [completions, setCompletions] = useState([]);
  const [tests, setTests] = useState([]);
  const [students, setStudents] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [filters, setFilters] = useState({ search: '', status: '' });
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [completionModal, setCompletionModal] = useState(false);
  const [scheduleModal, setScheduleModal] = useState(null);
  const [resultModal, setResultModal] = useState(null);
  const [savingCompletion, setSavingCompletion] = useState(false);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [savingResult, setSavingResult] = useState(false);

  const [completionForm, setCompletionForm] = useState({ student: '', paraNumber: 1, completionDate: new Date().toISOString().slice(0, 10), notes: '' });
  const [scheduleForm, setScheduleForm] = useState({ examiner: '', examDate: new Date().toISOString().slice(0, 10) });
  const [resultForm, setResultForm] = useState({ totalMarks: 100, obtainedMarks: '', mistakes: '', performanceRating: 4, result: 'pass', remarks: '', nextRecommendation: '' });

  const load = async () => {
    setError(null);
    setLoading(true);
    try {
      const [completionResponse, testResponse] = await Promise.all([
        api.get('/para/completions?limit=200'),
        api.get('/para/tests?limit=200'),
      ]);
      setCompletions(completionResponse.data || completionResponse);
      setTests(testResponse.data || testResponse);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, []);
  useEffect(() => {
    if (!isStaff) return;
    api.get('/students?limit=200').then((r) => setStudents(r.data || r)).catch(() => {});
    api.get('/teachers?limit=200').then((r) => setTeachers((r.data || r).filter((item) => item.isExaminer))).catch(() => {});
  }, [isStaff]);

  const recordCompletion = async (event) => {
    event.preventDefault();
    if (savingCompletion) return;
    setSavingCompletion(true);
    try {
      await api.post('/para/completions', completionForm);
      notify.success(t('completionRecorded'));
      setCompletionModal(false);
      load();
    } catch (err) {
      notify.error(t('actionFailed'), messageOf(err, 'Could not record completion'));
    } finally {
      setSavingCompletion(false);
    }
  };

  const schedule = async (event) => {
    event.preventDefault();
    if (savingSchedule || !scheduleModal) return;
    setSavingSchedule(true);
    try {
      await api.post(`/para/completions/${scheduleModal._id}/schedule-test`, scheduleForm);
      notify.success(t('examinerAssigned'));
      setScheduleModal(null);
      load();
    } catch (err) {
      notify.error(t('actionFailed'), messageOf(err, 'Could not schedule exam'));
    } finally {
      setSavingSchedule(false);
    }
  };

  const submitResult = async (event) => {
    event.preventDefault();
    if (savingResult || !resultModal) return;
    setSavingResult(true);
    try {
      await api.post(`/para/tests/${resultModal._id}/result`, {
        ...resultForm,
        totalMarks: Number(resultForm.totalMarks),
        obtainedMarks: Number(resultForm.obtainedMarks),
        performanceRating: Number(resultForm.performanceRating),
      });
      notify.success(t('resultPublished'));
      setResultModal(null);
      load();
    } catch (err) {
      notify.error(t('actionFailed'), messageOf(err, 'Could not submit result'));
    } finally {
      setSavingResult(false);
    }
  };

  const matchesFilters = (row, searchable) => {
    const query = filters.search.trim().toLowerCase();
    const matchesSearch = !query || searchable.some((value) => String(value ?? '').toLowerCase().includes(query));
    const matchesStatus = !filters.status || row.status === filters.status;
    return matchesSearch && matchesStatus;
  };

  const visibleCompletions = completions.filter((row) => matchesFilters(row, [
    `Para ${row.paraNumber}`, row.student?.firstName, row.student?.lastName, row.student?.admissionNumber,
  ]));
  const visibleTests = tests.filter((row) => matchesFilters(row, [
    `Para ${row.paraNumber}`, row.student?.firstName, row.student?.lastName,
    row.student?.admissionNumber, row.examiner?.name,
  ]));

  const studentCell = (row) => (
    <div className="flex min-w-0 items-center gap-3">
      <span className="icon-tile h-9 w-9 bg-brand-50 text-brand-700"><UserRound className="h-4 w-4" /></span>
      <div className="min-w-0">
        <p className="font-semibold text-ink-800">{row.student?.firstName || ''} {row.student?.lastName || ''}</p>
        <p className="text-xs text-ink-500">{row.student?.admissionNumber}</p>
      </div>
    </div>
  );

  const completionColumns = [
    {
      key: 'paraNumber', header: t('paraCompletion'),
      render: (row) => (
        <span className="flex items-center gap-2 font-semibold text-ink-800">
          <span className="icon-tile h-9 w-9 bg-brand-50 text-brand-700"><GraduationCap className="h-4 w-4" /></span>
          {t('para')} {row.paraNumber}
        </span>
      ),
    },
    { key: 'student', header: t('students'), render: studentCell },
    {
      key: 'completionDate', header: t('date'),
      render: (row) => new Date(row.completionDate).toLocaleDateString(),
    },
    { key: 'recordedBy', header: t('recordedBy'), render: (row) => row.recordedBy?.name || '—' },
    { key: 'status', header: t('status'), render: (row) => <Badge value={row.status} /> },
    {
      key: 'actions', header: t('actions'),
      render: (row) => (role === 'admin' ? (
        <button type="button" className="btn-secondary btn-sm" onClick={() => setScheduleModal(row)}>
          <CalendarDays className="h-3.5 w-3.5" /> {t('scheduleExam')}
        </button>
      ) : '—'),
    },
  ];

  const testColumns = [
    {
      key: 'paraNumber', header: t('paraCompletion'),
      render: (row) => (
        <span className="flex items-center gap-2 font-semibold text-ink-800">
          <span className="icon-tile h-9 w-9 bg-brand-50 text-brand-700"><GraduationCap className="h-4 w-4" /></span>
          {t('para')} {row.paraNumber}
        </span>
      ),
    },
    { key: 'student', header: t('students'), render: studentCell },
    { key: 'attemptNumber', header: t('attempt') },
    {
      key: 'examiner', header: t('examiner'),
      render: (row) => row.examiner?.name || '—',
    },
    {
      key: 'examDate', header: t('date'),
      render: (row) => new Date(row.examDate).toLocaleDateString(),
    },
    {
      key: 'marks', header: t('marks'),
      render: (row) => row.obtainedMarks != null ? `${row.obtainedMarks}/${row.totalMarks}` : '—',
    },
    { key: 'result', header: t('status'), render: (row) => <Badge value={row.result || row.status} /> },
    {
      key: 'actions', header: t('actions'),
      render: (row) => (role === 'teacher' && row.status === 'scheduled' && isAssignedExaminer(row) ? (
        <button type="button" className="btn-secondary btn-sm" disabled={savingResult} onClick={() => setResultModal(row)}>
          <Pencil className="h-3.5 w-3.5" /> {t('submitResult')}
        </button>
      ) : <Badge value={row.status === 'scheduled' ? 'scheduled' : 'completed'} />),
    },
  ];

  const statusOptions = tab === 'tests'
    ? [{ value: 'scheduled', label: t('scheduled') }, { value: 'completed', label: t('completed') }]
    : [
      { value: 'pending_exam', label: t('pendingExam') },
      { value: 'scheduled', label: t('scheduled') },
      { value: 'passed', label: t('passed') },
      { value: 'failed', label: t('failed') },
    ];
  const emptyState = tab === 'tests'
    ? {
      icon: ClipboardCheck,
      title: t('noRecords'),
      hint: t('paraFilterHint'),
    }
    : {
      icon: Inbox,
      title: t('noRecords'),
      hint: t('paraEmptyCompletions'),
    };

  const scheduledTests = tests.filter((item) => item.status === 'scheduled').length;
  const completedTests = tests.filter((item) => item.status === 'completed').length;

  return (
    <div>
      <PageHeader
        title={t('paraExams')}
        eyebrow={t('memorisationAssessment')}
        subtitle={t('paraHint')}
        icon={GraduationCap}
      >
        {role === 'teacher' && (
          <button className="btn-primary" onClick={() => setCompletionModal(true)}>
            <Plus className="h-4 w-4" /> {t('paraCompletion')}
          </button>
        )}
      </PageHeader>

      <div className="mb-5 grid gap-4 sm:grid-cols-3">
        <StatCard icon={GraduationCap} label={t('paraCompletions')} value={completions.length} />
        <StatCard icon={Clock3} label={t('scheduledTests')} value={scheduledTests} tone="amber" />
        <StatCard icon={CheckCircle2} label={t('completedTests')} value={completedTests} tone="sky" />
      </div>

      <Tabs
        tabs={[{ key: 'tests', label: t('examResults') }, { key: 'completions', label: t('paraCompletions') }]}
        active={tab}
        onChange={(key) => { setTab(key); setFilters({ search: '', status: '' }); }}
      />

      <Card className="p-4 sm:p-5">
        <Toolbar>
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <input
              className="input ps-9"
              placeholder={t('paraSearchPlaceholder')}
              aria-label={t('search')}
              value={filters.search}
              onChange={(e) => setFilters({ ...filters, search: e.target.value })}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-ink-400" />
            <select
              className="input w-full min-w-[180px] max-w-[200px]"
              aria-label={t('status')}
              value={filters.status}
              onChange={(e) => setFilters({ ...filters, status: e.target.value })}
            >
              <option value="">{t('allStatuses')}</option>
              {statusOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </div>
        </Toolbar>
        {error ? <ErrorState message={messageOf(error, t('actionFailed'))} onRetry={load} /> : (
          <DataTable
            columns={tab === 'tests' ? testColumns : completionColumns}
            rows={tab === 'tests' ? visibleTests : visibleCompletions}
            loading={loading}
            empty={emptyState}
          />
        )}
      </Card>

      <Modal
        open={completionModal}
        onClose={() => setCompletionModal(false)}
        title={t('recordParaCompletion')}
        description={t('paraCompletionDescription')}
        wide
      >
        <form onSubmit={recordCompletion} className="grid gap-4 sm:grid-cols-2">
          <Field label={t('student')} className="sm:col-span-2">
            <select
              className="input"
              required
              value={completionForm.student}
              onChange={(e) => setCompletionForm({ ...completionForm, student: e.target.value })}
            >
              <option value="">{t('selectStudent')}</option>
              {students.map((s) => <option key={s._id} value={s._id}>{s.firstName} {s.lastName} — {s.admissionNumber}</option>)}
            </select>
          </Field>
          <Field label="Para number (1–30)">
            <input
              className="input"
              type="number"
              min="1"
              max="30"
              required
              value={completionForm.paraNumber}
              onChange={(e) => setCompletionForm({ ...completionForm, paraNumber: Number(e.target.value) })}
            />
          </Field>
          <Field label="Completion date">
            <input
              className="input"
              type="date"
              required
              value={completionForm.completionDate}
              onChange={(e) => setCompletionForm({ ...completionForm, completionDate: e.target.value })}
            />
          </Field>
          <Field label="Notes" className="sm:col-span-2">
            <textarea
              className="textarea"
              rows={2}
              value={completionForm.notes}
              onChange={(e) => setCompletionForm({ ...completionForm, notes: e.target.value })}
            />
          </Field>
          <ModalFooter className="sm:col-span-2">
            <button type="button" className="btn-secondary" onClick={() => setCompletionModal(false)}>{t('cancel')}</button>
            <button type="submit" className="btn-primary" disabled={savingCompletion}>
              {savingCompletion && <span className="animate-pulse">{t('loading')}</span>}
              {!savingCompletion && t('save')}
            </button>
          </ModalFooter>
        </form>
      </Modal>

      <Modal
        open={Boolean(scheduleModal)}
        onClose={() => setScheduleModal(null)}
        title={`${t('scheduleExam')} — Para ${scheduleModal?.paraNumber || ''}`}
        description={scheduleModal ? `${scheduleModal.student?.firstName || ''} ${scheduleModal.student?.lastName || ''}` : undefined}
        wide
      >
        <form onSubmit={schedule} className="grid gap-4">
          <Field label={t('authorizedExaminer')}>
            <select
              className="input"
              required
              value={scheduleForm.examiner}
              onChange={(e) => setScheduleForm({ ...scheduleForm, examiner: e.target.value })}
            >
              <option value="">{t('selectExaminer')}</option>
              {teachers.map((teacher) => <option key={teacher._id} value={teacher._id}>{teacher.name}</option>)}
            </select>
          </Field>
          <Field label="Examination date">
            <input
              className="input"
              type="date"
              value={scheduleForm.examDate}
              onChange={(e) => setScheduleForm({ ...scheduleForm, examDate: e.target.value })}
            />
          </Field>
          <InlineNote icon={Clock3}>
            Retests can be scheduled again from the same completion — previous results are never overwritten.
          </InlineNote>
          <ModalFooter>
            <button type="button" className="btn-secondary" onClick={() => setScheduleModal(null)}>{t('cancel')}</button>
            <button type="submit" className="btn-primary" disabled={savingSchedule}>
              {savingSchedule && <span className="animate-pulse">{t('loading')}</span>}
              {!savingSchedule && t('scheduleExam')}
            </button>
          </ModalFooter>
        </form>
      </Modal>

      <Modal
        open={Boolean(resultModal)}
        onClose={() => setResultModal(null)}
        title={`${t('submitResult')} — Para ${resultModal?.paraNumber || ''} (${t('attempt')} ${resultModal?.attemptNumber || ''})`}
        description={resultModal ? `${resultModal.student?.firstName || ''} ${resultModal.student?.lastName || ''}` : undefined}
        wide
      >
        <form onSubmit={submitResult} className="grid gap-4 sm:grid-cols-2">
          <Field label="Total marks">
            <input
              className="input"
              type="number"
              min="1"
              required
              value={resultForm.totalMarks}
              onChange={(e) => setResultForm({ ...resultForm, totalMarks: e.target.value })}
            />
          </Field>
          <Field label="Obtained marks">
            <input
              className="input"
              type="number"
              min="0"
              required
              value={resultForm.obtainedMarks}
              onChange={(e) => setResultForm({ ...resultForm, obtainedMarks: e.target.value })}
            />
          </Field>
          <Field label="Mistakes">
            <input className="input" value={resultForm.mistakes} onChange={(e) => setResultForm({ ...resultForm, mistakes: e.target.value })} />
          </Field>
          <Field label="Performance rating (1–5)">
            <input
              className="input"
              type="number"
              min="1"
              max="5"
              value={resultForm.performanceRating}
              onChange={(e) => setResultForm({ ...resultForm, performanceRating: e.target.value })}
            />
          </Field>
          <Field label="Result">
            <select className="input" value={resultForm.result} onChange={(e) => setResultForm({ ...resultForm, result: e.target.value })}>
              <option value="pass">{t('pass')}</option>
              <option value="fail">{t('fail')}</option>
            </select>
          </Field>
          <Field label="Next recommendation">
            <input className="input" value={resultForm.nextRecommendation} onChange={(e) => setResultForm({ ...resultForm, nextRecommendation: e.target.value })} />
          </Field>
          <Field label="Examiner remarks" className="sm:col-span-2">
            <textarea
              className="textarea"
              rows={2}
              value={resultForm.remarks}
              onChange={(e) => setResultForm({ ...resultForm, remarks: e.target.value })}
            />
          </Field>
          <ModalFooter className="sm:col-span-2">
            <button type="button" className="btn-secondary" onClick={() => setResultModal(null)}>{t('cancel')}</button>
            <button type="submit" className="btn-primary" disabled={savingResult}>
              {savingResult && <span className="animate-pulse">{t('loading')}</span>}
              {!savingResult && t('submitResult')}
            </button>
          </ModalFooter>
        </form>
      </Modal>
    </div>
  );
}
