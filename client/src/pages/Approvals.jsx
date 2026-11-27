import { useEffect, useState } from 'react';
import {
  CheckCircle2, ClipboardCheck, Clock3, Eye, FileText, Plus, Search,
  SlidersHorizontal, XCircle,
} from 'lucide-react';
import * as api from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../context/I18nContext.jsx';
import {
  Alert, Badge, Card, DataTable, ErrorState, Field, Modal, ModalFooter,
  PageHeader, Pagination, PromptDialog, StatCard, Tabs, TextRow, Toolbar,
} from '../components/Ui.jsx';
import notify, { messageOf } from '../utils/feedback.js';

const requestTypes = [
  'leave', 'attendance_correction', 'sabaq_correction', 'permission',
  'certificate_approval', 'other',
];
const statuses = ['pending', 'needs_info', 'approved', 'rejected', 'completed'];
const priorities = ['low', 'normal', 'high', 'urgent'];
const emptyForm = {
  type: 'other', title: '', description: '', priority: 'normal',
  dueDate: '', student: '', classId: '', remarks: '',
};
const asList = (result) => (Array.isArray(result) ? result : result?.data || []);
const formatDate = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString();
};

export default function Approvals() {
  const { role } = useAuth();
  const { t } = useI18n();
  const isAdmin = role === 'admin';
  const [tab, setTab] = useState(isAdmin ? 'queue' : 'mine');
  const [queue, setQueue] = useState({ data: [], meta: null });
  const [mine, setMine] = useState({ data: [], meta: null });
  const [queueFilters, setQueueFilters] = useState({
    page: 1, limit: 20, status: '', type: '', priority: '', search: '',
  });
  const [mineFilters, setMineFilters] = useState({ page: 1, limit: 20 });
  const [summary, setSummary] = useState(null);
  const [students, setStudents] = useState([]);
  const [classes, setClasses] = useState([]);
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [detail, setDetail] = useState(null);
  const [decision, setDecision] = useState(null);
  const [deciding, setDeciding] = useState(false);
  const [queueError, setQueueError] = useState(null);
  const [mineError, setMineError] = useState(null);
  const [loadingQueue, setLoadingQueue] = useState(true);
  const [loadingMine, setLoadingMine] = useState(true);

  const sourceLabel = (source) => {
    if (source === 'permission') return t('permissions');
    if (source === 'correction') return t('sabaqReports');
    return t('approvalCenter');
  };

  const loadSummary = () => {
    if (!isAdmin) return Promise.resolve();
    return api.get('/approvals/summary').then(setSummary).catch(() => setSummary(null));
  };

  const loadQueue = () => {
    if (!isAdmin) return Promise.resolve();
    setLoadingQueue(true);
    setQueueError(null);
    return api.getMeta('/approvals', queueFilters)
      .then(setQueue)
      .catch(setQueueError)
      .finally(() => setLoadingQueue(false));
  };

  const loadMine = () => {
    if (isAdmin && tab !== 'mine') return Promise.resolve();
    setLoadingMine(true);
    setMineError(null);
    return api.getMeta('/approvals/mine', mineFilters)
      .then(setMine)
      .catch(setMineError)
      .finally(() => setLoadingMine(false));
  };

  useEffect(() => {
    loadQueue();
    loadSummary();
  }, [isAdmin, queueFilters.page, queueFilters.status, queueFilters.type, queueFilters.priority, queueFilters.search]);

  useEffect(() => {
    loadMine();
  }, [isAdmin, tab, mineFilters.page]);

  useEffect(() => {
    api.get('/students?limit=200').then(asList).then(setStudents).catch(() => setStudents([]));
    if (role === 'admin' || role === 'teacher') {
      api.get('/classes?limit=200').then(asList).then(setClasses).catch(() => setClasses([]));
    }
  }, [role]);

  const submit = async (event) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const payload = {
        type: form.type,
        title: form.title.trim(),
        description: form.description.trim(),
        priority: form.priority,
      };
      if (form.student) payload.student = form.student;
      if (form.classId) payload.classId = form.classId;
      if (form.dueDate) payload.dueDate = form.dueDate;
      if (form.remarks.trim()) payload.remarks = form.remarks.trim();
      await api.post('/approvals', payload);
      notify.success(t('created'), t('submitRequest'));
      setModal(false);
      setForm(emptyForm);
      loadMine();
    } catch (err) {
      notify.error(t('actionFailed'), messageOf(err, t('genericError')));
    } finally {
      setSaving(false);
    }
  };

  const decide = async (remarks) => {
    if (deciding || !decision) return;
    setDeciding(true);
    try {
      const body = { status: decision.status, remarks };
      if (decision.correction) {
        await api.patch(`/approvals/corrections/${decision.row.sourceId || decision.row._id}/decision`, body);
      } else {
        await api.patch(`/approvals/${decision.row._id}/decision`, body);
      }
      notify.success(t('updated'), sourceLabel(decision.correction ? 'correction' : 'approval'));
      setDecision(null);
      setDetail(null);
      loadQueue();
      loadSummary();
    } catch (err) {
      notify.error(t('actionFailed'), messageOf(err, t('genericError')));
    } finally {
      setDeciding(false);
    }
  };

  const startDecision = (row, status, correction = false) => setDecision({ row, status, correction });

  const queueColumns = [
    {
      key: 'title', header: t('title'),
      render: (row) => (
        <div className="min-w-0">
          <p className="font-semibold text-ink-800">{row.title}</p>
          <p className="truncate text-xs text-ink-500">{row.description}</p>
        </div>
      ),
    },
    { key: 'student', header: t('student'), render: (row) => row.student?.name || '—' },
    { key: 'type', header: t('requestType'), render: (row) => <Badge value={row.type} /> },
    { key: 'source', header: t('source'), render: (row) => sourceLabel(row.source) },
    { key: 'priority', header: t('priority'), render: (row) => <Badge value={row.priority} /> },
    { key: 'status', header: t('status'), render: (row) => <Badge value={row.status} /> },
    { key: 'createdAt', header: t('date'), render: (row) => formatDate(row.createdAt) },
    {
      key: 'actions', header: t('actions'),
      render: (row) => (
        <button type="button" className="btn-secondary btn-sm" onClick={() => setDetail(row)}>
          <Eye className="h-3.5 w-3.5" /> {t('view')}
        </button>
      ),
    },
  ];

  const mineColumns = [
    { key: 'title', header: t('title'), render: (row) => <span className="font-semibold text-ink-800">{row.title}</span> },
    { key: 'type', header: t('requestType'), render: (row) => String(row.type || '').replaceAll('_', ' ') },
    { key: 'priority', header: t('priority'), render: (row) => <Badge value={row.priority} /> },
    { key: 'dueDate', header: t('dueDate'), render: (row) => formatDate(row.dueDate) },
    { key: 'status', header: t('status'), render: (row) => <Badge value={row.status} /> },
    { key: 'createdAt', header: t('date'), render: (row) => formatDate(row.createdAt) },
    {
      key: 'actions', header: t('actions'),
      render: (row) => (
        <button type="button" className="btn-secondary btn-sm" onClick={() => setDetail(row)}>
          <Eye className="h-3.5 w-3.5" /> {t('view')}
        </button>
      ),
    },
  ];

  const statusCounts = Object.values(summary?.statuses || {}).reduce((sum, count) => sum + count, 0);
  const urgentCount = (summary?.priorities?.high || 0) + (summary?.priorities?.urgent || 0);

  return (
    <div>
      <PageHeader
        title={t('approvalCenter')}
        eyebrow={t('advanced')}
        subtitle={t('approvalsHint')}
        icon={ClipboardCheck}
      >
        {!isAdmin && (
          <button type="button" className="btn-primary" onClick={() => setModal(true)}>
            <Plus className="h-4 w-4" /> {t('submitRequest')}
          </button>
        )}
      </PageHeader>

      {isAdmin && (
        <>
          <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard icon={ClipboardCheck} label={t('allRequests')} value={statusCounts} />
            <StatCard icon={Clock3} label={t('pending')} value={summary?.pending || 0} tone="amber" />
            <StatCard icon={CheckCircle2} label={t('needsInfo')} value={summary?.statuses?.needs_info || 0} tone="sky" />
            <StatCard icon={FileText} label={t('priority')} value={urgentCount} tone="rose" />
          </div>
          <Tabs
            tabs={[{ key: 'queue', label: t('approvalCenter') }, { key: 'mine', label: t('myRequests') }]}
            active={tab}
            onChange={setTab}
          />
        </>
      )}

      {tab === 'queue' && isAdmin ? (
        <Card className="p-4 sm:p-5">
          <Toolbar>
            <span className="icon-tile h-9 w-9 bg-brand-50 text-brand-700"><Search className="h-4 w-4" /></span>
            <input
              type="search"
              className="input w-full sm:w-auto sm:min-w-56"
              aria-label={t('search')}
              placeholder={t('search')}
              value={queueFilters.search}
              onChange={(event) => setQueueFilters({ ...queueFilters, search: event.target.value, page: 1 })}
            />
            <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
              <SlidersHorizontal className="h-4 w-4 text-ink-400" />
              <select
                className="input w-full sm:w-auto"
                aria-label={t('status')}
                value={queueFilters.status}
                onChange={(event) => setQueueFilters({ ...queueFilters, status: event.target.value, page: 1 })}
              >
                <option value="">{t('allStatuses')}</option>
                {statuses.map((status) => <option key={status} value={status}>{status}</option>)}
              </select>
              <select
                className="input w-full sm:w-auto"
                aria-label={t('requestType')}
                value={queueFilters.type}
                onChange={(event) => setQueueFilters({ ...queueFilters, type: event.target.value, page: 1 })}
              >
                <option value="">{t('all')} — {t('requestType')}</option>
                {requestTypes.map((type) => <option key={type} value={type}>{type}</option>)}
                <option value="permission">{t('permissions')}</option>
                <option value="sabaq_correction">{t('sabaqReports')}</option>
              </select>
              <select
                className="input w-full sm:w-auto"
                aria-label={t('priority')}
                value={queueFilters.priority}
                onChange={(event) => setQueueFilters({ ...queueFilters, priority: event.target.value, page: 1 })}
              >
                <option value="">{t('all')} — {t('priority')}</option>
                {priorities.map((priority) => <option key={priority} value={priority}>{priority}</option>)}
              </select>
            </div>
            <Badge value={`${queue.meta?.total ?? queue.data.length} ${t('records')}`} />
          </Toolbar>
          {queueError ? <ErrorState message={messageOf(queueError, t('actionFailed'))} onRetry={loadQueue} /> : (
            <>
              <DataTable
                columns={queueColumns}
                rows={queue.data}
                loading={loadingQueue}
                empty={{ icon: ClipboardCheck, title: t('noRecords'), hint: t('approvalsHint') }}
              />
              <Pagination meta={queue.meta} onChange={(page) => setQueueFilters({ ...queueFilters, page })} />
            </>
          )}
        </Card>
      ) : (
        <Card className="p-4 sm:p-5">
          <Toolbar>
            <span className="icon-tile h-9 w-9 bg-brand-50 text-brand-700"><ClipboardCheck className="h-4 w-4" /></span>
            <Badge value={`${mine.meta?.total ?? mine.data.length} ${t('records')}`} />
          </Toolbar>
          {mineError ? <ErrorState message={messageOf(mineError, t('actionFailed'))} onRetry={loadMine} /> : (
            <>
              <DataTable
                columns={mineColumns}
                rows={mine.data}
                loading={loadingMine}
                empty={{ icon: ClipboardCheck, title: t('myRequests'), hint: t('approvalsHint') }}
              />
              <Pagination meta={mine.meta} onChange={(page) => setMineFilters({ ...mineFilters, page })} />
            </>
          )}
        </Card>
      )}

      <Modal open={modal} onClose={() => setModal(false)} title={t('submitRequest')} description={t('approvalsHint')} wide>
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={submit}>
          <Field label={t('requestType')} required>
            <select className="input" value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value })} required>
              {requestTypes.map((type) => <option key={type} value={type}>{type}</option>)}
            </select>
          </Field>
          <Field label={t('priority')} required>
            <select className="input" value={form.priority} onChange={(event) => setForm({ ...form, priority: event.target.value })} required>
              {priorities.map((priority) => <option key={priority} value={priority}>{priority}</option>)}
            </select>
          </Field>
          <Field label={t('title')} className="sm:col-span-2" required>
            <input className="input" value={form.title} maxLength={200} onChange={(event) => setForm({ ...form, title: event.target.value })} required />
          </Field>
          <Field label={t('student')}>
            <select className="input" value={form.student} onChange={(event) => setForm({ ...form, student: event.target.value })}>
              <option value="">—</option>
              {students.map((student) => (
                <option key={student._id} value={student._id}>
                  {student.firstName} {student.lastName} — {student.admissionNumber}
                </option>
              ))}
            </select>
          </Field>
          {role !== 'parent' && (
            <Field label={t('class')}>
              <select className="input" value={form.classId} onChange={(event) => setForm({ ...form, classId: event.target.value })}>
                <option value="">—</option>
                {classes.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}
              </select>
            </Field>
          )}
          <Field label={t('dueDate')}>
            <input type="date" className="input" value={form.dueDate} onChange={(event) => setForm({ ...form, dueDate: event.target.value })} />
          </Field>
          <Field label={t('description')} className="sm:col-span-2" required>
            <textarea className="textarea" rows={3} value={form.description} maxLength={2000} onChange={(event) => setForm({ ...form, description: event.target.value })} required />
          </Field>
          <Field label={t('remarks')} className="sm:col-span-2">
            <textarea className="textarea" rows={2} value={form.remarks} maxLength={500} onChange={(event) => setForm({ ...form, remarks: event.target.value })} />
          </Field>
          <ModalFooter className="sm:col-span-2">
            <button type="button" className="btn-secondary" onClick={() => setModal(false)}>{t('cancel')}</button>
            <button type="submit" className="btn-primary" disabled={saving}>{saving ? t('loading') : t('save')}</button>
          </ModalFooter>
        </form>
      </Modal>

      <Modal
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title={detail?.title || t('details')}
        description={detail ? sourceLabel(detail.source) : undefined}
        wide
      >
        {detail && (
          <>
            <div className="grid gap-x-6 sm:grid-cols-2">
              <TextRow label={t('requestType')} value={String(detail.type || '').replaceAll('_', ' ')} />
              <TextRow label={t('status')} value={<Badge value={detail.status} />} />
              <TextRow label={t('priority')} value={<Badge value={detail.priority} />} />
              <TextRow label={t('student')} value={detail.student?.name || '—'} />
              <TextRow label={t('dueDate')} value={formatDate(detail.dueDate)} />
              <TextRow label={t('date')} value={formatDate(detail.createdAt)} />
            </div>
            <div className="mt-3 border-t border-line pt-2">
              <TextRow label={t('description')} value={detail.description} />
              <TextRow label={t('remarks')} value={detail.remarks} />
            </div>
            {isAdmin && ['pending', 'needs_info'].includes(detail.status) && detail.source !== 'permission' && (
              <div className="mt-4">
                <Alert variant="info" title={t('decision')}>{t('approvalsHint')}</Alert>
                <ModalFooter>
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    onClick={() => startDecision(detail, 'approved', detail.source === 'correction')}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> {t('approve')}
                  </button>
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    onClick={() => startDecision(detail, 'needs_info', detail.source === 'correction')}
                  >
                    <FileText className="h-3.5 w-3.5" /> {t('needsInfo')}
                  </button>
                  <button
                    type="button"
                    className="btn-danger btn-sm"
                    onClick={() => startDecision(detail, 'rejected', detail.source === 'correction')}
                  >
                    <XCircle className="h-3.5 w-3.5" /> {t('reject')}
                  </button>
                </ModalFooter>
              </div>
            )}
          </>
        )}
      </Modal>

      <PromptDialog
        open={Boolean(decision)}
        onClose={() => { if (!deciding) setDecision(null); }}
        onConfirm={decide}
        title={decision?.status === 'approved' ? t('approve') : decision?.status === 'rejected' ? t('reject') : t('needsInfo')}
        description={decision ? `${sourceLabel(decision.correction ? 'correction' : 'approval')} — ${decision.row.title}` : undefined}
        label={t('remarks')}
        placeholder={t('remarks')}
        multiline
        busy={deciding}
      />
    </div>
  );
}
