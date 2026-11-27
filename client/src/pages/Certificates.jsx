import { useEffect, useState } from 'react';
import {
  Award,
  Download,
  Eye,
  Plus,
  Printer,
  RotateCcw,
  ShieldX,
} from 'lucide-react';
import * as api from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../context/I18nContext.jsx';
import {
  Alert,
  Badge,
  Card,
  ConfirmDialog,
  DataTable,
  EmptyState,
  ErrorState,
  Field,
  Modal,
  ModalFooter,
  PageHeader,
  Pagination,
  PromptDialog,
  Spinner,
  TextRow,
  Toolbar,
} from '../components/Ui.jsx';
import notify, { messageOf } from '../utils/feedback.js';

const asList = (value) => (Array.isArray(value) ? value : value?.data || []);
const fullDate = (value) => (value ? new Date(value).toLocaleString() : '—');
const typeLabel = (value, t) => `${t('category')} — ${String(value || '').replaceAll('_', ' ')}`;
const certificateTypes = [
  'hifz_completion',
  'nazra_completion',
  'para_completion',
  'examination_achievement',
  'general_achievement',
  'custom',
];
const completionTypes = ['hifz_completion', 'nazra_completion'];

const emptyForm = () => ({
  student: '',
  type: 'custom',
  title: '',
  description: '',
  issueDate: '',
  academicYear: String(new Date().getFullYear()),
  signatoryName: '',
  signatoryTitle: '',
  approvalRequest: '',
  paraNumber: '',
  testId: '',
});

