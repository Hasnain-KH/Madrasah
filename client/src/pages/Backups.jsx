import { useEffect, useState } from 'react';
import { Database, Play, RefreshCw, RotateCcw, ShieldAlert } from 'lucide-react';
import * as api from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../context/I18nContext.jsx';
import {
  Alert, Badge, Card, ConfirmDialog, DataTable, ErrorState, Field, InlineNote,
  Modal, ModalFooter, PageHeader, Pagination, SectionHeader, TextRow, Toolbar,
} from '../components/Ui.jsx';
import notify, { messageOf } from '../utils/feedback.js';

const statusBadge = (status) => status || 'inactive';

export default function Backups() {
  const { role } = useAuth();
  const { t, language } = useI18n();
  const canView = role === 'admin';

  const [config, setConfig] = useState(null);
  const [configError, setConfigError] = useState(null);
  const [configLoading, setConfigLoading] = useState(true);
  const [result, setResult] = useState({ data: [], meta: null });
  const [filters, setFilters] = useState({ page: 1, limit: 20, status: '' });
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [detail, setDetail] = useState(null);

  const [triggerOpen, setTriggerOpen] = useState(false);
  const [triggerConfirm, setTriggerConfirm] = useState(false);
  const [triggerReason, setTriggerReason] = useState('');

  const [restoreTarget, setRestoreTarget] = useState(null);
  const [restoreStage, setRestoreStage] = useState('form');
  const [restoreReason, setRestoreReason] = useState('');
  const [restoreToken, setRestoreToken] = useState('');

  const formatDateTime = (value) => {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    return new Intl.DateTimeFormat(language === 'ur' ? 'ur-PK' : 'en-US', {
      dateStyle: 'medium', timeStyle: 'short',
    }).format(date);
  };

  // A 502 is a real, recorded failure: the API returns the failed record with
  // that status. Never turn it into a success toast.
  const failureDetail = (err) => {
    const record = err?.response?.data?.data;
    if (record?.errorMessage) return record.errorMessage;
    if (record?.verification?.detail) return record.verification.detail;
    if (record?.restore?.detail) return record.restore.detail;
    return messageOf(err, t('genericError'));
  };
  const statusLabel = (status) => ({
    failed: t('failed'),
    succeeded: t('succeeded'),
    verified: t('verified'),
  }[status] || status || '—');

  const loadConfig = () => {
    setConfigLoading(true);
    return api.get('/backups/config')
      .then((data) => { setConfig(data); setConfigError(null); })
      .catch(setConfigError)
      .finally(() => setConfigLoading(false));
  };

  const load = () => {
    setLoading(true);
    setError(null);
    return api.getMeta('/backups', filters)
      .then(setResult)
      .catch(setError)
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (!canView) return;
    loadConfig();
  }, [canView]);

  useEffect(() => {
    if (!canView) return;
    load();
  }, [canView, filters.status, filters.page]);

  const refresh = async () => {
    await Promise.all([load(), loadConfig()]);
  };

  const trigger = async () => {
    if (busy) return;
    if (!config?.configured) {
      notify.error(t('actionFailed'), t('backupRunUnavailable'));
      setTriggerOpen(false);
      setTriggerConfirm(false);
      return;
    }
    setBusy(true);
    try {
      const reason = triggerReason.trim();
      await api.post('/backups', reason ? { reason } : {});
      notify.success(t('created'), t('backups'));
      setTriggerOpen(false);
      setTriggerConfirm(false);
      setTriggerReason('');
      await refresh();
    } catch (err) {
      notify.error(t('actionFailed'), failureDetail(err));
    } finally {
      setBusy(false);
    }
  };

  const verify = async (row) => {
    if (busyId) return;
    setBusyId(row._id);
    try {
      await api.post(`/backups/${row._id}/verify`);
      notify.success(t('updated'), t('verify'));
      await refresh();
    } catch (err) {
      notify.error(t('actionFailed'), failureDetail(err));
      await load();
    } finally {
      setBusyId(null);
    }
  };

  const canRestore = (row) => Boolean(config?.configured && config?.restoreEnabled)
    && row?.status === 'verified'
    && row?.verification?.result === true
    && row?.restore?.result !== true;

  const openRestore = (row) => {
    setRestoreTarget(row);
    setRestoreReason('');
    setRestoreToken('');
    setRestoreStage('form');
  };

  const restore = async () => {
    if (!restoreTarget || busy) return;
    setBusy(true);
    try {
      await api.post(`/backups/${restoreTarget._id}/restore`, {
        confirmation: 'RESTORE',
        reason: restoreReason.trim(),
      });
      notify.success(t('updated'), t('restore'));
      setRestoreTarget(null);
      setRestoreStage('form');
      await refresh();
    } catch (err) {
      notify.error(t('actionFailed'), failureDetail(err));
      setRestoreTarget(null);
      setRestoreStage('form');
      await load();
    } finally {
      setBusy(false);
    }
  };

  const columns = [
    { key: 'startedAt', header: t('date'), render: (row) => formatDateTime(row.startedAt || row.createdAt) },
    { key: 'provider', header: t('provider'), render: (row) => row.provider || '—' },
    { key: 'status', header: t('status'), render: (row) => <Badge value={statusBadge(row.status)} label={statusLabel(row.status)} /> },
    {
      key: 'details', header: t('details'),
      render: (row) => (
        <div className="min-w-0">
          <p className="break-all text-xs text-ink-700">{row.checksum || '—'}</p>
          <p className="text-xs text-ink-500">{row.errorMessage || row.verification?.detail || row.restore?.detail || '—'}</p>
        </div>
      ),
    },
    {
      key: 'actions', header: t('actions'),
      render: (row) => (
        <div className="flex flex-wrap gap-2">
          {row.status === 'succeeded' && (
            <button
              type="button"
              className="btn-secondary btn-sm"
              disabled={Boolean(busyId) || !config?.configured}
              title={!config?.configured ? t('backupRunUnavailable') : undefined}
              onClick={() => verify(row)}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${busyId === row._id ? 'animate-spin' : ''}`} /> {t('verify')}
            </button>
          )}
          <button
            type="button"
            className="btn-secondary btn-sm"
            disabled={!canRestore(row) || busy}
            title={!config?.configured || !config?.restoreEnabled
              ? t('restoreDisabledHint')
              : row?.status !== 'verified' ? t('verifiedBackupRequired') : undefined}
            onClick={() => openRestore(row)}
          >
            <RotateCcw className="h-3.5 w-3.5" /> {t('restore')}
          </button>
          <button type="button" className="btn-secondary btn-sm" onClick={() => setDetail(row)}>{t('view')}</button>
        </div>
      ),
    },
  ];

  if (!canView) {
    return (
      <div>
        <PageHeader title={t('backups')} subtitle={t('backupsHint')} icon={Database} />
        <Alert variant="warning" title={t('permissionDenied')}>{t('noPermission')}</Alert>
      </div>
    );
  }

  const restoreValid = restoreReason.trim().length >= 5 && restoreToken === 'RESTORE';

  return (
    <div>
      <PageHeader title={t('backups')} eyebrow={t('advanced')} subtitle={t('backupsHint')} icon={Database}>
        <button
          type="button"
          className="btn-primary"
          disabled={configLoading || !config?.configured}
          title={config && !config.configured ? t('backupRunUnavailable') : undefined}
          onClick={() => { setTriggerOpen(true); setTriggerConfirm(false); setTriggerReason(''); }}
        >
          <Play className="h-4 w-4" /> {t('triggerBackup')}
        </button>
      </PageHeader>

      <Card className="p-4 sm:p-5">
        <SectionHeader title={t('backupConfig')} subtitle={t('backupsHint')} icon={Database} />
        {configError ? (
          <Alert variant="warning" title={t('configurationRequired')}>{messageOf(configError, t('genericError'))}</Alert>
        ) : (
          <>
            <div className="grid gap-x-6 sm:grid-cols-2">
              <TextRow label={t('provider')} value={config?.provider || '—'} />
              <TextRow
                label={t('status')}
                value={<Badge value={config?.configured ? 'active' : 'inactive'} label={config?.configured ? t('active') : t('inactive')} />}
              />
              <TextRow
                label={t('restore')}
                value={<Badge value={config?.restoreEnabled ? 'active' : 'inactive'} label={config?.restoreEnabled ? t('active') : t('inactive')} />}
              />
              {config?.configured && config?.reason && <TextRow label={t('reason')} value={config.reason} />}
            </div>
            {config && !config.configured && (
              <div className="mt-4">
                <Alert variant="warning" title={t('configurationRequired')}>
                  <p className="font-medium">{t('backupSetupRequired')}</p>
                  {config.reason && <p className="mt-1 break-words font-mono text-xs opacity-80">{config.reason}</p>}
                </Alert>
              </div>
            )}
            {config?.configured && !config.restoreEnabled && (
              <div className="mt-4"><InlineNote icon={ShieldAlert}>{t('restoreDisabledHint')}</InlineNote></div>
            )}
          </>
        )}
      </Card>

      <Card className="mt-5 p-4 sm:p-5">
        <Toolbar>
          <span className="icon-tile h-9 w-9 bg-brand-50 text-brand-700"><Database className="h-4 w-4" /></span>
          <select
            className="input w-full min-w-[180px] max-w-[240px]"
            aria-label={t('status')}
            value={filters.status}
            onChange={(event) => setFilters({ ...filters, status: event.target.value, page: 1 })}
          >
            <option value="">{t('allStatuses')}</option>
            {['failed', 'succeeded', 'verified'].map((status) => (
              <option key={status} value={status}>{statusLabel(status)}</option>
            ))}
          </select>
          <Badge value={`${result.meta?.total ?? result.data.length} ${t('records')}`} />
        </Toolbar>

        {error ? <ErrorState message={messageOf(error, t('actionFailed'))} onRetry={load} /> : (
          <>
            <DataTable
              columns={columns}
              rows={result.data}
              loading={loading}
              empty={{
                icon: Database,
                title: t('backups'),
                hint: config?.configured ? t('noDataHint') : t('backupEmptyHint'),
              }}
            />
            <Pagination meta={result.meta} onChange={(page) => setFilters({ ...filters, page })} />
          </>
        )}
      </Card>

      <Modal
        open={triggerOpen && !triggerConfirm}
        onClose={() => { if (!busy) setTriggerOpen(false); }}
        title={t('triggerBackup')}
        description={t('backupsHint')}
      >
        <Field label={t('reason')} hint={t('notes')}>
          <textarea
            className="textarea"
            rows={3}
            maxLength={500}
            value={triggerReason}
            onChange={(event) => setTriggerReason(event.target.value)}
          />
        </Field>
        <ModalFooter>
          <button type="button" className="btn-secondary" onClick={() => setTriggerOpen(false)} disabled={busy}>{t('cancel')}</button>
          <button type="button" className="btn-primary" onClick={() => setTriggerConfirm(true)} disabled={busy}>{t('triggerBackup')}</button>
        </ModalFooter>
      </Modal>

      <ConfirmDialog
        open={triggerConfirm}
        onClose={() => { if (!busy) setTriggerConfirm(false); }}
        onConfirm={trigger}
        title={t('triggerBackup')}
        description={t('confirmDescription')}
        confirmLabel={t('triggerBackup')}
        busy={busy}
      />

      <Modal
        open={Boolean(restoreTarget) && restoreStage === 'form'}
        onClose={() => { if (!busy) setRestoreTarget(null); }}
        title={t('restore')}
        description={t('cannotUndo')}
      >
        <div className="space-y-4">
          <Alert variant="warning" title={config?.configured && config?.restoreEnabled ? t('cannotUndo') : t('configurationRequired')}>
            {config?.configured && config?.restoreEnabled ? t('cannotUndo') : t('restoreDisabledHint')}
          </Alert>
          <Field label={t('reason')} required>
            <textarea
              className="textarea"
              rows={3}
              minLength={5}
              maxLength={500}
              value={restoreReason}
              onChange={(event) => setRestoreReason(event.target.value)}
            />
          </Field>
          <Field label={t('confirm')} required hint={<code className="font-bold">RESTORE</code>}>
            <input
              className="input"
              autoComplete="off"
              value={restoreToken}
              onChange={(event) => setRestoreToken(event.target.value)}
            />
          </Field>
        </div>
        <ModalFooter>
          <button type="button" className="btn-secondary" onClick={() => setRestoreTarget(null)} disabled={busy}>{t('cancel')}</button>
          <button type="button" className="btn-danger" disabled={!restoreValid || busy} onClick={() => setRestoreStage('confirm')}>
            {t('confirm')}
          </button>
        </ModalFooter>
      </Modal>

      <ConfirmDialog
        open={Boolean(restoreTarget) && restoreStage === 'confirm'}
        onClose={() => { if (!busy) setRestoreStage('form'); }}
        onConfirm={restore}
        title={t('restore')}
        description={t('cannotUndo')}
        recordName={restoreTarget ? formatDateTime(restoreTarget.startedAt || restoreTarget.createdAt) : undefined}
        confirmLabel={t('restore')}
        busy={busy}
      />

      <Modal open={Boolean(detail)} onClose={() => setDetail(null)} title={t('backups')} description={t('details')} wide>
        {detail && (
          <div className="grid gap-x-6 sm:grid-cols-2">
            <TextRow label={t('date')} value={formatDateTime(detail.startedAt || detail.createdAt)} />
            <TextRow label={t('status')} value={<Badge value={statusBadge(detail.status)} label={statusLabel(detail.status)} />} />
            <TextRow label={t('provider')} value={detail.provider || '—'} />
            <TextRow label={t('checksum')} value={detail.checksum || '—'} />
            <TextRow label={t('errorMessage')} value={detail.errorMessage || '—'} />
            <TextRow label={t('verification')} value={detail.verification?.detail || '—'} />
            <TextRow label={t('restoreResult')} value={detail.restore?.detail || '—'} />
          </div>
        )}
        <ModalFooter>
          <button type="button" className="btn-secondary" onClick={() => setDetail(null)}>{t('close')}</button>
        </ModalFooter>
      </Modal>
    </div>
  );
}
