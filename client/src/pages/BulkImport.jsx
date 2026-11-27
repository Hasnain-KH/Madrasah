import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  UploadCloud,
} from 'lucide-react';
import * as api from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../context/I18nContext.jsx';
import {
  Alert,
  Badge,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  Field,
  InlineNote,
  Modal,
  ModalFooter,
  PageHeader,
  Pagination,
  PromptDialog,
  Spinner,
  StatCard,
  TextRow,
  Toolbar,
} from '../components/Ui.jsx';
import notify, { messageOf } from '../utils/feedback.js';

const asList = (value) => (Array.isArray(value) ? value : value?.data || []);
const fullDate = (value) => (value ? new Date(value).toLocaleString() : '—');
const types = ['students', 'teachers', 'parents'];
const maxBytes = 1_500_000;

const readAsBase64 = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
  reader.onerror = () => reject(new Error('File read failed'));
  reader.readAsDataURL(file);
});

export default function BulkImport() {
  const { role } = useAuth();
  const { t } = useI18n();
  const isAdmin = role === 'admin';

  const [importType, setImportType] = useState('students');
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [commitOpen, setCommitOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const [batches, setBatches] = useState({ data: [], meta: null });
  const [batchesLoading, setBatchesLoading] = useState(false);
  const [batchesError, setBatchesError] = useState(null);
  const [page, setPage] = useState(1);
  const [detailId, setDetailId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState(null);

  const loadBatches = () => {
    if (!isAdmin) return Promise.resolve();
    setBatchesLoading(true);
    setBatchesError(null);
    return api.getMeta('/imports', { page, limit: 20 })
      .then(setBatches)
      .catch(setBatchesError)
      .finally(() => setBatchesLoading(false));
  };

  useEffect(() => { loadBatches(); }, [isAdmin, page]);

  const chooseFile = async (event) => {
    const selected = event.target.files?.[0];
    event.target.value = '';
    if (!selected) return;
    const extension = selected.name.split('.').pop()?.toLowerCase();
    if (!['csv', 'xlsx'].includes(extension) || selected.size > maxBytes) {
      setPreview(null);
      setFile(null);
      setCommitOpen(false);
      notify.error(t('actionFailed'), t('configurationRequired'));
      return;
    }
    try {
      const contentBase64 = await readAsBase64(selected);
      setFile({ name: selected.name, contentBase64 });
      setPreview(null);
      setCommitOpen(false);
      setError(null);
    } catch (err) {
      notify.error(t('actionFailed'), messageOf(err, t('genericError')));
    }
  };

  const downloadTemplate = async (type) => {
    if (busy) return;
    setBusy(true);
    try {
      await api.download(`/imports/template/${type}`, {}, `${type}-import-template.xlsx`);
      notify.success(t('exportExcel'), t('importType'));
    } catch (err) {
      notify.apiError(err, t('actionFailed'));
    } finally {
      setBusy(false);
    }
  };

  const previewImport = async () => {
    if (busy || !file) return;
    setBusy(true);
    setError(null);
    try {
      const result = await api.post('/imports/preview', {
        type: importType,
        fileName: file.name,
        contentBase64: file.contentBase64,
      });
      setPreview(result);
      notify.success(t('previewImport'), t('importType'));
    } catch (err) {
      setError(err);
      notify.error(t('actionFailed'), messageOf(err, t('genericError')));
    } finally {
      setBusy(false);
    }
  };

  const commitImport = async (confirmation) => {
    if (busy || !preview?.batchId) return;
    if (confirmation !== 'IMPORT') {
      notify.error(t('actionFailed'), t('confirm'));
      return;
    }
    setBusy(true);
    try {
      const result = await api.post('/imports/commit', { batchId: preview.batchId, confirm: 'IMPORT' });
      notify.success(t('commitImport'), t('bulkImport'));
      setPreview({ ...preview, committed: result });
      setCommitOpen(false);
      loadBatches();
    } catch (err) {
      notify.error(t('actionFailed'), messageOf(err, t('genericError')));
    } finally {
      setBusy(false);
    }
  };

  const downloadErrors = async (batch) => {
    if (busy) return;
    setBusy(true);
    try {
      await api.download(`/imports/${batch._id}/errors`, {}, `${batch.type}-import-errors.xlsx`);
      notify.success(t('exportExcel'), t('invalidRows'));
    } catch (err) {
      notify.apiError(err, t('actionFailed'));
    } finally {
      setBusy(false);
    }
  };

  const openDetail = async (id) => {
    setDetailId(id);
    setDetail(null);
    setDetailLoading(true);
    setDetailError(null);
    try {
      const result = await api.get(`/imports/${id}`);
      setDetail(result);
    } catch (err) {
      setDetailError(err);
    } finally {
      setDetailLoading(false);
    }
  };

  const previewColumns = [
    { key: 'row', header: t('records'), render: (row) => row.row },
    {
      key: 'data',
      header: t('details'),
      render: (row) => (
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-600">
          {Object.entries(row.data || {}).map(([key, value]) => (
            <span key={key} className="break-words"><strong>{key}:</strong> {String(value ?? '')}</span>
          ))}
        </div>
      ),
    },
  ];

  const issueColumns = [
    { key: 'row', header: t('records'), render: (row) => row.row },
    { key: 'field', header: t('details'), render: (row) => row.field },
    { key: 'message', header: t('notes'), render: (row) => row.message },
  ];

  const batchColumns = [
    { key: 'date', header: t('date'), render: (row) => fullDate(row.createdAt) },
    { key: 'type', header: t('importType'), render: (row) => t(row.type) },
    { key: 'fileName', header: t('uploadFile'), render: (row) => row.fileName },
    { key: 'status', header: t('status'), render: (row) => <Badge value={row.status} /> },
    {
      key: 'summary',
      header: t('records'),
      render: (row) => `${t('readyRows')} ${row.summary?.ready ?? 0} · ${t('invalidRows')} ${row.summary?.invalid ?? 0}`,
    },
    {
      key: 'actions',
      header: t('actions'),
      render: (row) => (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary btn-sm" onClick={() => openDetail(row._id)}>
            <Eye className="h-3.5 w-3.5" /> {t('view')}
          </button>
          <button type="button" className="btn-secondary btn-sm" disabled={busy} onClick={() => downloadErrors(row)}>
            <Download className="h-3.5 w-3.5" /> {t('exportExcel')}
          </button>
        </div>
      ),
    },
  ];

  if (!isAdmin) {
    return (
      <div>
        <PageHeader title={t('bulkImport')} eyebrow={t('advanced')} subtitle={t('importHint')} icon={FileSpreadsheet} />
        <Card className="p-4 sm:p-5">
          <Alert variant="warning" title={t('noPermission')}>{t('featureAccess')}</Alert>
        </Card>
      </div>
    );
  }

  return (
    <div>
      <PageHeader title={t('bulkImport')} eyebrow={t('advanced')} subtitle={t('importHint')} icon={FileSpreadsheet} />

      <div className="mb-5">
        <InlineNote icon={AlertTriangle}>{t('noAccountProvisioning')}</InlineNote>
      </div>

      <Card className="mb-5 p-4 sm:p-5">
        <Toolbar>
          <span className="icon-tile h-9 w-9 bg-brand-50 text-brand-700"><UploadCloud className="h-4 w-4" /></span>
          <select
            className="input w-full max-w-[220px]"
            aria-label={t('importType')}
            value={importType}
            onChange={(event) => { setImportType(event.target.value); setPreview(null); setCommitOpen(false); }}
          >
            {types.map((type) => <option key={type} value={type}>{t(type)}</option>)}
          </select>
          <div className="flex flex-wrap gap-2">
            {types.map((type) => (
              <button key={type} type="button" className="btn-secondary btn-sm" disabled={busy} onClick={() => downloadTemplate(type)}>
                <Download className="h-3.5 w-3.5" /> {t('exportExcel')} — {t(type)}
              </button>
            ))}
          </div>
        </Toolbar>

        <div className="grid gap-4 lg:grid-cols-2">
          <Field label={t('uploadFile')} hint={t('configurationRequired')}>
            <input type="file" accept=".csv,.xlsx" className="input" onChange={chooseFile} />
          </Field>
          <div className="flex flex-wrap items-end gap-2">
            <button type="button" className="btn-primary" disabled={busy || !file} onClick={previewImport}>
              <FileSpreadsheet className="h-4 w-4" /> {busy ? t('loading') : t('previewImport')}
            </button>
            {preview && !preview.committed && (
              <button
                type="button"
                className="btn-secondary"
                disabled={busy || !preview.summary?.ready}
                onClick={() => setCommitOpen(true)}
              >
                <CheckCircle2 className="h-4 w-4" /> {t('commitImport')}
              </button>
            )}
          </div>
        </div>

        {error && <div className="mt-4"><ErrorState message={messageOf(error, t('actionFailed'))} onRetry={previewImport} /></div>}

        {preview && (
          <div className="mt-5 space-y-5 border-t border-line pt-5">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard icon={FileSpreadsheet} label={t('records')} value={preview.summary?.totalRows ?? '—'} />
              <StatCard icon={CheckCircle2} label={t('readyRows')} value={preview.summary?.ready ?? '—'} tone="success" />
              <StatCard icon={AlertTriangle} label={t('invalidRows')} value={preview.summary?.invalid ?? '—'} tone="rose" />
              <StatCard icon={FileText} label={t('uploadFile')} value={preview.fileName} />
            </div>

            {preview.committed && (
              <Alert variant="success" title={t('commitImport')}>
                {t('created')}: {preview.committed.summary?.created ?? 0} · {t('failed')}: {preview.committed.summary?.failed ?? 0}
              </Alert>
            )}

            <div>
              <h3 className="mb-2 text-sm font-bold text-ink-800">{t('readyRows')}</h3>
              <DataTable
                columns={previewColumns}
                rows={asList(preview.rows)}
                empty={{ icon: CheckCircle2, title: t('noData'), hint: t('readyRows') }}
              />
            </div>
            <div>
              <h3 className="mb-2 text-sm font-bold text-ink-800">{t('invalidRows')}</h3>
              <DataTable
                columns={issueColumns}
                rows={asList(preview.issues)}
                empty={{ icon: CheckCircle2, title: t('noData'), hint: t('invalidRows') }}
              />
            </div>
            <p className="text-xs leading-relaxed text-ink-500">{t('noAccountProvisioning')}</p>
          </div>
        )}
      </Card>

      <Card className="p-4 sm:p-5">
        <Toolbar>
          <span className="icon-tile h-9 w-9 bg-brand-50 text-brand-700"><FileSpreadsheet className="h-4 w-4" /></span>
          <Badge value={`${batches.meta?.total ?? batches.data.length} ${t('records')}`} />
        </Toolbar>
        {batchesError ? <ErrorState message={messageOf(batchesError, t('actionFailed'))} onRetry={loadBatches} /> : (
          <>
            {batchesLoading ? <Spinner label={t('loading')} /> : (
              <DataTable
                columns={batchColumns}
                rows={batches.data}
                empty={{ icon: FileSpreadsheet, title: t('noData'), hint: t('importHint') }}
              />
            )}
            <Pagination meta={batches.meta} onChange={setPage} />
          </>
        )}
      </Card>

      <Modal open={Boolean(detailId)} onClose={() => setDetailId(null)} title={t('bulkImport')} description={t('importHint')} wide>
        {detailError ? <ErrorState message={messageOf(detailError, t('actionFailed'))} onRetry={() => openDetail(detailId)} /> : (
          <>
            {detailLoading || !detail ? <Spinner label={t('loading')} /> : (
              <>
                <div className="grid gap-x-6 sm:grid-cols-2">
                  <TextRow label={t('importType')} value={t(detail.type)} />
                  <TextRow label={t('status')} value={<Badge value={detail.status} />} />
                  <TextRow label={t('uploadFile')} value={detail.fileName} />
                  <TextRow label={t('date')} value={fullDate(detail.createdAt)} />
                  <TextRow label={t('readyRows')} value={detail.summary?.ready ?? '—'} />
                  <TextRow label={t('invalidRows')} value={detail.summary?.invalid ?? '—'} />
                  <TextRow label={t('created')} value={detail.summary?.created ?? '—'} />
                  <TextRow label={t('failed')} value={detail.summary?.failed ?? '—'} />
                </div>
                <div className="mt-5">
                  <h3 className="mb-2 text-sm font-bold text-ink-800">{t('invalidRows')}</h3>
                  <DataTable
                    columns={issueColumns}
                    rows={asList(detail.issues)}
                    empty={{ icon: CheckCircle2, title: t('noData'), hint: t('invalidRows') }}
                  />
                </div>
                <ModalFooter>
                  <button type="button" className="btn-secondary" onClick={() => setDetailId(null)}>{t('close')}</button>
                  <button type="button" className="btn-secondary" disabled={busy} onClick={() => downloadErrors(detail)}>
                    <Download className="h-4 w-4" /> {t('exportExcel')}
                  </button>
                </ModalFooter>
              </>
            )}
          </>
        )}
      </Modal>

      <PromptDialog
        open={commitOpen}
        onClose={() => { if (!busy) setCommitOpen(false); }}
        onConfirm={commitImport}
        title={t('commitImport')}
        description={`${t('cannotUndo')} IMPORT`}
        label={`${t('confirm')} — IMPORT`}
        placeholder={t('confirm')}
        confirmLabel={t('commitImport')}
        busy={busy}
      />
    </div>
  );
}