export default function Certificates() {
  const { role } = useAuth();
  const { t } = useI18n();
  const canIssue = role === 'admin';
  const canReadDetail = role === 'admin' || role === 'parent';

  const [filters, setFilters] = useState({ page: 1, type: '', status: '' });
  const [result, setResult] = useState({ data: [], meta: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [students, setStudents] = useState([]);
  const [approvals, setApprovals] = useState([]);
  const [completions, setCompletions] = useState([]);
  const [tests, setTests] = useState([]);

  const [issueOpen, setIssueOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [approvalEvidence, setApprovalEvidence] = useState(null);
  const [confirmPayload, setConfirmPayload] = useState(null);

  const [detailOpen, setDetailOpen] = useState(false);
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState(null);
  const [revokeTarget, setRevokeTarget] = useState(null);
  const [reprintTarget, setReprintTarget] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = () => {
    setLoading(true);
    setError(null);
    return api.getMeta('/identity/certificates', filters)
      .then(setResult)
      .catch(setError)
      .finally(() => setLoading(false));
  };

  const loadDetail = (id) => {
    setDetailLoading(true);
    setDetailError(null);
    return api.get(`/identity/certificates/${id}`)
      .then(setDetail)
      .catch(setDetailError)
      .finally(() => setDetailLoading(false));
  };

  useEffect(() => { load(); }, [filters.page, filters.type, filters.status]);
  useEffect(() => {
    if (!canIssue) return;
    Promise.all([
      api.get('/students?limit=200').then(asList).catch(() => []),
      api.get('/approvals?status=approved&type=certificate_approval&limit=200').then(asList).catch(() => []),
      api.get('/para/completions?limit=200').then(asList).catch(() => []),
      api.get('/para/tests?status=completed&limit=200').then(asList).catch(() => []),
    ]).then(([studentRows, approvalRows, completionRows, testRows]) => {
      setStudents(studentRows);
      setApprovals(approvalRows);
      setCompletions(completionRows);
      setTests(testRows);
    });
  }, [canIssue]);

  const studentApprovals = approvals.filter((item) => !form.student || String(item.student?._id || item.student) === String(form.student));
  const studentCompletions = completions.filter((item) => !form.student || String(item.student?._id || item.student) === String(form.student));
  const passedTests = tests.filter((item) => (
    (!form.student || String(item.student?._id || item.student) === String(form.student)) && item.result === 'pass'
  ));

  const chooseApproval = async (id) => {
    setApprovalEvidence(null);
    setForm((current) => ({ ...current, approvalRequest: id }));
    if (!id) return;
    try {
      const request = await api.get(`/approvals/${id}`);
      const completionType = request?.evidence?.completionType || null;
      setApprovalEvidence(completionType);
      setForm((current) => ({
        ...current,
        title: current.title || request.title || '',
        description: current.description || request.description || '',
      }));
      if (!completionType) notify.warning(t('configurationRequired'), t('details'));
    } catch (err) {
      notify.error(t('actionFailed'), messageOf(err, t('genericError')));
    }
  };

  const prepareIssue = (event) => {
    event.preventDefault();
    if (busy) return;
    const payload = {
      student: form.student,
      type: form.type,
      title: form.title.trim(),
      description: form.description.trim(),
      academicYear: form.academicYear.trim(),
      signatoryName: form.signatoryName.trim(),
      signatoryTitle: form.signatoryTitle.trim(),
    };
    if (form.issueDate) payload.issueDate = form.issueDate;

    if (completionTypes.includes(form.type)) {
      if (!form.approvalRequest || !approvalEvidence) {
        notify.error(t('actionFailed'), t('configurationRequired'));
        return;
      }
      payload.approvalRequest = form.approvalRequest;
      payload.evidence = { completionType: approvalEvidence };
    } else if (form.type === 'para_completion') {
      const paraNumber = Number(form.paraNumber);
      if (!Number.isInteger(paraNumber) || paraNumber < 1 || paraNumber > 30) {
        notify.error(t('actionFailed'), t('configurationRequired'));
        return;
      }
      payload.evidence = { paraNumber };
    } else if (form.type === 'examination_achievement') {
      if (!form.testId) {
        notify.error(t('actionFailed'), t('configurationRequired'));
        return;
      }
      payload.evidence = { testId: form.testId };
    }
    setConfirmPayload(payload);
  };

  const issueCertificate = async () => {
    if (busy || !confirmPayload) return;
    setBusy(true);
    try {
      const created = await api.post('/identity/certificates', confirmPayload);
      notify.success(t('created'), `${t('certificateNumber')} — ${created?.certificateNumber || ''}`);
      setIssueOpen(false);
      setConfirmPayload(null);
      setForm(emptyForm());
      setApprovalEvidence(null);
      load();
    } catch (err) {
      notify.error(t('actionFailed'), messageOf(err, t('genericError')));
    } finally {
      setBusy(false);
    }
  };

  const reprint = async () => {
    if (busy || !reprintTarget) return;
    setBusy(true);
    try {
      await api.post(`/identity/certificates/${reprintTarget._id}/reprint`, {});
      notify.success(t('updated'), t('certificateNumber'));
      setReprintTarget(null);
      loadDetail(detail?._id);
      load();
    } catch (err) {
      notify.error(t('actionFailed'), messageOf(err, t('genericError')));
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (reason) => {
    if (busy || !revokeTarget || !reason.trim()) return;
    setBusy(true);
    try {
      await api.patch(`/identity/certificates/${revokeTarget._id}/revoke`, { reason: reason.trim() });
      notify.success(t('updated'), t('revoke'));
      setRevokeTarget(null);
      loadDetail(detail?._id);
      load();
    } catch (err) {
      notify.error(t('actionFailed'), messageOf(err, t('genericError')));
    } finally {
      setBusy(false);
    }
  };

  const downloadPdf = async (certificate) => {
    if (busy) return;
    setBusy(true);
    try {
      await api.download(
        `/identity/certificates/${certificate._id}/pdf`,
        {},
        `certificate-${certificate.certificateNumber || certificate._id}.pdf`,
      );
      notify.success(t('exportPdf'), t('certificateNumber'));
    } catch (err) {
      notify.apiError(err, t('actionFailed'));
    } finally {
      setBusy(false);
    }
  };

  const columns = [
    { key: 'number', header: t('certificateNumber'), render: (row) => row.certificateNumber },
    {
      key: 'student',
      header: t('student'),
      render: (row) => `${row.student?.firstName || ''} ${row.student?.lastName || ''}`.trim() || '—',
    },
    { key: 'type', header: t('category'), render: (row) => typeLabel(row.type, t) },
    { key: 'title', header: t('title') },
    { key: 'date', header: t('date'), render: (row) => fullDate(row.issueDate) },
    { key: 'status', header: t('status'), render: (row) => <Badge value={row.status} /> },
    {
      key: 'actions',
      header: t('actions'),
      render: (row) => canReadDetail ? (
        <button type="button" className="btn-secondary btn-sm" onClick={() => {
          setDetailOpen(true);
          setDetail(null);
          loadDetail(row._id);
        }}
        >
          <Eye className="h-3.5 w-3.5" /> {t('view')}
        </button>
      ) : '—',
    },
  ];

  return (
    <div>
      <PageHeader title={t('certificates')} eyebrow={t('certificateNumber')} subtitle={t('certificatesHint')} icon={Award}>
        {canIssue && (
          <button type="button" className="btn-primary" onClick={() => setIssueOpen(true)}>
            <Plus className="h-4 w-4" /> {t('issueCertificate')}
          </button>
        )}
      </PageHeader>

      <Card className="p-4 sm:p-5">
        <Toolbar>
          <span className="icon-tile h-9 w-9 bg-brand-50 text-brand-700"><Award className="h-4 w-4" /></span>
          <select
            className="input w-full max-w-[240px]"
            aria-label={t('category')}
            value={filters.type}
            onChange={(event) => setFilters({ ...filters, type: event.target.value, page: 1 })}
          >
            <option value="">{t('all')} — {t('category')}</option>
            {certificateTypes.map((type) => <option key={type} value={type}>{typeLabel(type, t)}</option>)}
          </select>
          <select
            className="input w-full max-w-[200px]"
            aria-label={t('status')}
            value={filters.status}
            onChange={(event) => setFilters({ ...filters, status: event.target.value, page: 1 })}
          >
            <option value="">{t('allStatuses')}</option>
            <option value="issued">{t('active')}</option>
            <option value="revoked">{t('revoke')}</option>
          </select>
          <Badge value={`${result.meta?.total ?? result.data.length} ${t('records')}`} />
        </Toolbar>
        {error ? <ErrorState message={messageOf(error, t('actionFailed'))} onRetry={load} /> : (
          <>
            <DataTable
              columns={columns}
              rows={result.data}
              loading={loading}
              empty={{ icon: Award, title: t('noData'), hint: t('certificatesHint') }}
            />
            <Pagination meta={result.meta} onChange={(page) => setFilters({ ...filters, page })} />
          </>
        )}
      </Card>

      <Modal open={issueOpen} onClose={() => { if (!busy) setIssueOpen(false); }} title={t('issueCertificate')} description={t('certificatesHint')} wide>
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={prepareIssue}>
          <Field label={t('student')} className="sm:col-span-2" required>
            <select className="input" value={form.student} required
              onChange={(event) => setForm({ ...form, student: event.target.value, approvalRequest: '', paraNumber: '', testId: '' })}>
              <option value="">{t('selectStudent')}</option>
              {students.map((student) => (
                <option key={student._id} value={student._id}>
                  {student.firstName} {student.lastName} — {student.admissionNumber}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('category')} required>
            <select className="input" value={form.type}
              onChange={(event) => setForm({ ...form, type: event.target.value, approvalRequest: '', paraNumber: '', testId: '' })}>
              {certificateTypes.map((type) => <option key={type} value={type}>{typeLabel(type, t)}</option>)}
            </select>
          </Field>
          <Field label={t('academicYear')} required>
            <input className="input" maxLength={20} value={form.academicYear} onChange={(event) => setForm({ ...form, academicYear: event.target.value })} required />
          </Field>
          <Field label={t('title')} className="sm:col-span-2" required>
            <input className="input" maxLength={200} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} required />
          </Field>
          <Field label={t('description')} className="sm:col-span-2" required>
            <textarea className="textarea" rows={3} maxLength={2000} value={form.description}
              onChange={(event) => setForm({ ...form, description: event.target.value })} required />
          </Field>
          <Field label={t('signatoryName')} required>
            <input className="input" maxLength={120} value={form.signatoryName} onChange={(event) => setForm({ ...form, signatoryName: event.target.value })} required />
          </Field>
          <Field label={t('signatoryTitle')} required>
            <input className="input" maxLength={120} value={form.signatoryTitle} onChange={(event) => setForm({ ...form, signatoryTitle: event.target.value })} required />
          </Field>
          <Field label={t('date')}>
            <input type="date" className="input" value={form.issueDate} onChange={(event) => setForm({ ...form, issueDate: event.target.value })} />
          </Field>

          {completionTypes.includes(form.type) && (
            <Field label={t('details')} className="sm:col-span-2" required>
              <select className="input" value={form.approvalRequest} onChange={(event) => chooseApproval(event.target.value)} required>
                <option value="">{t('selectClass')}</option>
                {studentApprovals.map((item) => (
                  <option key={item._id} value={item._id}>{item.title}</option>
                ))}
              </select>
            </Field>
          )}
          {form.type === 'para_completion' && (
            <Field label={t('para')} className="sm:col-span-2" required>
              <select className="input" value={form.paraNumber} onChange={(event) => setForm({ ...form, paraNumber: event.target.value })} required>
                <option value="">{t('selectStudent')}</option>
                {studentCompletions.map((item) => (
                  <option key={item._id} value={item.paraNumber}>{item.paraNumber}</option>
                ))}
              </select>
            </Field>
          )}
          {form.type === 'examination_achievement' && (
            <Field label={t('result')} className="sm:col-span-2" required>
              <select className="input" value={form.testId} onChange={(event) => setForm({ ...form, testId: event.target.value })} required>
                <option value="">{t('selectStudent')}</option>
                {passedTests.map((item) => (
                  <option key={item._id} value={item._id}>
                    {t('para')} {item.paraNumber} — {fullDate(item.examDate)}
                  </option>
                ))}
              </select>
            </Field>
          )}

          <ModalFooter className="sm:col-span-2">
            <button type="button" className="btn-secondary" onClick={() => setIssueOpen(false)} disabled={busy}>{t('cancel')}</button>
            <button type="submit" className="btn-primary" disabled={busy}>
              {busy && <span className="animate-pulse">{t('loading')}</span>}
              {!busy && <Award className="h-4 w-4" />}
              {t('issueCertificate')}
            </button>
          </ModalFooter>
        </form>
      </Modal>

      <Modal open={detailOpen} onClose={() => { if (!busy) setDetailOpen(false); }} title={t('certificates')} description={t('certificateNumber')} wide>
        {detailError ? <ErrorState message={messageOf(detailError, t('actionFailed'))} onRetry={() => loadDetail(detail?._id)} /> : (
          <>
            {detailLoading || !detail ? <Spinner label={t('loading')} /> : (
              <>
                <div className="grid gap-x-6 sm:grid-cols-2">
                  <TextRow label={t('certificateNumber')} value={detail.certificateNumber} />
                  <TextRow label={t('status')} value={<Badge value={detail.status} />} />
                  <TextRow label={t('student')} value={`${detail.student?.firstName || ''} ${detail.student?.lastName || ''}`.trim()} />
                  <TextRow label={t('category')} value={typeLabel(detail.type, t)} />
                  <TextRow label={t('title')} value={detail.title} />
                  <TextRow label={t('date')} value={fullDate(detail.issueDate)} />
                  <TextRow label={t('academicYear')} value={detail.academicYear} />
                  <TextRow label={t('class')} value={detail.className} />
                  <TextRow label={t('signatoryName')} value={detail.signatoryName} />
                  <TextRow label={t('signatoryTitle')} value={detail.signatoryTitle} />
                  <TextRow label={t('records')} value={detail.printCount} />
                  {detail.status === 'revoked' && <TextRow label={t('reason')} value={detail.revokeReason} />}
                </div>
                <div className="mt-3 border-t border-line pt-3">
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-ink-500">{t('description')}</p>
                  <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-ink-700">{detail.description}</p>
                </div>
                <ModalFooter>
                  <button type="button" className="btn-secondary" onClick={() => setDetailOpen(false)}>{t('close')}</button>
                  <button type="button" className="btn-secondary" disabled={busy} onClick={() => downloadPdf(detail)}>
                    <Download className="h-4 w-4" /> {busy ? t('loading') : t('exportPdf')}
                  </button>
                  {canIssue && detail.status === 'issued' && (
                    <button type="button" className="btn-secondary" disabled={busy} onClick={() => setReprintTarget(detail)}>
                      <RotateCcw className="h-4 w-4" /> {t('print')}
                    </button>
                  )}
                  {canIssue && detail.status === 'issued' && (
                    <button type="button" className="btn-danger" disabled={busy} onClick={() => setRevokeTarget(detail)}>
                      <ShieldX className="h-4 w-4" /> {t('revoke')}
                    </button>
                  )}
                </ModalFooter>
              </>
            )}
          </>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmPayload)}
        onClose={() => { if (!busy) setConfirmPayload(null); }}
        onConfirm={issueCertificate}
        title={t('issueCertificate')}
        description={t('certificatesHint')}
        recordName={confirmPayload?.title}
        confirmLabel={t('issueCertificate')}
        tone="primary"
        busy={busy}
      />

      <ConfirmDialog
        open={Boolean(reprintTarget)}
        onClose={() => { if (!busy) setReprintTarget(null); }}
        onConfirm={reprint}
        title={t('print')}
        description={t('confirmDescription')}
        recordName={reprintTarget?.certificateNumber}
        confirmLabel={t('print')}
        tone="primary"
        busy={busy}
      />

      <PromptDialog
        open={Boolean(revokeTarget)}
        onClose={() => { if (!busy) setRevokeTarget(null); }}
        onConfirm={revoke}
        title={t('revoke')}
        description={`${t('cannotUndo')} ${t('certificateNumber')} — ${revokeTarget?.certificateNumber || ''}`}
        label={t('reason')}
        placeholder={t('reason')}
        confirmLabel={t('revoke')}
        multiline
        busy={busy}
      />

      {!canReadDetail && (
        <div className="mt-5"><Alert variant="info" title={t('featureAccess')}>{t('certificatesHint')}</Alert></div>
      )}
    </div>
  );
}
