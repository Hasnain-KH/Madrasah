import { useEffect, useState } from 'react';
import { Download, FileClock, Search, ShieldCheck } from 'lucide-react';
import * as api from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../context/I18nContext.jsx';
import {
  Alert, Card, DataTable, ErrorState, Field, InlineNote, Modal, ModalFooter,
  PageHeader, Pagination, StatCard, TextRow, Toolbar,
} from '../components/Ui.jsx';
import notify, { messageOf } from '../utils/feedback.js';

const asList = (result) => (Array.isArray(result) ? result : result?.data || []);

export default function AuditLogs() {
  const { role } = useAuth();
  const { t, language } = useI18n();
  const canView = role === 'admin';

  const [result, setResult] = useState({ data: [], meta: null });
  const [filters, setFilters] = useState({
    page: 1, limit: 20, search: '', action: '', resourceType: '', actor: '', from: '', to: '',
  });
  const [summary, setSummary] = useState(null);
  const [actors, setActors] = useState([]);
  const [metaError, setMetaError] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState(null);

  const formatDateTime = (value) => {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    return new Intl.DateTimeFormat(language === 'ur' ? 'ur-PK' : 'en-US', {
      dateStyle: 'medium', timeStyle: 'short',
    }).format(date);
  };

  const load = () => {
    setLoading(true);
    setError(null);
    return api.getMeta('/audit', filters)
      .then(setResult)
      .catch(setError)
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (!canView) return;
    load();
  }, [canView, filters.page, filters.search, filters.action, filters.resourceType, filters.actor, filters.from, filters.to]);

  useEffect(() => {
    if (!canView) return undefined;
    let active = true;
    Promise.all([api.get('/audit/summary'), api.get('/audit/actors')])
      .then(([summaryData, actorRows]) => {
        if (!active) return;
        setSummary(summaryData);
        setActors(asList(actorRows));
        setMetaError(null);
      })
      .catch((err) => { if (active) setMetaError(err); });
    return () => { active = false; };
  }, [canView]);

  const exportFile = async (url, filename) => {
    try {
      await api.download(url, filters, filename);
    } catch (err) {
      notify.error(t('exportFailed'), messageOf(err, t('actionFailed')));
    }
  };

  const columns = [
    { key: 'createdAt', header: t('when'), render: (row) => formatDateTime(row.createdAt) },
    { key: 'action', header: t('auditAction'), render: (row) => row.action || '—' },
    {
      key: 'actor', header: t('actor'),
      render: (row) => (
        <div className="min-w-0">
          <p className="break-words font-semibold text-ink-800">{row.actor?.name || '—'}</p>
          <p className="text-xs text-ink-500">{row.actorRole ? t(row.actorRole.toLowerCase()) : '—'}</p>
        </div>
      ),
    },
    {
      key: 'resource', header: t('resource'),
      render: (row) => (
        <div className="min-w-0">
          <p className="break-words font-semibold text-ink-800">{row.resourceType || '—'}</p>
          <p className="truncate text-xs text-ink-500">{row.resourceId || '—'}</p>
        </div>
      ),
    },
    {
      key: 'details', header: t('details'),
      render: (row) => (row.details ? JSON.stringify(row.details).slice(0, 120) : '—'),
    },
    {
      key: 'actions', header: t('actions'),
      render: (row) => (
        <button type="button" className="btn-secondary btn-sm" onClick={() => setDetail(row)}>
          {t('view')}
        </button>
      ),
    },
  ];

  if (!canView) {
    return (
      <div>
        <PageHeader title={t('auditLogs')} subtitle={t('auditHint')} icon={FileClock} />
        <Alert variant="warning" title={t('permissionDenied')}>{t('noPermission')}</Alert>
      </div>
    );
  }

  return (
    <div>
      <PageHeader title={t('auditLogs')} eyebrow={t('advanced')} subtitle={t('auditHint')} icon={FileClock}>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary" onClick={() => exportFile('/audit/export/pdf', 'audit-logs.pdf')}>
            <Download className="h-4 w-4" /> {t('exportPdf')}
          </button>
          <button type="button" className="btn-secondary" onClick={() => exportFile('/audit/export/excel', 'audit-logs.xlsx')}>
            <Download className="h-4 w-4" /> {t('exportExcel')}
          </button>
        </div>
      </PageHeader>

      <InlineNote icon={ShieldCheck}>{t('auditHint')}</InlineNote>

      <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard icon={ShieldCheck} label={t('records')} value={summary?.total ?? '—'} />
        <StatCard
          icon={FileClock}
          label={t('auditAction')}
          value={summary?.last30Days?.byAction?.[0]?.count ?? 0}
          hint={summary?.last30Days?.byAction?.[0]?._id || t('all')}
        />
        <StatCard
          icon={FileClock}
          label={t('resource')}
          value={summary?.last30Days?.byResource?.[0]?.count ?? 0}
          hint={summary?.last30Days?.byResource?.[0]?._id || t('all')}
        />
      </div>

      {metaError && (
        <Alert variant="warning" title={t('overview')}>{messageOf(metaError, t('genericError'))}</Alert>
      )}

      <Card className="mt-5 p-4 sm:p-5">
        <Toolbar>
          <span className="icon-tile h-9 w-9 bg-brand-50 text-brand-700"><Search className="h-4 w-4" /></span>
          <input
            type="search"
            className="input w-full min-w-[180px] max-w-sm"
            aria-label={t('search')}
            placeholder={t('search')}
            value={filters.search}
            onChange={(event) => setFilters({ ...filters, search: event.target.value, page: 1 })}
          />
          <input
            className="input w-full min-w-[160px] max-w-[220px]"
            aria-label={t('auditAction')}
            placeholder={t('auditAction')}
            value={filters.action}
            onChange={(event) => setFilters({ ...filters, action: event.target.value, page: 1 })}
          />
          <input
            className="input w-full min-w-[160px] max-w-[220px]"
            aria-label={t('resource')}
            placeholder={t('resource')}
            value={filters.resourceType}
            onChange={(event) => setFilters({ ...filters, resourceType: event.target.value, page: 1 })}
          />
          <select
            className="input w-full min-w-[160px] max-w-[220px]"
            aria-label={t('actor')}
            value={filters.actor}
            onChange={(event) => setFilters({ ...filters, actor: event.target.value, page: 1 })}
          >
            <option value="">{t('all')} — {t('actor')}</option>
            {actors.map((actor) => (
              <option key={actor._id} value={actor._id}>{actor.name} — {t((actor.role || '').toLowerCase())}</option>
            ))}
          </select>
          <input
            type="date"
            className="input w-full min-w-[140px] max-w-[190px]"
            aria-label={t('from')}
            value={filters.from}
            onChange={(event) => setFilters({ ...filters, from: event.target.value, page: 1 })}
          />
          <input
            type="date"
            className="input w-full min-w-[140px] max-w-[190px]"
            aria-label={t('to')}
            value={filters.to}
            onChange={(event) => setFilters({ ...filters, to: event.target.value, page: 1 })}
          />
        </Toolbar>

        {error ? <ErrorState message={messageOf(error, t('actionFailed'))} onRetry={load} /> : (
          <>
            <DataTable
              columns={columns}
              rows={result.data}
              loading={loading}
              empty={{ icon: FileClock, title: t('auditLogs'), hint: t('auditHint') }}
            />
            <Pagination meta={result.meta} onChange={(page) => setFilters({ ...filters, page })} />
          </>
        )}
      </Card>

      <Modal open={Boolean(detail)} onClose={() => setDetail(null)} title={t('auditLogs')} description={t('details')} wide>
        {detail && (
          <div className="grid gap-x-6 sm:grid-cols-2">
            <TextRow label={t('when')} value={formatDateTime(detail.createdAt)} />
            <TextRow label={t('auditAction')} value={detail.action} />
            <TextRow label={t('actor')} value={detail.actor?.name || '—'} />
            <TextRow label={t('role')} value={detail.actorRole ? t(detail.actorRole.toLowerCase()) : '—'} />
            <TextRow label={t('resource')} value={detail.resourceType} />
            <TextRow label={t('details')} value={detail.resourceId || '—'} />
            <div className="sm:col-span-2">
              <Field label={t('details')}>
                <pre className="max-h-64 overflow-auto rounded-xl bg-surface-sunken p-3 text-xs leading-relaxed text-ink-700">
                  {detail.details ? JSON.stringify(detail.details, null, 2) : '—'}
                </pre>
              </Field>
            </div>
          </div>
        )}
        <ModalFooter>
          <button type="button" className="btn-secondary" onClick={() => setDetail(null)}>{t('close')}</button>
        </ModalFooter>
      </Modal>
    </div>
  );
}
