import { useEffect, useState } from 'react';
import {
  CalendarDays, CheckCircle2, ClipboardCheck, Eye, GraduationCap,
  Pencil, Plus, Search, SlidersHorizontal, XCircle,
} from 'lucide-react';
import * as api from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../context/I18nContext.jsx';
import {
  Badge, Card, DataTable, EmptyState, ErrorState, Field, InlineNote,
  Modal, ModalFooter, PageHeader, Pagination, PromptDialog, SectionHeader,
  StatCard, Toolbar,
} from '../components/Ui.jsx';
import notify, { messageOf } from '../utils/feedback.js';

const decisions = ['promote', 'repeat', 'graduate', 'inactive'];
const emptyYear = {
  label: '', startDate: '', endDate: '', isCurrent: false, isClosed: false, notes: '',
};
const emptyPlan = {
  academicYear: '', fromClass: '', toClass: '', decision: 'promote', reason: '',
};
const asList = (result) => (Array.isArray(result) ? result : result?.data || []);
const formatDate = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString();
};

export default function Promotion() {
  const { role } = useAuth();
  const { t } = useI18n();
  const isAdmin = role === 'admin';
  const [years, setYears] = useState([]);
  const [yearsError, setYearsError] = useState(null);
  const [classes, setClasses] = useState([]);
  const [students, setStudents] = useState([]);
  const [studentMeta, setStudentMeta] = useState(null);
  const [studentsError, setStudentsError] = useState(null);
  const [promotions, setPromotions] = useState({ data: [], meta: null });
  const [filters, setFilters] = useState({ page: 1, limit: 20, academicYear: '', decision: '' });
  const [studentQuery, setStudentQuery] = useState('');
  const [plan, setPlan] = useState(emptyPlan);
  const [selected, setSelected] = useState([]);
  const [preview, setPreview] = useState(null);
  const [yearModal, setYearModal] = useState(null);
  const [yearForm, setYearForm] = useState(emptyYear);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  const decisionLabel = (decision) => {
    if (decision === 'repeat') return t('repeatClass');
    if (decision === 'graduate') return t('graduate');
    if (decision === 'inactive') return t('markInactive');
    return t('promoteStudents');
  };

  const loadYears = () => {
    if (!isAdmin) return Promise.resolve();
    return api.get('/promotion/academic-years')
      .then((result) => {
        const rows = asList(result);
        setYears(rows);
        setYearsError(null);
        setPlan((current) => ({
          ...current,
          academicYear: current.academicYear || rows.find((item) => item.isCurrent)?.label || rows[0]?.label || '',
        }));
      })
      .catch(setYearsError);
  };

  const loadStudents = () => {
    if (!isAdmin) return Promise.resolve();
    const params = { limit: 200 };
    if (plan.fromClass) params.classId = plan.fromClass;
    if (studentQuery.trim()) params.search = studentQuery.trim();
    return api.getMeta('/students', params)
      .then(({ data, meta }) => {
        setStudents(data);
        setStudentMeta(meta);
        setStudentsError(null);
        setSelected([]);
        setPreview(null);
      })
      .catch((err) => {
        setStudents([]);
        setStudentMeta(null);
        setStudentsError(err);
      });
  };

  const loadPromotions = () => {
    if (!isAdmin) return Promise.resolve();
    setLoading(true);
    return api.getMeta('/promotion', filters)
      .then(setPromotions)
      .catch(() => setPromotions({ data: [], meta: null }))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (!isAdmin) return undefined;
    loadYears();
    api.get('/classes?limit=200').then(asList).then(setClasses).catch(() => setClasses([]));
    return undefined;
  }, [isAdmin]);

  useEffect(() => {
    loadStudents();
  }, [isAdmin, plan.fromClass, studentQuery]);

  useEffect(() => {
    loadPromotions();
  }, [isAdmin, filters.page, filters.academicYear, filters.decision]);

  const buildPayload = () => ({
    academicYear: plan.academicYear.trim(),
    decision: plan.decision,
    studentIds: selected,
    ...(plan.fromClass ? { fromClass: plan.fromClass } : {}),
    ...(plan.toClass ? { toClass: plan.toClass } : {}),
    ...(plan.reason.trim() ? { reason: plan.reason.trim() } : {}),
  });

  const runPreview = async () => {
    if (busy) return;
    if (!plan.academicYear.trim() || !selected.length) {
      notify.error(t('actionFailed'), t('selectStudent'));
      return;
    }
    setBusy(true);
    try {
      const result = await api.post('/promotion/preview', buildPayload());
      setPreview(result);
      notify.success(t('preview'), t('promotion'));
    } catch (err) {
      setPreview(null);
      notify.error(t('actionFailed'), messageOf(err, t('genericError')));
    } finally {
      setBusy(false);
    }
  };

  const commit = async (value) => {
    if (value !== 'CONFIRM') {
      notify.error(t('actionFailed'), t('confirmDescription'));
      return;
    }
    if (!preview?.eligible?.length || busy) return;
    setBusy(true);
    try {
      const result = await api.post('/promotion/commit', { ...buildPayload(), confirm: 'CONFIRM' });
      notify.success(t('updated'), `${t('historyPreserved')} · ${result?.promoted ?? 0}`);
      setConfirmOpen(false);
      setPreview(null);
      setSelected([]);
      loadPromotions();
      loadStudents();
    } catch (err) {
      notify.error(t('actionFailed'), messageOf(err, t('genericError')));
    } finally {
      setBusy(false);
    }
  };

  const openYearModal = (row) => {
    setYearModal(row ? { mode: 'edit', row } : { mode: 'create' });
    setYearForm(row ? {
      label: row.label || '',
      startDate: row.startDate ? row.startDate.slice(0, 10) : '',
      endDate: row.endDate ? row.endDate.slice(0, 10) : '',
      isCurrent: Boolean(row.isCurrent),
      isClosed: Boolean(row.isClosed),
      notes: row.notes || '',
    } : emptyYear);
  };

  const saveYear = async (event) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const payload = {
        label: yearForm.label.trim(),
        startDate: yearForm.startDate,
        endDate: yearForm.endDate,
        isCurrent: yearForm.isCurrent,
        isClosed: yearForm.isClosed,
      };
      if (yearForm.notes.trim()) payload.notes = yearForm.notes.trim();
      if (yearModal.mode === 'edit') {
        await api.patch(`/promotion/academic-years/${yearModal.row._id}`, payload);
      } else {
        await api.post('/promotion/academic-years', payload);
      }
      notify.success(yearModal.mode === 'edit' ? t('updated') : t('created'), t('academicYears'));
      setYearModal(null);
      loadYears();
    } catch (err) {
      notify.error(t('actionFailed'), messageOf(err, t('genericError')));
    } finally {
      setBusy(false);
    }
  };

  const toggleStudent = (id) => {
    setSelected((current) => (
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id]
    ));
    setPreview(null);
  };

  const yearColumns = [
    { key: 'label', header: t('academicYear'), render: (row) => <span className="font-semibold text-ink-800">{row.label}</span> },
    { key: 'from', header: t('from'), render: (row) => formatDate(row.startDate) },
    { key: 'to', header: t('to'), render: (row) => formatDate(row.endDate) },
    { key: 'current', header: t('status'), render: (row) => <Badge value={row.isCurrent ? 'active' : 'inactive'} /> },
    { key: 'closed', header: t('close'), render: (row) => (row.isClosed ? t('close') : '—') },
    {
      key: 'actions', header: t('actions'),
      render: (row) => (
        <button type="button" className="btn-secondary btn-sm" onClick={() => openYearModal(row)}>
          <Pencil className="h-3.5 w-3.5" /> {t('edit')}
        </button>
      ),
    },
  ];

  const historyColumns = [
    { key: 'student', header: t('student'), render: (row) => `${row.student?.firstName || ''} ${row.student?.lastName || ''}`.trim() || '—' },
    { key: 'academicYear', header: t('academicYear') },
    { key: 'decision', header: t('decision'), render: (row) => decisionLabel(row.decision) },
    { key: 'fromClass', header: t('fromClass'), render: (row) => row.fromClass?.name || '—' },
    { key: 'toClass', header: t('toClass'), render: (row) => row.toClass?.name || '—' },
    { key: 'status', header: t('status'), render: (row) => <Badge value={row.status} /> },
    { key: 'performedBy', header: t('recordedBy'), render: (row) => row.performedBy?.name || '—' },
    { key: 'date', header: t('date'), render: (row) => formatDate(row.performedAt) },
  ];

  if (!isAdmin) {
    return (
      <div>
        <PageHeader title={t('promotion')} eyebrow={t('advanced')} subtitle={t('promotionHint')} icon={GraduationCap} />
        <Card className="p-4 sm:p-5">
          <ErrorState message={t('noPermission')} />
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader title={t('promotion')} eyebrow={t('advanced')} subtitle={t('promotionHint')} icon={GraduationCap}>
        <button type="button" className="btn-primary" onClick={() => openYearModal(null)}>
          <Plus className="h-4 w-4" /> {t('create')} — {t('academicYear')}
        </button>
      </PageHeader>

      <Card className="p-4 sm:p-5">
        <SectionHeader
          title={t('academicYears')}
          subtitle={t('promotionHint')}
          icon={CalendarDays}
        />
        {yearsError ? <ErrorState message={messageOf(yearsError, t('actionFailed'))} onRetry={loadYears} /> : (
          <DataTable
            columns={yearColumns}
            rows={years}
            loading={false}
            empty={{ icon: CalendarDays, title: t('academicYears'), hint: t('promotionHint') }}
          />
        )}
      </Card>

      <Card className="p-4 sm:p-5">
        <SectionHeader title={t('preview')} subtitle={t('promotionHint')} icon={Eye} />
        <InlineNote icon={ClipboardCheck}>{t('historyPreserved')}</InlineNote>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Field label={t('academicYear')} required>
            <select className="input" value={plan.academicYear} onChange={(event) => { setPlan({ ...plan, academicYear: event.target.value }); setPreview(null); }} required>
              <option value="">—</option>
              {years.map((year) => <option key={year._id} value={year.label}>{year.label}</option>)}
            </select>
          </Field>
          <Field label={t('decision')} required>
            <select className="input" value={plan.decision} onChange={(event) => { setPlan({ ...plan, decision: event.target.value }); setPreview(null); }} required>
              {decisions.map((decision) => <option key={decision} value={decision}>{decisionLabel(decision)}</option>)}
            </select>
          </Field>
          <Field label={t('fromClass')}>
            <select className="input" value={plan.fromClass} onChange={(event) => setPlan({ ...plan, fromClass: event.target.value })}>
              <option value="">—</option>
              {classes.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}
            </select>
          </Field>
          <Field label={t('toClass')}>
            <select className="input" value={plan.toClass} onChange={(event) => { setPlan({ ...plan, toClass: event.target.value }); setPreview(null); }} disabled={plan.decision !== 'promote'}>
              <option value="">—</option>
              {classes.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}
            </select>
          </Field>
          <Field label={t('reason')} className="sm:col-span-2 xl:col-span-4">
            <input className="input" value={plan.reason} maxLength={500} onChange={(event) => { setPlan({ ...plan, reason: event.target.value }); setPreview(null); }} />
          </Field>
        </div>

        <div className="mt-5 border-t border-line pt-4">
          <Toolbar>
            <span className="icon-tile h-9 w-9 bg-brand-50 text-brand-700"><Search className="h-4 w-4" /></span>
            <input
              type="search"
              className="input w-full sm:w-auto sm:min-w-56"
              aria-label={t('search')}
              placeholder={t('search')}
              value={studentQuery}
              onChange={(event) => setStudentQuery(event.target.value)}
            />
            <Badge value={`${selected.length} / ${studentMeta?.total ?? students.length} ${t('students')}`} />
            <button type="button" className="btn-secondary" onClick={runPreview} disabled={busy || !selected.length || !plan.academicYear.trim()}>
              <Eye className="h-4 w-4" /> {busy ? t('loading') : t('preview')}
            </button>
          </Toolbar>
          {studentsError ? (
            <ErrorState message={messageOf(studentsError, t('actionFailed'))} onRetry={loadStudents} />
          ) : students.length === 0 ? (
            <EmptyState icon={GraduationCap} title={t('noStudents')} hint={t('selectStudent')} />
          ) : (
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {students.map((student) => (
                <label key={student._id} className="flex items-start gap-3 rounded-xl border border-line bg-surface p-3">
                  <input
                    type="checkbox"
                    className="mt-1 h-4 w-4"
                    checked={selected.includes(student._id)}
                    onChange={() => toggleStudent(student._id)}
                  />
                  <span className="min-w-0">
                    <span className="block break-words text-sm font-semibold text-ink-800">
                      {student.firstName} {student.lastName}
                    </span>
                    <span className="block text-xs text-ink-500">{student.admissionNumber}</span>
                    <span className="block text-xs text-ink-500">
                      {student.currentClass?.name || '—'} · {student.enrollmentStatus || '—'}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          )}
        </div>

        {preview && (
          <div className="mt-5 border-t border-line pt-4">
            <SectionHeader
              title={t('preview')}
              subtitle={`${t('academicYear')}: ${preview.academicYear} · ${t('decision')}: ${decisionLabel(preview.decision)}`}
              icon={Eye}
            />
            <div className="mb-4 grid gap-4 sm:grid-cols-3">
              <StatCard icon={GraduationCap} label={t('students')} value={preview.summary?.total ?? 0} />
              <StatCard icon={CheckCircle2} label={t('eligible')} value={preview.summary?.eligible ?? 0} tone="success" />
              <StatCard icon={XCircle} label={t('blocked')} value={preview.summary?.blocked ?? 0} tone="rose" />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-line bg-surface-muted p-3">
                <p className="mb-2 text-sm font-bold text-ink-800">{t('eligible')}</p>
                {preview.eligible?.length ? preview.eligible.map((item) => (
                  <p key={item.student._id} className="border-t border-line py-2 text-xs text-ink-600 first:border-0">
                    {item.student.name} — {item.student.currentClass}
                  </p>
                )) : <p className="text-xs text-ink-500">—</p>}
              </div>
              <div className="rounded-xl border border-line bg-surface-muted p-3">
                <p className="mb-2 text-sm font-bold text-ink-800">{t('blocked')}</p>
                {preview.blocked?.length ? preview.blocked.map((item) => (
                  <p key={item.student._id} className="border-t border-line py-2 text-xs text-ink-600 first:border-0">
                    {item.student.name} — {item.reason}
                  </p>
                )) : <p className="text-xs text-ink-500">—</p>}
              </div>
            </div>
            <ModalFooter>
              <button type="button" className="btn-primary" disabled={!preview.eligible?.length || busy} onClick={() => setConfirmOpen(true)}>
                <ClipboardCheck className="h-4 w-4" /> {decisionLabel(preview.decision)}
              </button>
            </ModalFooter>
          </div>
        )}
      </Card>

      <Card className="p-4 sm:p-5">
        <SectionHeader
          title={t('promotion')}
          subtitle={t('historyPreserved')}
          icon={ClipboardCheck}
        />
        <Toolbar>
          <span className="icon-tile h-9 w-9 bg-brand-50 text-brand-700"><SlidersHorizontal className="h-4 w-4" /></span>
          <select
            className="input w-full sm:w-auto"
            aria-label={t('academicYear')}
            value={filters.academicYear}
            onChange={(event) => setFilters({ ...filters, academicYear: event.target.value, page: 1 })}
          >
            <option value="">{t('all')} — {t('academicYear')}</option>
            {years.map((year) => <option key={year._id} value={year.label}>{year.label}</option>)}
          </select>
          <select
            className="input w-full sm:w-auto"
            aria-label={t('decision')}
            value={filters.decision}
            onChange={(event) => setFilters({ ...filters, decision: event.target.value, page: 1 })}
          >
            <option value="">{t('all')} — {t('decision')}</option>
            {decisions.map((decision) => <option key={decision} value={decision}>{decisionLabel(decision)}</option>)}
          </select>
          <Badge value={`${promotions.meta?.total ?? promotions.data.length} ${t('records')}`} />
        </Toolbar>
        <DataTable
          columns={historyColumns}
          rows={promotions.data}
          loading={loading}
          empty={{ icon: ClipboardCheck, title: t('noRecords'), hint: t('promotionHint') }}
        />
        <Pagination meta={promotions.meta} onChange={(page) => setFilters({ ...filters, page })} />
      </Card>

      <Modal
        open={Boolean(yearModal)}
        onClose={() => setYearModal(null)}
        title={yearModal?.mode === 'edit' ? t('edit') : t('create')}
        description={t('academicYears')}
      >
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={saveYear}>
          <Field label={t('academicYear')} className="sm:col-span-2" required>
            <input
              className="input"
              value={yearForm.label}
              placeholder="2026/2027"
              maxLength={20}
              onChange={(event) => setYearForm({ ...yearForm, label: event.target.value })}
              required
            />
          </Field>
          <Field label={t('from')} required>
            <input type="date" className="input" value={yearForm.startDate} onChange={(event) => setYearForm({ ...yearForm, startDate: event.target.value })} required />
          </Field>
          <Field label={t('to')} required>
            <input type="date" className="input" value={yearForm.endDate} onChange={(event) => setYearForm({ ...yearForm, endDate: event.target.value })} required />
          </Field>
          <Field label={t('active')}>
            <input type="checkbox" className="h-4 w-4" checked={yearForm.isCurrent} onChange={(event) => setYearForm({ ...yearForm, isCurrent: event.target.checked })} />
          </Field>
          <Field label={t('close')}>
            <input type="checkbox" className="h-4 w-4" checked={yearForm.isClosed} onChange={(event) => setYearForm({ ...yearForm, isClosed: event.target.checked })} />
          </Field>
          <Field label={t('notes')} className="sm:col-span-2">
            <textarea className="textarea" rows={2} value={yearForm.notes} maxLength={500} onChange={(event) => setYearForm({ ...yearForm, notes: event.target.value })} />
          </Field>
          <ModalFooter className="sm:col-span-2">
            <button type="button" className="btn-secondary" onClick={() => setYearModal(null)}>{t('cancel')}</button>
            <button type="submit" className="btn-primary" disabled={busy}>{busy ? t('loading') : t('save')}</button>
          </ModalFooter>
        </form>
      </Modal>

      <PromptDialog
        open={confirmOpen}
        onClose={() => { if (!busy) setConfirmOpen(false); }}
        onConfirm={commit}
        title={t('confirmAction')}
        description={`${t('historyPreserved')} — ${t('confirm')}: CONFIRM`}
        label={t('confirm')}
        placeholder={t('confirm')}
        confirmLabel={t('confirm')}
        busy={busy}
      />
    </div>
  );
}
