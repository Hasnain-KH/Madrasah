import { useEffect, useState } from 'react';
import {
  CalendarDays, CheckCircle2, Clock3, Download, Pencil, Plus, Search,
  SlidersHorizontal, XCircle,
} from 'lucide-react';
import * as api from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../context/I18nContext.jsx';
import {
  Badge, Card, DataTable, ErrorState, Field, Modal, ModalFooter, PageHeader,
  Pagination, PromptDialog, StatCard, Toolbar,
} from '../components/Ui.jsx';
import notify, { messageOf } from '../utils/feedback.js';

const eventTypes = ['holiday', 'examination', 'madrasa_event', 'academic_activity'];
const roleOptions = ['admin', 'teacher', 'parent'];
const emptyEvent = {
  title: '', description: '', type: 'holiday', startDate: '', endDate: '',
  allDay: true, audience: ['admin', 'teacher', 'parent'], classId: '', academicYear: '',
};
const asList = (result) => (Array.isArray(result) ? result : result?.data || []);
const formatDate = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString();
};

export default function Calendar() {
  const { role } = useAuth();
  const { t } = useI18n();
  const isAdmin = role === 'admin';
  const [result, setResult] = useState({ data: [], meta: null });
  const [upcoming, setUpcoming] = useState([]);
  const [cancelled, setCancelled] = useState([]);
  const [filters, setFilters] = useState({
    page: 1, limit: 20, type: '', classId: '', academicYear: '', from: '', to: '',
  });
  const [classes, setClasses] = useState([]);
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState(emptyEvent);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const filterParams = () => {
    const params = {};
    if (filters.type) params.type = filters.type;
    if (filters.classId) params.classId = filters.classId;
    if (filters.academicYear) params.academicYear = filters.academicYear;
    if (filters.from) params.from = filters.from;
    if (filters.to) params.to = filters.to;
    return params;
  };

  const load = () => {
    setLoading(true);
    setError(null);
    return api.getMeta('/calendar', filters)
      .then(setResult)
      .catch(setError)
      .finally(() => setLoading(false));
  };

  const loadUpcoming = () => api.get('/calendar/upcoming', filterParams())
    .then(asList)
    .then(setUpcoming)
    .catch(() => setUpcoming([]));

  useEffect(() => {
    load();
    loadUpcoming();
  }, [filters.page, filters.type, filters.classId, filters.academicYear, filters.from, filters.to]);

  useEffect(() => {
    if (role === 'parent') return;
    api.get('/classes?limit=200').then(asList).then(setClasses).catch(() => setClasses([]));
  }, [role]);

  const toggleAudience = (value) => {
    setForm((current) => ({
      ...current,
      audience: current.audience.includes(value)
        ? current.audience.filter((item) => item !== value)
        : [...current.audience, value],
    }));
  };

  const openModal = (row) => {
    if (row) {
      setForm({
        ...emptyEvent,
        ...row,
        startDate: row.startDate ? row.startDate.slice(0, 10) : '',
        endDate: row.endDate ? row.endDate.slice(0, 10) : '',
        classId: row.class?._id || row.class || '',
        audience: row.audience?.length ? row.audience : ['admin', 'teacher', 'parent'],
      });
      setModal({ mode: 'edit', row });
    } else {
      setForm(emptyEvent);
      setModal({ mode: 'create' });
    }
  };

  const save = async (event) => {
    event.preventDefault();
    if (busy) return;
    if (new Date(form.startDate) > new Date(form.endDate || form.startDate)) {
      notify.error(t('actionFailed'), t('genericError'));
      return;
    }
    if (!form.audience.length) {
      notify.error(t('actionFailed'), t('audience'));
      return;
    }
    setBusy(true);
    try {
      const payload = {
        title: form.title.trim(),
        description: form.description || '',
        type: form.type,
        startDate: form.startDate,
        endDate: form.endDate || form.startDate,
        allDay: form.allDay,
        audience: form.audience,
      };
      if (form.classId) payload.classId = form.classId;
      if (form.academicYear.trim()) payload.academicYear = form.academicYear.trim();
      if (modal.mode === 'edit') {
        await api.patch(`/calendar/${modal.row._id}`, payload);
      } else {
        await api.post('/calendar', payload);
      }
      notify.success(modal.mode === 'edit' ? t('updated') : t('created'), t('calendar'));
      setModal(null);
      load();
      loadUpcoming();
    } catch (err) {
      notify.error(t('actionFailed'), messageOf(err, t('genericError')));
    } finally {
      setBusy(false);
    }
  };

  const cancelEvent = async (reason) => {
    if (!cancelTarget || busy) return;
    if (reason.length < 3) {
      notify.error(t('actionFailed'), t('reason'));
      return;
    }
    setBusy(true);
    try {
      const response = await api.post(`/calendar/${cancelTarget._id}/cancel`, { reason });
      setCancelled((items) => [response, ...items.filter((item) => String(item._id) !== String(response._id))]);
      notify.success(t('updated'), t('calendar'));
      setCancelTarget(null);
      load();
      loadUpcoming();
    } catch (err) {
      notify.error(t('actionFailed'), messageOf(err, t('genericError')));
    } finally {
      setBusy(false);
    }
  };

  const exportPdf = async () => {
    try {
      await api.download('/calendar/export/pdf', filterParams(), 'academic-calendar.pdf');
    } catch (err) {
      notify.error(t('exportFailed'), messageOf(err, t('genericError')));
    }
  };

  const columns = [
    {
      key: 'title', header: t('title'),
      render: (row) => (
        <div className="min-w-0">
          <p className="font-semibold text-ink-800">{row.title}</p>
          <p className="truncate text-xs text-ink-500">{row.description || '—'}</p>
        </div>
      ),
    },
    {
      key: 'date', header: t('date'),
      render: (row) => `${formatDate(row.startDate)} — ${formatDate(row.endDate)}`,
    },
    { key: 'type', header: t('eventType'), render: (row) => String(row.type || '').replaceAll('_', ' ') },
    { key: 'class', header: t('class'), render: (row) => row.class?.name || '—' },
    {
      key: 'audience', header: t('audience'),
      render: (row) => (row.audience || []).map((item) => t(item)).join(', ') || '—',
    },
    { key: 'status', header: t('status'), render: (row) => <Badge value={row.status} /> },
    ...(isAdmin ? [{
      key: 'actions', header: t('actions'),
      render: (row) => (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary btn-sm" onClick={() => openModal(row)}>
            <Pencil className="h-3.5 w-3.5" /> {t('edit')}
          </button>
          <button type="button" className="btn-danger btn-sm" onClick={() => setCancelTarget(row)}>
            <XCircle className="h-3.5 w-3.5" /> {t('cancel')}
          </button>
        </div>
      ),
    }] : []),
  ];

  return (
    <div>
      <PageHeader
        title={t('calendar')}
        eyebrow={t('advanced')}
        subtitle={t('calendarHint')}
        icon={CalendarDays}
      >
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary" onClick={exportPdf}>
            <Download className="h-4 w-4" /> {t('exportPdf')}
          </button>
          {isAdmin && (
            <button type="button" className="btn-primary" onClick={() => openModal(null)}>
              <Plus className="h-4 w-4" /> {t('create')} — {t('calendar')}
            </button>
          )}
        </div>
      </PageHeader>

      <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={CalendarDays} label={t('upcoming')} value={upcoming.length} />
        <StatCard icon={CheckCircle2} label={t('records')} value={result.meta?.total ?? result.data.length} tone="sky" />
        <StatCard icon={Clock3} label={t('cancel')} value={cancelled.length} tone="rose" />
      </div>

      <Card className="p-4 sm:p-5">
        <Toolbar>
          <span className="icon-tile h-9 w-9 bg-brand-50 text-brand-700"><Search className="h-4 w-4" /></span>
          <select
            className="input w-full sm:w-auto"
            aria-label={t('eventType')}
            value={filters.type}
            onChange={(event) => setFilters({ ...filters, type: event.target.value, page: 1 })}
          >
            <option value="">{t('all')} — {t('eventType')}</option>
            {eventTypes.map((type) => <option key={type} value={type}>{type.replaceAll('_', ' ')}</option>)}
          </select>
          <select
            className="input w-full sm:w-auto"
            aria-label={t('class')}
            value={filters.classId}
            onChange={(event) => setFilters({ ...filters, classId: event.target.value, page: 1 })}
          >
            <option value="">{t('all')} — {t('classes')}</option>
            {classes.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}
          </select>
          <input
            className="input w-full sm:w-auto"
            aria-label={t('academicYear')}
            placeholder={t('academicYear')}
            value={filters.academicYear}
            onChange={(event) => setFilters({ ...filters, academicYear: event.target.value, page: 1 })}
          />
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <SlidersHorizontal className="h-4 w-4 text-ink-400" />
            <input
              type="date"
              className="input w-full sm:w-auto"
              aria-label={t('from')}
              value={filters.from}
              onChange={(event) => setFilters({ ...filters, from: event.target.value, page: 1 })}
            />
            <input
              type="date"
              className="input w-full sm:w-auto"
              aria-label={t('to')}
              value={filters.to}
              onChange={(event) => setFilters({ ...filters, to: event.target.value, page: 1 })}
            />
          </div>
          <Badge value={`${result.meta?.total ?? result.data.length} ${t('records')}`} />
        </Toolbar>
        {error ? <ErrorState message={messageOf(error, t('actionFailed'))} onRetry={load} /> : (
          <>
            <DataTable
              columns={columns}
              rows={result.data}
              loading={loading}
              empty={{ icon: CalendarDays, title: t('noRecords'), hint: t('calendarHint') }}
            />
            <Pagination meta={result.meta} onChange={(page) => setFilters({ ...filters, page })} />
          </>
        )}
        {cancelled.length > 0 && (
          <div className="mt-5 border-t border-line pt-4">
            <p className="mb-2 text-sm font-bold text-ink-800">{t('cancel')}</p>
            <DataTable
              columns={columns.filter((column) => column.key !== 'actions')}
              rows={cancelled}
              empty={{ icon: CalendarDays, title: t('noRecords'), hint: t('calendarHint') }}
            />
          </div>
        )}
      </Card>

      <Modal
        open={Boolean(modal)}
        onClose={() => setModal(null)}
        title={modal?.mode === 'edit' ? t('edit') : t('create')}
        description={t('calendarHint')}
        wide
      >
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={save}>
          <Field label={t('title')} className="sm:col-span-2" required>
            <input className="input" value={form.title} maxLength={200} onChange={(event) => setForm({ ...form, title: event.target.value })} required />
          </Field>
          <Field label={t('eventType')} required>
            <select className="input" value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value })} required>
              {eventTypes.map((type) => <option key={type} value={type}>{type.replaceAll('_', ' ')}</option>)}
            </select>
          </Field>
          <Field label={t('academicYear')}>
            <input className="input" value={form.academicYear} maxLength={20} onChange={(event) => setForm({ ...form, academicYear: event.target.value })} />
          </Field>
          <Field label={t('from')} required>
            <input type="date" className="input" value={form.startDate} onChange={(event) => setForm({ ...form, startDate: event.target.value })} required />
          </Field>
          <Field label={t('to')} required>
            <input type="date" className="input" value={form.endDate} onChange={(event) => setForm({ ...form, endDate: event.target.value })} required />
          </Field>
          <Field label={t('class')}>
            <select className="input" value={form.classId} onChange={(event) => setForm({ ...form, classId: event.target.value })}>
              <option value="">—</option>
              {classes.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}
            </select>
          </Field>
          <Field label={t('allTime')}>
            <input type="checkbox" className="h-4 w-4" checked={form.allDay} onChange={(event) => setForm({ ...form, allDay: event.target.checked })} />
          </Field>
          <Field label={t('audience')} className="sm:col-span-2" required>
            <div className="flex flex-wrap gap-4">
              {roleOptions.map((item) => (
                <label key={item} className="flex items-center gap-2 text-sm text-ink-700">
                  <input type="checkbox" className="h-4 w-4" checked={form.audience.includes(item)} onChange={() => toggleAudience(item)} />
                  {t(item)}
                </label>
              ))}
            </div>
          </Field>
          <Field label={t('description')} className="sm:col-span-2">
            <textarea className="textarea" rows={3} value={form.description} maxLength={2000} onChange={(event) => setForm({ ...form, description: event.target.value })} />
          </Field>
          <ModalFooter className="sm:col-span-2">
            <button type="button" className="btn-secondary" onClick={() => setModal(null)}>{t('cancel')}</button>
            <button type="submit" className="btn-primary" disabled={busy}>{busy ? t('loading') : t('save')}</button>
          </ModalFooter>
        </form>
      </Modal>

      <PromptDialog
        open={Boolean(cancelTarget)}
        onClose={() => { if (!busy) setCancelTarget(null); }}
        onConfirm={cancelEvent}
        title={t('cancel')}
        description={cancelTarget ? `${t('calendar')} — ${cancelTarget.title}` : undefined}
        label={t('reason')}
        placeholder={t('reason')}
        confirmLabel={t('cancel')}
        multiline
        busy={busy}
      />
    </div>
  );
}
