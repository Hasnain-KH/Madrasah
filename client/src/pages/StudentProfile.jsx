import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  ArrowUpRight, BookOpenCheck, CalendarCheck, ClipboardList, Download, FileText,
  GraduationCap, Inbox, School, UserRound,
} from 'lucide-react';
import * as api from '../api/client.js';
import { useI18n } from '../context/I18nContext.jsx';
import {
  Badge, Card, DataTable, ErrorState, PageHeader, SectionHeader,
  Spinner, Tabs, TextRow, Toolbar,
} from '../components/Ui.jsx';
import { MiniBars } from '../components/Charts.jsx';
import notify, { messageOf } from '../utils/feedback.js';

export default function StudentProfile() {
  const { id } = useParams();
  const { t } = useI18n();
  const [student, setStudent] = useState(null);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState('overview');
  const [report, setReport] = useState(null);
  const [reportError, setReportError] = useState(null);
  const [filters, setFilters] = useState({ month: '', year: String(new Date().getFullYear()) });

  const load = () => {
    setError(null);
    return api.get(`/students/${id}`).then(setStudent).catch(setError);
  };
  useEffect(() => { load(); }, [id]);

  const loadReport = () => {
    setReportError(null);
    return api.get(`/student-reports/${id}/full`, filters).then(setReport).catch(setReportError);
  };
  useEffect(() => {
    if (tab !== 'report') return;
    loadReport();
  }, [tab, id, filters.month, filters.year]);

  if (error) {
    return <ErrorState message={messageOf(error, 'Could not load student profile')} onRetry={load} />;
  }
  if (!student) return <Spinner fullPage />;

  const tabs = [
    { key: 'overview', label: t('profile') },
    { key: 'lessons', label: t('dailyReports') },
    { key: 'attendance', label: t('attendance') },
    { key: 'para', label: t('paraExams') },
    { key: 'report', label: t('fullReport') },
  ];

  const tabIcons = {
    lessons: ClipboardList,
    attendance: CalendarCheck,
    para: BookOpenCheck,
    report: FileText,
  };

  const exportFile = (type) => api
    .download(`/student-reports/${id}/${type}`, filters, `${student.admissionNumber}-report.${type === 'pdf' ? 'pdf' : 'xlsx'}`)
    .catch((err) => notify.error(t('exportFailed'), messageOf(err, 'Export failed')));

  const quickSummary = [
    { icon: GraduationCap, label: t('admissionNumber'), value: student.admissionNumber || '—' },
    { icon: School, label: t('classes'), value: student.currentClass?.name || '—' },
    { icon: UserRound, label: t('fatherName'), value: student.fatherName || '—' },
    { icon: ClipboardList, label: t('status'), value: <Badge value={student.enrollmentStatus} /> },
  ];

  return (
    <div className="student-profile space-y-5">
      <PageHeader
        icon={UserRound}
        title={`${student.firstName} ${student.lastName}`}
        subtitle={`${t('admissionNumber')}: ${student.admissionNumber}`}
      >
        <Badge value={student.enrollmentStatus} />
      </PageHeader>

      <Card className="student-profile-summary overflow-hidden">
        <div className="student-profile-banner relative flex flex-wrap items-center gap-4 p-5 sm:gap-5 sm:p-7">
          <span className="icon-tile h-16 w-16 rounded-2xl border border-white/50 bg-white text-xl font-extrabold text-brand-700 shadow-sm sm:h-[4.5rem] sm:w-[4.5rem]">
            {student.firstName?.[0]}{student.lastName?.[0]}
          </span>
          <div className="min-w-0 flex-1">
            <p className="break-words text-xl font-extrabold text-ink-950 sm:text-2xl">
              {student.firstName} {student.lastName}
            </p>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-600">
              <span className="min-w-0 break-words">{student.fatherName}</span>
              <span aria-hidden="true">·</span>
              <span className="min-w-0 break-words">{student.currentClass?.name || '—'}</span>
            </p>
          </div>
        </div>
        <div className="grid gap-3 border-t border-line bg-surface p-4 sm:grid-cols-2 lg:grid-cols-4 sm:p-5">
          {quickSummary.map(({ icon: Icon, label, value }) => (
            <div key={label} className="student-summary-item min-w-0 rounded-xl border border-line bg-surface-muted px-4 py-3">
              <div className="flex items-center gap-2 text-ink-500">
                <Icon className="h-4 w-4 shrink-0 text-brand-600" />
                <span className="truncate text-xs font-semibold uppercase tracking-wide">{label}</span>
              </div>
              <div className="mt-1 break-words text-base font-bold text-ink-900">{value || '—'}</div>
            </div>
          ))}
        </div>
      </Card>

      <Tabs tabs={tabs} active={tab} onChange={setTab} />

      {tab === 'overview' && (
        <div className="grid gap-5 lg:grid-cols-2">
          <Card className="student-profile-panel min-w-0 p-5 sm:p-6">
            <SectionHeader title="Student information" icon={UserRound} />
            <TextRow label={t('admissionNumber')} value={student.admissionNumber} />
            <TextRow label={t('fatherName')} value={student.fatherName} />
            <TextRow label="Date of birth" value={student.dateOfBirth ? new Date(student.dateOfBirth).toLocaleDateString() : '—'} />
            <TextRow label={t('contactNumber')} value={student.contactNumber} />
            <TextRow label={t('guardian')} value={`${student.guardianName || '—'} ${student.guardianPhone || ''}`} />
            <TextRow label={t('address')} value={student.address} />
            <TextRow label={t('admissionDate')} value={new Date(student.admissionDate).toLocaleDateString()} />
            <TextRow label={t('educationalLevel')} value={student.educationalLevel} />
            <TextRow label={t('assignedTeacher')} value={student.assignedTeacher?.name || '—'} />
            <TextRow label={t('classes')} value={student.currentClass?.name || '—'} />
          </Card>
          <Card className="student-profile-panel min-w-0 p-5 sm:p-6">
            <SectionHeader
              title="Quick links"
              subtitle={t('studentRecordHint')}
              icon={ArrowUpRight}
            />
            <div className="grid gap-2">
              {tabs.filter((item) => item.key !== 'overview').map((item) => {
                const Icon = tabIcons[item.key] || FileText;
                return (
                  <button
                    key={item.key}
                    className="btn-secondary w-full justify-between text-start"
                    onClick={() => setTab(item.key)}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <Icon className="h-4 w-4 shrink-0 text-brand-600" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    <ArrowUpRight className="h-4 w-4 shrink-0 text-ink-400" />
                  </button>
                );
              })}
            </div>
          </Card>
        </div>
      )}

      {tab === 'lessons' && <StudentList endpoint={`/reports/student/${id}?limit=200`} icon={ClipboardList} hint={t('lessonReportsHint')} columns={[
        { key: 'date', header: t('date'), render: (row) => new Date(row.date).toLocaleDateString() },
        { key: 'subject', header: t('subject') },
        { key: 'surahName', header: t('surah') },
        { key: 'newLesson', header: t('newLesson') },
        { key: 'mistakes', header: t('mistakes') },
        { key: 'performanceRating', header: t('rating') },
        { key: 'status', header: t('status'), render: (row) => <Badge value={row.status} /> },
      ]} />}

      {tab === 'attendance' && <StudentList endpoint={`/attendance/student/${id}`} extract="records" icon={CalendarCheck} hint={t('attendanceEntriesHint')} columns={[
        { key: 'date', header: t('date'), render: (row) => new Date(row.date).toLocaleDateString() },
        { key: 'status', header: t('status'), render: (row) => <Badge value={row.status} /> },
        { key: 'className', header: t('class') },
        { key: 'remarks', header: t('remarks') },
      ]} />}

      {tab === 'para' && <StudentList endpoint={`/para/tests/student/${id}`} icon={BookOpenCheck} hint={t('paraResultsHint')} columns={[
        { key: 'paraNumber', header: t('para') },
        { key: 'attemptNumber', header: t('attempt') },
        { key: 'examDate', header: t('date'), render: (row) => new Date(row.examDate).toLocaleDateString() },
        { key: 'examiner', header: t('examiner'), render: (row) => row.examiner?.name || '—' },
        { key: 'marks', header: t('marks'), render: (row) => `${row.obtainedMarks ?? '—'}/${row.totalMarks ?? '—'}` },
        { key: 'result', header: t('result'), render: (row) => <Badge value={row.result || row.status} /> },
        { key: 'remarks', header: t('remarks') },
      ]} />}

      {tab === 'report' && (
        <Card className="student-profile-panel overflow-hidden">
          <Toolbar>
            <select
              className="input w-full min-w-0 sm:w-48"
              value={filters.month}
              onChange={(event) => setFilters({ ...filters, month: event.target.value })}
            >
              <option value="">{t('all')} {t('month')}</option>
              {Array.from({ length: 12 }, (_, index) => (
                <option key={index + 1} value={index + 1}>{new Date(0, index).toLocaleString('en', { month: 'long' })}</option>
              ))}
            </select>
            <input
              className="input w-full min-w-0 sm:w-32"
              type="number"
              value={filters.year}
              onChange={(event) => setFilters({ ...filters, year: event.target.value })}
              placeholder={t('year')}
            />
            <button className="btn-secondary w-full sm:w-auto" onClick={() => setFilters({ month: '', year: '' })}>
              {t('allTime')}
            </button>
            <div className="flex w-full flex-wrap gap-2 sm:ms-auto sm:w-auto">
              <button className="btn-secondary flex-1 sm:flex-none" onClick={() => exportFile('pdf')}>
                <Download className="h-4 w-4" /> {t('exportPdf')}
              </button>
              <button className="btn-secondary flex-1 sm:flex-none" onClick={() => exportFile('excel')}>
                <Download className="h-4 w-4" /> {t('exportExcel')}
              </button>
            </div>
          </Toolbar>
          {reportError ? (
            <ErrorState message={messageOf(reportError, 'Could not load the full report')} onRetry={loadReport} />
          ) : (!report ? (
            <Spinner />
          ) : (
            <div className="border-t border-line p-5">
              <SectionHeader title="Monthly performance summary" icon={FileText} />
              <MiniBars data={report.monthly.map((item) => ({ label: item.month.slice(5), value: item.averageRating }))} dataKey="value" />
              <div className="mt-6 grid gap-5 md:grid-cols-2">
                <div className="min-w-0">
                  <SectionHeader title={t('attendance')} icon={CalendarCheck} />
                  <TextRow label={t('records')} value={report.attendance.total} />
                  <TextRow label="Attendance %" value={`${report.attendance.percentage}%`} />
                  {Object.entries(report.attendance.counts).map(([key, value]) => <TextRow key={key} label={key} value={value} />)}
                </div>
                <div className="min-w-0">
                  <SectionHeader title={t('paraExams')} icon={BookOpenCheck} />
                  <TextRow label={t('completed')} value={report.paraSummary.completed} />
                  <TextRow label="Tests taken" value={report.paraSummary.testsTaken} />
                  <TextRow label="Passed" value={report.paraSummary.passed} />
                  <TextRow label={t('marks')} value={`${report.paraSummary.percentage}%`} />
                </div>
              </div>
              <div className="mt-6 min-w-0">
                <SectionHeader title="Remarks & mistakes" icon={ClipboardList} />
                <DataTable
                  columns={[
                    { key: 'date', header: t('date'), render: (row) => new Date(row.date).toLocaleDateString() },
                    { key: 'subject', header: t('subject') },
                    { key: 'mistakes', header: t('mistakes') },
                    { key: 'remarks', header: t('remarks') },
                  ]}
                  rows={report.mistakes}
                  empty={{ icon: Inbox, title: t('noRecords'), hint: t('noDataHint') }}
                />
              </div>
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}

function StudentList({ endpoint, extract, columns, icon: Icon = ClipboardList, hint }) {
  const { t } = useI18n();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api.get(endpoint)
      .then((data) => {
        if (!active) return;
        setRows(extract ? data?.[extract] || [] : Array.isArray(data) ? data : []);
      })
      .catch((err) => {
        if (!active) return;
        setError(err);
        setRows([]);
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [endpoint, extract, reload]);

  if (loading) return <Card className="p-5"><Spinner /></Card>;
  if (error) {
    return (
      <Card className="p-5">
        <ErrorState
          message={messageOf(error, 'Could not load records')}
          onRetry={() => setReload((value) => value + 1)}
        />
      </Card>
    );
  }
  return (
    <Card className="p-5">
      <DataTable
        columns={columns}
        rows={rows}
        empty={{ icon: Icon, title: t('noRecords'), hint: hint || t('noDataHint') }}
      />
    </Card>
  );
}
