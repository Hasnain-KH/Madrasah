import { useEffect, useState } from 'react';
import {
  CalendarDays, CheckCircle2, ClipboardCheck, Clock3, Download, GraduationCap,
  UserRound,
} from 'lucide-react';
import * as api from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../context/I18nContext.jsx';
import {
  Alert, Card, DataTable, ErrorState, Field, PageHeader,
  StatCard, Toolbar,
} from '../components/Ui.jsx';
import notify, { messageOf } from '../utils/feedback.js';

const asList = (result) => (Array.isArray(result) ? result : result?.data || []);
const formatDate = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString();
};

export default function Performance() {
  const { role } = useAuth();
  const { t } = useI18n();
  const allowed = role === 'admin' || role === 'teacher';
  const [teachers, setTeachers] = useState([]);
  const [classes, setClasses] = useState([]);
  const [filters, setFilters] = useState({
    teacher: '', classId: '', academicYear: '', from: '', to: '',
  });
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const query = () => {
    const params = {};
    if (filters.teacher) params.teacher = filters.teacher;
    if (filters.classId) params.classId = filters.classId;
    if (filters.academicYear) params.academicYear = filters.academicYear;
    if (filters.from) params.from = filters.from;
    if (filters.to) params.to = filters.to;
    return params;
  };

  const load = () => {
    if (!allowed) return Promise.resolve();
    setLoading(true);
    setError(null);
    return api.get('/performance', query())
      .then(setReport)
      .catch(setError)
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (!allowed) return undefined;
    let cancelled = false;
    Promise.all([
      api.get('/teachers?limit=200').then(asList).catch(() => []),
      api.get('/classes?limit=200').then(asList).catch(() => []),
    ]).then(([teacherRows, classRows]) => {
      if (cancelled) return;
      setTeachers(teacherRows);
      setClasses(classRows);
      if (role === 'teacher' && teacherRows.length) {
        setFilters((current) => ({ ...current, teacher: String(teacherRows[0]._id) }));
      }
    });
    return () => { cancelled = true; };
  }, [allowed, role]);

  useEffect(() => {
    if (allowed) load();
  }, [allowed, filters.teacher, filters.classId, filters.academicYear, filters.from, filters.to]);

  const exportFile = async (url, filename) => {
    if (busy) return;
    setBusy(true);
    try {
      await api.download(url, query(), filename);
    } catch (err) {
      notify.error(t('exportFailed'), messageOf(err, t('genericError')));
    } finally {
      setBusy(false);
    }
  };

  const teacherColumns = [
    {
      key: 'teacher', header: t('teacher'),
      render: (row) => (
        <div className="min-w-0">
          <p className="font-semibold text-ink-800">{row.teacher?.name || '—'}</p>
          <p className="text-xs text-ink-500">{row.teacher?.employeeId || '—'}</p>
        </div>
      ),
    },
    {
      key: 'classes', header: t('assignedClasses'),
      render: (row) => (row.assignedClasses || []).map((item) => item.name).join(', ') || '—',
    },
    { key: 'attendance', header: t('attendanceRecords'), render: (row) => row.attendance?.records ?? 0 },
    { key: 'reports', header: t('sabaqReports'), render: (row) => row.sabaq?.reports ?? 0 },
    { key: 'rating', header: t('rating'), render: (row) => row.sabaq?.averageRating ?? 0 },
    { key: 'exams', header: t('examsCompleted'), render: (row) => row.examinations?.completed ?? 0 },
    {
      key: 'pending', header: t('pending'),
      render: (row) => (row.responsibilities?.pendingApprovals || 0) + (row.responsibilities?.pendingCorrections || 0),
    },
  ];

  const classColumns = [
    { key: 'class', header: t('class') },
    { key: 'students', header: t('students') },
    { key: 'attendance', header: t('attendanceRecords'), render: (row) => row.attendanceRecords ?? 0 },
    { key: 'dates', header: t('date'), render: (row) => row.attendanceDates ?? 0 },
    { key: 'reports', header: t('sabaqReports'), render: (row) => row.reports ?? 0 },
    { key: 'rating', header: t('rating'), render: (row) => row.averageRating ?? 0 },
  ];

  if (!allowed) {
    return (
      <div>
        <PageHeader title={t('teacherPerformance')} eyebrow={t('advanced')} subtitle={t('performanceHint')} icon={ClipboardCheck} />
        <Card className="p-4 sm:p-5">
          <ErrorState message={t('noPermission')} />
        </Card>
      </div>
    );
  }

  const period = report?.period;
  const periodValue = typeof period === 'string'
    ? t('allTime')
    : `${formatDate(period?.$gte)} — ${formatDate(period?.$lte)}`;
  const scopeClass = classes.find((item) => String(item._id) === String(report?.scope?.class));

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('teacherPerformance')}
        eyebrow={t('advanced')}
        subtitle={t('performanceHint')}
        icon={ClipboardCheck}
      >
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary" disabled={busy} onClick={() => exportFile('/performance/export/pdf', 'teacher-performance.pdf')}>
            <Download className="h-4 w-4" /> {t('exportPdf')}
          </button>
          <button type="button" className="btn-secondary" disabled={busy} onClick={() => exportFile('/performance/export/excel', 'teacher-performance.xlsx')}>
            <Download className="h-4 w-4" /> {t('exportExcel')}
          </button>
        </div>
      </PageHeader>

      <Card className="p-4 sm:p-5">
        <Toolbar>
          {role === 'admin' ? (
            <Field label={t('teacher')}>
              <select
                className="input w-full sm:w-auto"
                value={filters.teacher}
                onChange={(event) => setFilters({ ...filters, teacher: event.target.value })}
              >
                <option value="">{t('all')} — {t('teachers')}</option>
                {teachers.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}
              </select>
            </Field>
          ) : (
            <div className="flex items-center gap-2">
              <span className="icon-tile h-9 w-9 bg-brand-50 text-brand-700"><UserRound className="h-4 w-4" /></span>
              <span className="text-sm text-ink-600">
                {t('teacher')}: {report?.scope?.teacher?.name || teachers[0]?.name || '—'}
              </span>
            </div>
          )}
          <Field label={t('class')}>
            <select
              className="input w-full sm:w-auto"
              value={filters.classId}
              onChange={(event) => setFilters({ ...filters, classId: event.target.value })}
            >
              <option value="">{t('all')} — {t('classes')}</option>
              {classes.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}
            </select>
          </Field>
          <Field label={t('academicYear')}>
            <input
              className="input w-full sm:w-auto"
              value={filters.academicYear}
              onChange={(event) => setFilters({ ...filters, academicYear: event.target.value })}
            />
          </Field>
          <Field label={t('from')}>
            <input type="date" className="input w-full sm:w-auto" value={filters.from} onChange={(event) => setFilters({ ...filters, from: event.target.value })} />
          </Field>
          <Field label={t('to')}>
            <input type="date" className="input w-full sm:w-auto" value={filters.to} onChange={(event) => setFilters({ ...filters, to: event.target.value })} />
          </Field>
        </Toolbar>

        {error ? <ErrorState message={messageOf(error, t('actionFailed'))} onRetry={load} /> : (
          <>
            <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
              <StatCard icon={ClipboardCheck} label={t('attendanceRecords')} value={report?.totals?.attendanceRecords ?? '—'} />
              <StatCard icon={CalendarDays} label={t('date')} value={report?.totals?.attendanceSubmissionDates ?? '—'} tone="sky" />
              <StatCard icon={GraduationCap} label={t('sabaqReports')} value={report?.totals?.sabaqReports ?? '—'} tone="violet" />
              <StatCard icon={CheckCircle2} label={t('examsCompleted')} value={report?.totals?.examinationsCompleted ?? '—'} tone="success" />
              <StatCard icon={Clock3} label={t('pending')} value={report?.totals?.pendingResponsibilities ?? '—'} tone="amber" />
            </div>

            {report?.methodology?.length > 0 && (
              <Alert variant="info" title={t('methodology')}>
                <ul className="list-disc space-y-1 ps-5">
                  {report.methodology.map((line, index) => <li key={`${line}-${index}`}>{line}</li>)}
                </ul>
              </Alert>
            )}

            <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-sm text-ink-600">
              <span>{t('date')}: {periodValue}</span>
              <span>{t('assignedClasses')}: {report?.scope?.assignedClasses ?? '—'}</span>
              <span>{t('students')}: {report?.scope?.studentsInScope ?? '—'}</span>
              <span>{t('class')}: {scopeClass?.name || (report?.scope?.class ? String(report.scope.class) : '—')}</span>
              <span>{t('academicYear')}: {report?.scope?.academicYear || '—'}</span>
            </div>

            <div className="mt-5">
              <DataTable
                columns={teacherColumns}
                rows={report?.teachers || []}
                loading={loading}
                empty={{ icon: UserRound, title: t('teacherPerformance'), hint: t('performanceHint') }}
              />
            </div>

            <div className="mt-6 border-t border-line pt-5">
              <h2 className="mb-3 text-section font-bold text-ink-900">{t('class')}</h2>
              <DataTable
                columns={classColumns}
                rows={(report?.byClass || []).map((item) => ({ ...item, class: item.className }))}
                loading={loading}
                empty={{ icon: GraduationCap, title: t('classes'), hint: t('performanceHint') }}
              />
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
