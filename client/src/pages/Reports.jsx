import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarCheck,
  ClipboardList,
  Download,
  FileBarChart,
  FileText,
  GraduationCap,
  Printer,
  Search,
  UserRound,
} from 'lucide-react';
import * as api from '../api/client.js';
import notify, { messageOf } from '../utils/feedback.js';
import { useI18n } from '../context/I18nContext.jsx';
import {
  Badge,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  PageHeader,
  SectionHeader,
  Spinner,
  StatCard,
  Toolbar,
} from '../components/Ui.jsx';
import { MiniBars, PerformanceArea, StatusPie } from '../components/Charts.jsx';

export default function Reports() {
  const { t } = useI18n();
  const [analytics, setAnalytics] = useState(null);
  const [students, setStudents] = useState([]);
  const [studentsError, setStudentsError] = useState(null);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(null);
  const [filters, setFilters] = useState({ month: '', year: String(new Date().getFullYear()) });
  const [report, setReport] = useState(null);
  const [error, setError] = useState(null);
  const [reportError, setReportError] = useState(null);

  const loadAnalytics = () => {
    setError(null);
    return api.get('/analytics').then(setAnalytics).catch(setError);
  };
  const loadStudents = () => {
    setStudentsError(null);
    return api.get('/students?limit=200').then((r) => setStudents(r.data || r)).catch(setStudentsError);
  };
  useEffect(() => {
    loadAnalytics();
    loadStudents();
  }, []);

  const loadReport = () => {
    setReportError(null);
    return api.get(`/student-reports/${selected}/full`, filters).then(setReport).catch(setReportError);
  };
  useEffect(() => {
    if (!selected) {
      setReport(null);
      setReportError(null);
      return;
    }
    loadReport();
  }, [selected, filters.month, filters.year]);

  const exportFile = async (type, filename) => {
    try {
      await api.download(`/student-reports/${selected}/${type}`, filters, filename);
    } catch (err) {
      notify.error(t('exportFailed'), messageOf(err, t('actionFailed')));
    }
  };

  if (error) return <ErrorState message={messageOf(error, t('errorHint'))} onRetry={loadAnalytics} />;
  if (!analytics) return <Spinner />;

  const filteredStudents = students.filter((student) => {
    const value = `${student.firstName} ${student.lastName} ${student.admissionNumber}`.toLowerCase();
    return value.includes(search.toLowerCase());
  });
  const subjectData = analytics.reportsBySubject || [];
  const attendanceData = analytics.attendanceByStatus || {};
  const monthlyData = (analytics.monthly || []).map((item) => ({ label: item.period, average: item.average }));

  return (
    <div className="min-w-0 space-y-6">
      <PageHeader
        eyebrow={t('insights')}
        icon={FileBarChart}
        title={t('reports')}
        subtitle={t('analyticsHint')}
      >
        <button type="button" className="btn-secondary no-print" onClick={() => window.print()}>
          <Printer className="h-4 w-4" /> {t('print')}
        </button>
      </PageHeader>

      <section aria-label={t('performanceTrend')} className="grid min-w-0 gap-4 lg:grid-cols-2 xl:grid-cols-3">
        <Card className="min-w-0 p-5">
          <SectionHeader
            icon={ClipboardList}
            title={t('performanceBySubject')}
            subtitle={`${t('records')}: ${subjectData.length}`}
          />
          <div className="min-w-0 w-full overflow-hidden">
            {subjectData.length ? (
              <MiniBars data={subjectData.map((item) => ({ label: item.subject, value: item.count }))} dataKey="value" />
            ) : (
              <EmptyState icon={ClipboardList} title={t('noData')} hint={t('noDataHint')} />
            )}
          </div>
        </Card>

        <Card className="min-w-0 p-5">
          <SectionHeader
            icon={CalendarCheck}
            title={t('attendanceBreakdown')}
            subtitle={t('attendance')}
          />
          <div className="min-w-0 w-full overflow-hidden">
            {Object.keys(attendanceData).length ? (
              <StatusPie data={attendanceData} />
            ) : (
              <EmptyState icon={CalendarCheck} title={t('noData')} hint={t('noDataHint')} />
            )}
          </div>
        </Card>

        <Card className="min-w-0 p-5 lg:col-span-2 xl:col-span-1">
          <SectionHeader
            icon={FileBarChart}
            title={t('performanceTrend')}
            subtitle={t('month')}
          />
          <div className="min-w-0 w-full overflow-hidden">
            {monthlyData.length ? (
              <PerformanceArea data={monthlyData.map((item) => ({ label: item.period, average: item.average }))} />
            ) : (
              <EmptyState icon={FileBarChart} title={t('noData')} hint={t('noDataHint')} />
            )}
          </div>
        </Card>
      </section>

      <Card className="min-w-0 overflow-hidden">
        <div className="border-b border-line p-4 sm:p-5">
          <SectionHeader
            icon={FileBarChart}
            title={t('fullReport')}
            subtitle={t('studentPickerHint')}
          />
          <div className="relative w-full max-w-md">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <input
              className="input ps-9"
              type="search"
              placeholder={t('search')}
              aria-label={t('search')}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
        </div>

        <div className="grid min-w-0 lg:grid-cols-[minmax(260px,320px)_minmax(0,1fr)]">
          <div className="max-h-[520px] min-w-0 overflow-y-auto border-b border-line lg:border-b-0 lg:border-e">
            {studentsError ? (
              <ErrorState message={messageOf(studentsError, t('errorHint'))} onRetry={loadStudents} />
            ) : filteredStudents.length === 0 ? (
              <EmptyState icon={Search} title={t('noStudents')} hint={t('noDataHint')} />
            ) : (
              filteredStudents.map((student) => (
                <button
                  key={student._id}
                  type="button"
                  onClick={() => setSelected(student._id)}
                  className={`flex w-full min-w-0 items-center gap-3 border-b border-line px-4 py-3 text-start transition last:border-0 ${
                    selected === student._id ? 'bg-brand-50 ring-2 ring-inset ring-brand-200' : 'hover:bg-ink-50'
                  }`}
                >
                  <span className="icon-tile h-9 w-9 rounded-full bg-brand-100 text-brand-700">
                    {student.firstName?.[0]}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-ink-800">
                      {student.firstName} {student.lastName}
                    </span>
                    <span className="block truncate text-xs text-ink-500">{student.admissionNumber}</span>
                  </span>
                </button>
              ))
            )}
          </div>

          <div className="min-w-0 p-4 sm:p-5">
            {!selected && (
              <EmptyState
                icon={FileBarChart}
                title={t('selectStudentReport')}
                hint={t('noDataHint')}
              />
            )}
            {selected && reportError && (
              <ErrorState message={messageOf(reportError, t('errorHint'))} onRetry={loadReport} />
            )}
            {selected && !report && !reportError && <Spinner />}
            {report && (
              <div className="min-w-0 space-y-5">
                <SectionHeader
                  icon={UserRound}
                  title={`${report.student.name} — ${report.student.admissionNumber}`}
                  subtitle={`${t('class')}: ${report.student.currentClass} · ${t('teacher')}: ${report.student.assignedTeacher}`}
                  actions={
                    <>
                      <button
                        type="button"
                        className="btn-secondary no-print"
                        onClick={() => exportFile('pdf', `${report.student.admissionNumber}.pdf`)}
                      >
                        <Download className="h-4 w-4" /> {t('exportPdf')}
                      </button>
                      <button
                        type="button"
                        className="btn-secondary no-print"
                        onClick={() => exportFile('excel', `${report.student.admissionNumber}.xlsx`)}
                      >
                        <Download className="h-4 w-4" /> {t('exportExcel')}
                      </button>
                      <Link className="btn-primary no-print" to={`/admin/students/${selected}`}>
                        <FileText className="h-4 w-4" /> {t('profile')}
                      </Link>
                    </>
                  }
                />

                <Toolbar>
                  <label className="flex min-w-0 flex-1 flex-wrap items-center gap-2 sm:flex-none">
                    <span className="text-xs font-semibold uppercase tracking-wide text-ink-500">{t('month')}</span>
                    <select
                      className="select w-full min-w-0 sm:w-[170px]"
                      value={filters.month}
                      aria-label={t('month')}
                      onChange={(event) => setFilters({ ...filters, month: event.target.value })}
                    >
                      <option value="">{t('allTime')}</option>
                      {Array.from({ length: 12 }, (_, i) => (
                        <option key={i + 1} value={i + 1}>
                          {new Date(0, i).toLocaleString('en', { month: 'long' })}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex min-w-0 flex-1 flex-wrap items-center gap-2 sm:flex-none">
                    <span className="text-xs font-semibold uppercase tracking-wide text-ink-500">{t('year')}</span>
                    <input
                      className="input w-full min-w-0 sm:w-[130px]"
                      type="number"
                      placeholder={t('year')}
                      aria-label={t('year')}
                      value={filters.year}
                      onChange={(event) => setFilters({ ...filters, year: event.target.value })}
                    />
                  </label>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setFilters({ month: '', year: '' })}
                  >
                    {t('allTime')}
                  </button>
                </Toolbar>

                <div className="grid min-w-0 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  <StatCard icon={FileText} label={t('dailyReports')} value={report.lessons.length} />
                  <StatCard icon={CalendarCheck} label={t('attendance')} value={`${report.attendance.percentage}%`} tone="sky" />
                  <StatCard
                    icon={GraduationCap}
                    label={t('paraExams')}
                    value={report.paraSummary.completed}
                    hint={t('completed')}
                    tone="violet"
                  />
                  <StatCard
                    icon={ClipboardList}
                    label={t('marks')}
                    value={`${report.paraSummary.percentage}%`}
                    hint={t('paraExams')}
                    tone="amber"
                  />
                </div>

                <div className="min-w-0">
                  <SectionHeader
                    icon={ClipboardList}
                    title={t('examResults')}
                    subtitle={`${t('records')}: ${report.tests.length}`}
                  />
                  <DataTable
                    columns={[
                      { key: 'para', header: t('para'), render: (row) => row.paraNumber ?? '—' },
                      { key: 'attempt', header: t('attempt'), render: (row) => row.attemptNumber ?? '—' },
                      { key: 'marks', header: t('marks'), render: (row) => `${row.obtainedMarks ?? 0}/${row.totalMarks ?? 0}` },
                      { key: 'result', header: t('result'), render: (row) => <Badge value={row.result} /> },
                      { key: 'remarks', header: t('remarks'), render: (row) => row.remarks || '—' },
                    ]}
                    rows={report.tests || []}
                    empty={{ icon: ClipboardList, title: t('noRecords'), hint: t('noDataHint') }}
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </Card>
    </div>
  );
}
