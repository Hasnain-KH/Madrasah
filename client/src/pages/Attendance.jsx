import { useEffect, useState } from 'react';
import { CalendarCheck, CalendarDays, ClipboardCheck, School, Search, SlidersHorizontal, UserRound } from 'lucide-react';
import * as api from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../context/I18nContext.jsx';
import {
  Badge, Card, ConfirmDialog, DataTable, ErrorState, Field, Modal, ModalFooter,
  PageHeader, Pagination, StatCard, Toolbar,
} from '../components/Ui.jsx';
import notify, { messageOf } from '../utils/feedback.js';

const statuses = ['present', 'absent', 'late', 'leave', 'half_day'];

export default function Attendance() {
  const { role } = useAuth();
  const { t } = useI18n();
  const isStaff = role === 'admin' || role === 'teacher';
  const [result, setResult] = useState({ data: [], meta: null });
  const [filters, setFilters] = useState({ date: '', status: '', page: 1 });
  const [classes, setClasses] = useState([]);
  const [classId, setClassId] = useState('');
  const [classStudents, setClassStudents] = useState([]);
  const [markDate, setMarkDate] = useState(new Date().toISOString().slice(0, 10));
  const [entries, setEntries] = useState({});
  const [modal, setModal] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = () => {
    setLoading(true);
    setError(null);
    api.getMeta('/attendance', filters)
      .then(setResult)
      .catch(setError)
      .finally(() => setLoading(false));
  };
  useEffect(() => { load(); }, [filters.date, filters.status, filters.page]);

  useEffect(() => {
    if (!isStaff) return;
    api.get('/classes?limit=200').then((r) => setClasses(r.data || r)).catch(() => {});
  }, [isStaff]);

  const loadClassStudents = async (id) => {
    setClassId(id);
    if (!id) return setClassStudents([]);
    try {
      const response = await api.get(`/classes/${id}/students?limit=200`);
      setClassStudents(response.data || response);
    } catch {
      setClassStudents([]);
    }
  };

  const submitAttendance = async () => {
    if (saving) return;
    setSaving(true);
    const payload = {
      date: markDate,
      classId,
      entries: classStudents.map((student) => ({
        student: student._id,
        status: entries[student._id] || 'present',
      })),
    };
    try {
      await api.post('/attendance/bulk', payload);
      notify.success(t('attendanceSaved'));
      setConfirmOpen(false);
      load();
    } catch (err) {
      notify.error(t('actionFailed'), messageOf(err, 'Could not save attendance'));
    } finally {
      setSaving(false);
    }
  };

  const selectedClassName = classes.find((item) => item._id === classId)?.name || t('class');

  const columns = [
    {
      key: 'student', header: t('students'),
      render: (row) => (
        <div className="flex min-w-0 items-center gap-3">
          <span className="icon-tile h-9 w-9 bg-brand-50 text-brand-700"><UserRound className="h-4 w-4" /></span>
          <div className="min-w-0">
            <p className="font-semibold text-ink-800">{row.student?.firstName} {row.student?.lastName}</p>
            <p className="text-xs text-ink-500">{row.student?.admissionNumber}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'date', header: t('date'),
      render: (row) => (
        <span className="flex items-center gap-2 whitespace-nowrap">
          <CalendarDays className="h-4 w-4 text-ink-400" />
          {new Date(row.date).toLocaleDateString()}
        </span>
      ),
    },
    { key: 'status', header: t('status'), render: (row) => <Badge value={row.status} /> },
    {
      key: 'className', header: t('class'),
      render: (row) => (
        <span className="flex items-center gap-2">
          <School className="h-4 w-4 text-ink-400" />
          {row.className || '—'}
        </span>
      ),
    },
    { key: 'teacher', header: t('teachers'), render: (row) => row.teacher?.name || '—' },
    { key: 'remarks', header: t('remarks'), render: (row) => row.remarks || '—' },
  ];

  const present = result.data.filter((item) => ['present', 'late', 'half_day'].includes(item.status)).length;
  const absent = result.data.filter((item) => item.status === 'absent').length;

  return (
    <div>
      <PageHeader
        title={t('attendance')}
        eyebrow={t('dailyTracking')}
        subtitle={t('attendanceHint')}
        icon={CalendarCheck}
      >
        {isStaff && (
          <button className="btn-primary" onClick={() => setModal(true)}>
            <ClipboardCheck className="h-4 w-4" /> {t('markAttendance')}
          </button>
        )}
      </PageHeader>

      <div className="mb-5 grid gap-4 sm:grid-cols-3">
        <StatCard icon={CalendarCheck} label={t('recordsInView')} value={result.meta?.total ?? result.data.length} />
        <StatCard icon={ClipboardCheck} label={t('present')} value={present} tone="sky" />
        <StatCard icon={CalendarCheck} label={t('absent')} value={absent} tone="rose" />
      </div>

      <Card className="p-4 sm:p-5">
        <Toolbar>
          <span className="icon-tile h-9 w-9 bg-brand-50 text-brand-700"><Search className="h-4 w-4" /></span>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-ink-400" />
            <input
              className="input w-full min-w-[160px] max-w-[190px]"
              aria-label={t('date')}
              type="date"
              value={filters.date}
              onChange={(e) => setFilters({ ...filters, date: e.target.value, page: 1 })}
            />
            <select
              className="input w-full min-w-[160px] max-w-[190px]"
              aria-label={t('status')}
              value={filters.status}
              onChange={(e) => setFilters({ ...filters, status: e.target.value, page: 1 })}
            >
              <option value="">{t('allStatuses')}</option>
              {statuses.map((status) => <option key={status} value={status}>{status.replaceAll('_', ' ')}</option>)}
            </select>
          </div>
        </Toolbar>
        {error ? <ErrorState message={messageOf(error, t('actionFailed'))} onRetry={load} /> : (
          <>
            <DataTable
              columns={columns}
              rows={result.data}
              loading={loading}
              empty={{
                icon: CalendarCheck,
                title: t('noRecords'),
                hint: t('attendanceFilterHint'),
              }}
            />
            <Pagination meta={result.meta} onChange={(page) => setFilters({ ...filters, page })} />
          </>
        )}
      </Card>

      <Modal
        open={modal}
        onClose={() => setModal(false)}
        title={`${t('markAttendance')} — ${t('attendance')}`}
        description={t('markAttendanceDescription')}
        wide
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('date')}>
            <input className="input" type="date" value={markDate} onChange={(e) => setMarkDate(e.target.value)} />
          </Field>
          <Field label={t('classes')}>
            <select className="input" value={classId} onChange={(e) => loadClassStudents(e.target.value)}>
              <option value="">{t('selectClass')}</option>
              {classes.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}
            </select>
          </Field>
        </div>
        <div className="mt-5 flex items-center gap-2 text-sm font-semibold text-ink-700">
          <span className="icon-tile h-8 w-8 bg-brand-50 text-brand-700"><UserRound className="h-4 w-4" /></span>
          <span className="min-w-0">{classStudents.length} {t('students')}</span>
        </div>
        <div className="mt-3 max-h-80 overflow-y-auto rounded-xl border border-line">
          {classStudents.length === 0 && (
            <p className="p-5 text-center text-sm text-ink-500">{t('selectEnrolledClass')}</p>
          )}
          {classStudents.map((student) => (
            <div key={student._id} className="flex flex-wrap items-center justify-between gap-2 border-b border-line py-2.5 pe-3 ps-3 last:border-0">
              <div className="flex min-w-0 items-center gap-2">
                <span className="icon-tile h-8 w-8 bg-surface-muted text-ink-500"><UserRound className="h-4 w-4" /></span>
                <span className="text-sm font-medium text-ink-700">
                  {student.firstName} {student.lastName}
                  <span className="ms-2 text-xs font-normal text-ink-400">{student.admissionNumber}</span>
                </span>
              </div>
              <select
                className="input w-full max-w-[140px] py-1.5"
                aria-label={`${student.firstName} ${student.lastName}`}
                value={entries[student._id] || 'present'}
                onChange={(e) => setEntries({ ...entries, [student._id]: e.target.value })}
              >
                {statuses.map((status) => <option key={status} value={status}>{status.replaceAll('_', ' ')}</option>)}
              </select>
            </div>
          ))}
        </div>
        <ModalFooter>
          <button className="btn-secondary" onClick={() => setModal(false)}>{t('cancel')}</button>
          <button
            className="btn-primary"
            disabled={!classId || !classStudents.length}
            onClick={() => { setModal(false); setConfirmOpen(true); }}
          >
            <ClipboardCheck className="h-4 w-4" /> {t('save')} · {t('attendance')}
          </button>
        </ModalFooter>
      </Modal>

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => { setConfirmOpen(false); setModal(true); }}
        onConfirm={submitAttendance}
        title={t('bulkAttendanceTitle')}
        description={t('bulkAttendanceDescription')}
        recordName={`${markDate || t('date')} / ${selectedClassName} / ${classStudents.length} ${t('records')}`}
        confirmLabel={t('save')}
        cancelLabel={t('cancel')}
        tone="info"
        busy={saving}
      />
    </div>
  );
}
