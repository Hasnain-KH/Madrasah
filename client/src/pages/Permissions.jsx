import { useEffect, useState } from 'react';
import { BookOpenCheck, CheckCircle2, Clock3, Eye, Plus, Search, SlidersHorizontal, UserRound, XCircle } from 'lucide-react';
import * as api from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../context/I18nContext.jsx';
import {
  Badge, Card, DataTable, ErrorState, Field, Modal, ModalFooter, PageHeader, Pagination,
  PromptDialog, StatCard, TextRow, Toolbar,
} from '../components/Ui.jsx';
import notify, { messageOf } from '../utils/feedback.js';

const empty = { student: '', reasonType: 'going_home_early', reason: '', expectedReturnTime: '' };

export default function Permissions() {
  const { role } = useAuth();
  const { t } = useI18n();
  const canRequest = role === 'teacher';
  const [result, setResult] = useState({ data: [], meta: null });
  const [filters, setFilters] = useState({ status: '', page: 1 });
  const [students, setStudents] = useState([]);
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState(empty);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState(null);
  const [decision, setDecision] = useState(null);
  const [deciding, setDeciding] = useState(false);

  const load = () => {
    setError(null);
    setLoading(true);
    return api.getMeta('/permissions', filters)
      .then(setResult)
      .catch(setError)
      .finally(() => setLoading(false));
  };
  useEffect(() => { load(); }, [filters.status, filters.page]);
  useEffect(() => {
    if (canRequest) api.get('/students?limit=200').then((r) => setStudents(r.data || r)).catch(() => {});
  }, [canRequest]);

  const submit = async (event) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const payload = { ...form };
      if (!payload.expectedReturnTime) delete payload.expectedReturnTime;
      await api.post('/permissions', payload);
      notify.success(t('permissionSubmitted'));
      setModal(false);
      setForm(empty);
      load();
    } catch (err) {
      notify.error(t('actionFailed'), messageOf(err, 'Could not submit request'));
    } finally {
      setSaving(false);
    }
  };

  const decide = async (note) => {
    if (deciding || !decision || !note?.trim()) return;
    const { row, status } = decision;
    setDeciding(true);
    try {
      await api.patch(`/permissions/${row._id}/decision`, { status, adminRemarks: note.trim() });
      notify.success(status === 'approved' ? t('approved') : t('rejected'));
      setDecision(null);
      setDetail(null);
      load();
    } catch (err) {
      notify.error(t('actionFailed'), messageOf(err, 'Decision failed'));
    } finally {
      setDeciding(false);
    }
  };

  const columns = [
    { key: 'dateTime', header: t('date'), render: (row) => new Date(row.dateTime).toLocaleString() },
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
    { key: 'reasonType', header: t('reasonType'), render: (row) => row.reasonType?.replaceAll('_', ' ') },
    { key: 'reason', header: t('reason') },
    { key: 'requestedBy', header: t('requestedBy'), render: (row) => row.requestedBy?.name || '—' },
    { key: 'status', header: t('status'), render: (row) => <Badge value={row.status} /> },
    {
      key: 'actions', header: t('actions'),
      render: (row) => (
        <button type="button" className="btn-secondary btn-sm" onClick={() => setDetail(row)}>
          <Eye className="h-3.5 w-3.5" /> {t('view')}
        </button>
      ),
    },
  ];

  const pending = result.data.filter((item) => item.status === 'pending').length;
  const approved = result.data.filter((item) => item.status === 'approved').length;
  const rejected = result.data.filter((item) => item.status === 'rejected').length;

  return (
    <div>
      <PageHeader
        title={t('permissions')}
        eyebrow={t('studentLeavingRequests')}
        subtitle={t('permissionsHint')}
        icon={BookOpenCheck}
      >
        {canRequest && (
          <button className="btn-primary" onClick={() => setModal(true)}>
            <Plus className="h-4 w-4" /> {t('newRequest')}
          </button>
        )}
      </PageHeader>

      <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={BookOpenCheck} label={t('allRequests')} value={result.meta?.total ?? result.data.length} />
        <StatCard icon={Clock3} label={t('pending')} value={pending} tone="amber" />
        <StatCard icon={CheckCircle2} label={t('approved')} value={approved} tone="sky" />
        <StatCard icon={XCircle} label={t('rejected')} value={rejected} tone="rose" />
      </div>

      <Card className="p-4 sm:p-5">
        <Toolbar>
          <span className="icon-tile h-9 w-9 bg-brand-50 text-brand-700"><Search className="h-4 w-4" /></span>
          <div className="flex flex-wrap items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-ink-400" />
            <select
              className="input w-full min-w-[180px] max-w-[200px]"
              aria-label={t('status')}
              value={filters.status}
              onChange={(e) => setFilters({ ...filters, status: e.target.value, page: 1 })}
            >
              <option value="">{t('allStatuses')}</option>
              {['pending', 'approved', 'rejected'].map((status) => <option key={status} value={status}>{status}</option>)}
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
                icon: BookOpenCheck,
                title: t('noRecords'),
                hint: t('permissionFilterHint'),
              }}
            />
            <Pagination meta={result.meta} onChange={(page) => setFilters({ ...filters, page })} />
          </>
        )}
      </Card>

      <Modal
        open={modal}
        onClose={() => setModal(false)}
        title={t('newPermissionRequest')}
        description={t('permissionRequestDescription')}
        wide
      >
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
          <Field label={t('student')} className="sm:col-span-2">
            <select
              className="input"
              required
              value={form.student}
              onChange={(e) => setForm({ ...form, student: e.target.value })}
            >
              <option value="">{t('selectStudent')}</option>
              {students.map((s) => <option key={s._id} value={s._id}>{s.firstName} {s.lastName} — {s.admissionNumber}</option>)}
            </select>
          </Field>
          <Field label="Reason type">
            <select className="input" value={form.reasonType} onChange={(e) => setForm({ ...form, reasonType: e.target.value })}>
              <option value="going_home_early">{t('goingHomeEarly')}</option>
              <option value="temporary_leave">{t('temporaryLeave')}</option>
              <option value="leaving_classroom">{t('leavingClassroom')}</option>
              <option value="other">{t('other')}</option>
            </select>
          </Field>
          <Field label="Expected return time">
            <input
              className="input"
              type="datetime-local"
              value={form.expectedReturnTime}
              onChange={(e) => setForm({ ...form, expectedReturnTime: e.target.value })}
            />
          </Field>
          <Field label="Reason" className="sm:col-span-2">
            <textarea
              className="textarea"
              rows={2}
              required
              value={form.reason}
              onChange={(e) => setForm({ ...form, reason: e.target.value })}
            />
          </Field>
          <ModalFooter className="sm:col-span-2">
            <button type="button" className="btn-secondary" onClick={() => setModal(false)}>{t('cancel')}</button>
            <button type="submit" className="btn-primary" disabled={saving}>
              {saving && <span className="animate-pulse">{t('loading')}</span>}
              {!saving && t('save')}
            </button>
          </ModalFooter>
        </form>
      </Modal>

      <Modal
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title="Permission details"
        description={detail ? `${detail.student?.firstName || ''} ${detail.student?.lastName || ''}` : undefined}
        wide
      >
        {detail && (
          <>
            <div className="grid gap-x-6 sm:grid-cols-2">
              <TextRow label={t('student')} value={`${detail.student?.firstName || ''} ${detail.student?.lastName || ''}`} />
              <TextRow label="Reason type" value={detail.reasonType?.replaceAll('_', ' ')} />
              <TextRow label={t('date')} value={new Date(detail.dateTime).toLocaleString()} />
              <TextRow label="Expected return" value={detail.expectedReturnTime ? new Date(detail.expectedReturnTime).toLocaleString() : '—'} />
              <TextRow label="Requested by" value={detail.requestedBy?.name} />
              <TextRow label={t('status')} value={<Badge value={detail.status} />} />
            </div>
            <div className="mt-3 border-t border-line pt-2">
              <TextRow label="Reason" value={detail.reason} />
              <TextRow label={t('remarks')} value={detail.adminRemarks} />
            </div>
            {role === 'admin' && detail.status === 'pending' && (
              <ModalFooter>
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  disabled={Boolean(decision)}
                  onClick={() => setDecision({ row: detail, status: 'approved' })}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" /> {t('approve')}
                </button>
                <button
                  type="button"
                  className="btn-danger btn-sm"
                  disabled={Boolean(decision)}
                  onClick={() => setDecision({ row: detail, status: 'rejected' })}
                >
                  <XCircle className="h-3.5 w-3.5" /> {t('reject')}
                </button>
              </ModalFooter>
            )}
          </>
        )}
      </Modal>

      <PromptDialog
        open={Boolean(decision)}
        onClose={() => { if (!deciding) setDecision(null); }}
        onConfirm={decide}
        title={decision?.status === 'approved' ? t('approve') : t('reject')}
        description={decision ? `Add remarks for ${decision.row.student?.firstName || ''} ${decision.row.student?.lastName || ''} before recording the decision.` : undefined}
        label={t('remarks')}
        placeholder={t('remarks')}
        confirmLabel={decision?.status === 'approved' ? t('approve') : t('reject')}
        multiline
        busy={deciding}
      />
    </div>
  );
}
