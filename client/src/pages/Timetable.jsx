import { useEffect, useState } from 'react';
import { CalendarDays, Clock3, Download, Plus, Search, Trash2 } from 'lucide-react';
import * as api from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../context/I18nContext.jsx';
import {
  Badge, Card, ConfirmDialog, DataTable, ErrorState, Field, Modal, ModalFooter,
  PageHeader, Pagination, Toolbar,
} from '../components/Ui.jsx';
import notify, { messageOf } from '../utils/feedback.js';

const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const emptyForm = {
  class: '', teacher: '', subject: '', dayOfWeek: '1', period: '1',
  startTime: '08:00', endTime: '09:00', academicYear: '', room: '', notes: '',
};
const asList = (result) => (Array.isArray(result) ? result : result?.data || []);

export default function Timetable() {
  const { role } = useAuth();
  const { t } = useI18n();
  const canEdit = role === 'admin';
  const [result, setResult] = useState({ data: [], meta: null });
  const [filters, setFilters] = useState({ page: 1, limit: 20, classId: '', dayOfWeek: '' });
  const [classes, setClasses] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [removeId, setRemoveId] = useState(null);

  const load = () => {
    setLoading(true);
    setError(null);
    return api.getMeta('/timetable', filters)
      .then(setResult)
      .catch(setError)
      .finally(() => setLoading(false));
  };
  useEffect(() => { load(); }, [filters.page, filters.classId, filters.dayOfWeek]);
  useEffect(() => {
    if (!canEdit) return;
    Promise.all([
      api.get('/classes?limit=200').then(asList).catch(() => []),
      api.get('/teachers?limit=200').then(asList).catch(() => []),
    ]).then(([classRows, teacherRows]) => {
      setClasses(classRows);
      setTeachers(teacherRows);
    });
  }, [canEdit]);

  const save = async (event) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await api.post('/timetable', {
        ...form,
        dayOfWeek: Number(form.dayOfWeek),
        period: Number(form.period),
        academicYear: form.academicYear || undefined,
        room: form.room || undefined,
        notes: form.notes || undefined,
      });
      notify.success(t('saved'), `${t('timetable')} — ${form.subject}`);
      setModal(false);
      setForm(emptyForm);
      load();
    } catch (err) {
      notify.error(t('actionFailed'), messageOf(err, t('conflictDetected')));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!removeId) return;
    setBusy(true);
    try {
      await api.del(`/timetable/${removeId}`);
      notify.success(t('updated'), t('timetable'));
      setRemoveId(null);
      load();
    } catch (err) {
      notify.apiError(err);
    } finally {
      setBusy(false);
    }
  };

  const columns = [
    { key: 'day', header: t('dayOfWeek'), render: (row) => days[row.dayOfWeek] || row.dayOfWeek },
    { key: 'period', header: t('period'), render: (row) => row.period },
    { key: 'time', header: t('time'), render: (row) => `${row.startTime} – ${row.endTime}` },
    { key: 'class', header: t('classes'), render: (row) => row.class?.name || '—' },
    { key: 'teacher', header: t('teacher'), render: (row) => row.teacher?.name || '—' },
    { key: 'subject', header: t('subject') },
    { key: 'room', header: t('room'), render: (row) => row.room || '—' },
    ...(canEdit ? [{
      key: 'actions', header: t('actions'),
      render: (row) => (
        <button type="button" className="btn-secondary btn-sm" onClick={() => setRemoveId(row._id)}>
          <Trash2 className="h-3.5 w-3.5" /> {t('delete')}
        </button>
      ),
    }] : []),
  ];

  return (
    <div>
      <PageHeader title={t('timetable')} eyebrow={t('weeklyTimetable')} subtitle={t('timetableHint')} icon={CalendarDays}>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary" onClick={() => api.download('/timetable/export/pdf', filters, 'timetable.pdf')}>
            <Download className="h-4 w-4" /> {t('exportPdf')}
          </button>
          {canEdit && (
            <button type="button" className="btn-primary" onClick={() => setModal(true)}>
              <Plus className="h-4 w-4" /> {t('addPeriod')}
            </button>
          )}
        </div>
      </PageHeader>

      <Card className="p-4 sm:p-5">
        <Toolbar>
          <span className="icon-tile h-9 w-9 bg-brand-50 text-brand-700"><Search className="h-4 w-4" /></span>
          <select className="input w-full max-w-[220px]" aria-label={t('classes')} value={filters.classId}
            onChange={(event) => setFilters({ ...filters, classId: event.target.value, page: 1 })}>
            <option value="">{t('all')} — {t('classes')}</option>
            {classes.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}
          </select>
          <select className="input w-full max-w-[180px]" aria-label={t('dayOfWeek')} value={filters.dayOfWeek}
            onChange={(event) => setFilters({ ...filters, dayOfWeek: event.target.value, page: 1 })}>
            <option value="">{t('all')} — {t('dayOfWeek')}</option>
            {days.map((day, index) => <option key={day} value={index}>{day}</option>)}
          </select>
          <Badge value={`${result.meta?.total ?? result.data.length} ${t('records')}`} />
        </Toolbar>
        {error ? <ErrorState message={messageOf(error, t('actionFailed'))} onRetry={load} /> : (
          <>
            <DataTable columns={columns} rows={result.data} loading={loading}
              empty={{ title: t('timetable'), hint: t('timetableHint'), icon: Clock3 }} />
            <Pagination meta={result.meta} onChange={(page) => setFilters({ ...filters, page })} />
          </>
        )}
      </Card>

      <Modal open={modal} onClose={() => setModal(false)} title={t('addPeriod')} description={t('timetableHint')}>
        <form className="space-y-4" onSubmit={save}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('classes')} required>
              <select className="input" value={form.class} onChange={(e) => setForm({ ...form, class: e.target.value })} required>
                <option value="">—</option>
                {classes.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}
              </select>
            </Field>
            <Field label={t('teacher')} required>
              <select className="input" value={form.teacher} onChange={(e) => setForm({ ...form, teacher: e.target.value })} required>
                <option value="">—</option>
                {teachers.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}
              </select>
            </Field>
            <Field label={t('subject')} required>
              <input className="input" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} required />
            </Field>
            <Field label={t('dayOfWeek')} required>
              <select className="input" value={form.dayOfWeek} onChange={(e) => setForm({ ...form, dayOfWeek: e.target.value })}>
                {days.map((day, index) => <option key={day} value={index}>{day}</option>)}
              </select>
            </Field>
            <Field label={t('period')} required>
              <input type="number" min="1" max="12" className="input" value={form.period} onChange={(e) => setForm({ ...form, period: e.target.value })} required />
            </Field>
            <Field label={t('academicYear')}>
              <input className="input" placeholder="2026/2027" value={form.academicYear} onChange={(e) => setForm({ ...form, academicYear: e.target.value })} />
            </Field>
            <Field label={t('startTime')} required>
              <input type="time" className="input" value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} required />
            </Field>
            <Field label={t('endTime')} required>
              <input type="time" className="input" value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} required />
            </Field>
            <Field label={t('room')}>
              <input className="input" value={form.room} onChange={(e) => setForm({ ...form, room: e.target.value })} />
            </Field>
            <Field label={t('notes')}>
              <input className="input" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </Field>
          </div>
          <ModalFooter>
            <button type="button" className="btn-secondary" onClick={() => setModal(false)}>{t('cancel')}</button>
            <button type="submit" className="btn-primary" disabled={busy}>{busy ? t('loading') : t('save')}</button>
          </ModalFooter>
        </form>
      </Modal>

      <ConfirmDialog open={Boolean(removeId)} onClose={() => setRemoveId(null)} onConfirm={remove}
        title={t('timetable')} description={t('confirmDescription')} confirmLabel={t('delete')} busy={busy} />
    </div>
  );
}
