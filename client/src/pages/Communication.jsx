import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Eye,
  Flag,
  Lock,
  MessageCircle,
  Plus,
  Send,
  ShieldAlert,
  Unlock,
} from 'lucide-react';
import * as api from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../context/I18nContext.jsx';
import {
  ActionMenu,
  ActionMenuItem,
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
  StatCard,
  Tabs,
  Toolbar,
} from '../components/Ui.jsx';
import notify, { messageOf } from '../utils/feedback.js';

const asList = (value) => (Array.isArray(value) ? value : value?.data || []);
const personName = (person) => `${person?.firstName || person?.name || ''} ${person?.lastName || ''}`.trim();
const fullDate = (value) => (value ? new Date(value).toLocaleString() : '—');

const emptyStart = { student: '', teacher: '', body: '' };

export default function Communication() {
  const { role } = useAuth();
  const { t } = useI18n();
  const isAdmin = role === 'admin';
  const canMessage = role === 'teacher' || role === 'parent';

  const [tab, setTab] = useState('conversations');
  const [filters, setFilters] = useState({ page: 1, status: '' });
  const [conversations, setConversations] = useState({ data: [], meta: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [summary, setSummary] = useState(null);

  const [reportPage, setReportPage] = useState(1);
  const [reports, setReports] = useState({ data: [], meta: null });
  const [reportsLoading, setReportsLoading] = useState(false);
  const [reportsError, setReportsError] = useState(null);

  const [students, setStudents] = useState([]);
  const [startOpen, setStartOpen] = useState(false);
  const [startForm, setStartForm] = useState(emptyStart);

  const [openId, setOpenId] = useState(null);
  const [messages, setMessages] = useState({ data: [], meta: null });
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [messagesError, setMessagesError] = useState(null);
  const [draft, setDraft] = useState('');

  const [reportTarget, setReportTarget] = useState(null);
  const [statusTarget, setStatusTarget] = useState(null);
  const [resolveTarget, setResolveTarget] = useState(null);
  const [busy, setBusy] = useState(false);

  const loadConversations = () => {
    setLoading(true);
    setError(null);
    return api.getMeta('/communication', filters)
      .then(setConversations)
      .catch(setError)
      .finally(() => setLoading(false));
  };

  const loadReports = () => {
    if (!isAdmin) return Promise.resolve();
    setReportsLoading(true);
    setReportsError(null);
    return api.getMeta('/communication/reports', { page: reportPage, limit: 20, status: 'open' })
      .then(setReports)
      .catch(setReportsError)
      .finally(() => setReportsLoading(false));
  };

  const loadMessages = (conversationId) => {
    setMessagesLoading(true);
    setMessagesError(null);
    return api.getMeta(`/communication/${conversationId}/messages`, { page: 1, limit: 100 })
      .then(setMessages)
      .catch(setMessagesError)
      .finally(() => setMessagesLoading(false));
  };

  useEffect(() => { loadConversations(); }, [filters.page, filters.status]);
  useEffect(() => {
    api.get('/communication/summary').then(setSummary).catch(() => setSummary(null));
  }, []);
  useEffect(() => { loadReports(); }, [isAdmin, reportPage]);
  useEffect(() => {
    if (!canMessage) return;
    api.get('/students?limit=200').then(asList).then(setStudents).catch(() => setStudents([]));
  }, [canMessage]);

  const teacherOptions = (() => {
    const map = new Map();
    students.forEach((student) => {
      const teacher = student.assignedTeacher;
      const id = teacher?._id || teacher;
      if (!id) return;
      if (startForm.student && String(student._id) !== String(startForm.student)) return;
      if (!map.has(String(id))) map.set(String(id), teacher);
    });
    return [...map.values()];
  })();

  const startConversation = async (event) => {
    event.preventDefault();
    if (busy) return;
    const body = startForm.body.trim();
    if (!body || !startForm.student || (role === 'parent' && !startForm.teacher)) return;
    setBusy(true);
    try {
      const payload = { student: startForm.student, body };
      if (role === 'parent') payload.teacher = startForm.teacher;
      await api.post('/communication', payload);
      notify.success(t('saved'), t('conversations'));
      setStartOpen(false);
      setStartForm(emptyStart);
      loadConversations();
      api.get('/communication/summary').then(setSummary).catch(() => {});
    } catch (err) {
      notify.error(t('actionFailed'), messageOf(err, t('genericError')));
    } finally {
      setBusy(false);
    }
  };

  const sendMessage = async (event) => {
    event.preventDefault();
    if (busy || !openId) return;
    const body = draft.trim();
    if (!body) return;
    setBusy(true);
    try {
      await api.post(`/communication/${openId}/messages`, { body });
      setDraft('');
      loadMessages(openId);
      loadConversations();
    } catch (err) {
      notify.error(t('actionFailed'), messageOf(err, t('genericError')));
    } finally {
      setBusy(false);
    }
  };

  const submitReport = async (reason) => {
    if (busy || !reportTarget || !reason.trim()) return;
    setBusy(true);
    try {
      await api.post(`/communication/${openId}/messages/${reportTarget._id}/report`, { reason: reason.trim() });
      notify.success(t('saved'), t('reportedMessages'));
      setReportTarget(null);
    } catch (err) {
      notify.error(t('actionFailed'), messageOf(err, t('genericError')));
    } finally {
      setBusy(false);
    }
  };

  const changeStatus = async (reason) => {
    if (busy || !statusTarget) return;
    if (statusTarget.status !== 'open' && !reason?.trim()) return;
    setBusy(true);
    try {
      const payload = { status: statusTarget.status };
      if (reason?.trim()) payload.reason = reason.trim();
      await api.patch(`/communication/${statusTarget.id}/status`, payload);
      notify.success(t('updated'), t('conversations'));
      setStatusTarget(null);
      loadConversations();
      api.get('/communication/summary').then(setSummary).catch(() => {});
    } catch (err) {
      notify.error(t('actionFailed'), messageOf(err, t('genericError')));
    } finally {
      setBusy(false);
    }
  };

  const resolveReport = async () => {
    if (busy || !resolveTarget) return;
    setBusy(true);
    try {
      await api.patch(`/communication/reports/${resolveTarget.messageId}/${resolveTarget.reportId}`, {
        status: resolveTarget.status,
      });
      notify.success(t('updated'), t('reportedMessages'));
      setResolveTarget(null);
      loadReports();
      api.get('/communication/summary').then(setSummary).catch(() => {});
    } catch (err) {
      notify.error(t('actionFailed'), messageOf(err, t('genericError')));
    } finally {
      setBusy(false);
    }
  };

  const activeConversation = conversations.data.find((row) => String(row._id) === String(openId));
  const canSend = canMessage && activeConversation?.status === 'open';

  const conversationColumns = [
    {
      key: 'student',
      header: t('student'),
      render: (row) => (
        <div className="flex min-w-0 items-center gap-3">
          <span className="icon-tile h-9 w-9 bg-brand-50 text-brand-700"><MessageCircle className="h-4 w-4" /></span>
          <div className="min-w-0">
            <p className="truncate font-semibold text-ink-800">{personName(row.student) || '—'}</p>
            <p className="truncate text-xs text-ink-500">{row.student?.admissionNumber || '—'}</p>
          </div>
        </div>
      ),
    },
    { key: 'teacher', header: t('teacher'), render: (row) => row.teacher?.name || '—' },
    { key: 'parent', header: t('parent'), render: (row) => row.parent?.name || '—' },
    { key: 'status', header: t('status'), render: (row) => <Badge value={row.status} /> },
    { key: 'lastMessageAt', header: t('date'), render: (row) => fullDate(row.lastMessageAt) },
    {
      key: 'actions',
      header: t('actions'),
      render: (row) => {
        const actions = [];
        if (canMessage) {
          actions.push(
            <ActionMenuItem key="view" onClick={() => {
              setOpenId(row._id);
              setDraft('');
              loadMessages(row._id);
            }}>
              <Eye className="h-4 w-4" /> {t('view')}
            </ActionMenuItem>,
          )}
        }
        if (isAdmin && row.status === 'open') {
          actions.push(
            <ActionMenuItem key="restrict" onClick={() => setStatusTarget({ id: row._id, status: 'blocked' })}>
              <Lock className="h-4 w-4" /> {t('restrict')}
            </ActionMenuItem>,
          );
        }
        if (isAdmin && row.status !== 'open') {
          actions.push(
            <ActionMenuItem key="unrestrict" onClick={() => setStatusTarget({ id: row._id, status: 'open' })}>
              <Unlock className="h-4 w-4" /> {t('unrestrict')}
            </ActionMenuItem>,
          );
        }
        return actions.length > 1
          ? <ActionMenu label={t('actions')}>{actions}</ActionMenu>
          : actions[0] || '—';
      },
    },
  ];

  const reportColumns = [
    { key: 'date', header: t('date'), render: (row) => fullDate(row.createdAt) },
    {
      key: 'conversation',
      header: t('conversations'),
      render: (row) => personName(row.conversation?.student) || String(row.conversation?.student?._id || row.conversation?._id || ''),
    },
    {
      key: 'reason',
      header: t('reason'),
      render: (row) => (
        <div className="space-y-1">
          {(row.reports || []).map((report) => (
            <p key={report._id} className="break-words text-xs text-ink-600">{report.reason}</p>
          ))}
        </div>
      ),
    },
    {
      key: 'actions',
      header: t('actions'),
      render: (row) => {
        const actions = (row.reports || []).flatMap((report) => ([
          <ActionMenuItem
            key={`${report._id}-reviewed`}
            onClick={() => setResolveTarget({ messageId: row._id, reportId: report._id, status: 'reviewed' })}
          >
            <Eye className="h-4 w-4" /> {t('reviewed')}: {report.reason}
          </ActionMenuItem>,
          <ActionMenuItem
            key={`${report._id}-dismissed`}
            onClick={() => setResolveTarget({ messageId: row._id, reportId: report._id, status: 'dismissed' })}
            tone="danger"
          >
            <ShieldAlert className="h-4 w-4" /> {t('reject')}: {report.reason}
          </ActionMenuItem>,
        ]));
        return actions.length
          ? <ActionMenu label={t('actions')}>{actions}</ActionMenu>
          : '—';
      },
    },
  ];

  return (
    <div>
      <PageHeader title={t('communication')} eyebrow={t('conversations')} subtitle={t('communicationHint')} icon={MessageCircle}>
        {canMessage && (
          <button type="button" className="btn-primary" onClick={() => setStartOpen(true)}>
            <Plus className="h-4 w-4" /> {t('newMessage')}
          </button>
        )}
      </PageHeader>

      <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard icon={MessageCircle} label={t('active')} value={summary?.open ?? '—'} />
        <StatCard icon={Lock} label={t('blocked')} value={summary?.blocked ?? '—'} tone="rose" />
        <StatCard icon={AlertCircle} label={t('unread')} value={summary?.unread ?? '—'} tone="amber" />
      </div>

      <Tabs
        tabs={[
          { key: 'conversations', label: t('conversations') },
          ...(isAdmin ? [{ key: 'reports', label: t('reportedMessages') }] : []),
        ]}
        active={tab}
        onChange={setTab}
      />

      {tab === 'conversations' && (
        <Card className="p-4 sm:p-5">
          <Toolbar>
            <span className="icon-tile h-9 w-9 bg-brand-50 text-brand-700"><MessageCircle className="h-4 w-4" /></span>
            <select
              className="input w-full max-w-[220px]"
              aria-label={t('status')}
              value={filters.status}
              onChange={(event) => setFilters({ ...filters, status: event.target.value, page: 1 })}
            >
              <option value="">{t('allStatuses')}</option>
              <option value="open">{t('active')}</option>
              <option value="blocked">{t('blocked')}</option>
              <option value="closed">{t('close')}</option>
            </select>
            <Badge value={`${conversations.meta?.total ?? conversations.data.length} ${t('records')}`} />
          </Toolbar>
          {error ? <ErrorState message={messageOf(error, t('actionFailed'))} onRetry={loadConversations} /> : (
            <>
              <DataTable
                columns={conversationColumns}
                rows={conversations.data}
                loading={loading}
                empty={{ icon: MessageCircle, title: t('noData'), hint: t('communicationHint') }}
              />
              <Pagination meta={conversations.meta} onChange={(page) => setFilters({ ...filters, page })} />
            </>
          )}
        </Card>
      )}

      {tab === 'reports' && isAdmin && (
        <Card className="p-4 sm:p-5">
          <Toolbar>
            <span className="icon-tile h-9 w-9 bg-danger-50 text-danger-600"><Flag className="h-4 w-4" /></span>
            <Badge value={`${reports.meta?.total ?? reports.data.length} ${t('records')}`} />
          </Toolbar>
          {reportsError ? <ErrorState message={messageOf(reportsError, t('actionFailed'))} onRetry={loadReports} /> : (
            <>
              <DataTable
                columns={reportColumns}
                rows={reports.data}
                loading={reportsLoading}
                empty={{ icon: Flag, title: t('noData'), hint: t('reportedMessages') }}
              />
              <Pagination meta={reports.meta} onChange={setReportPage} />
            </>
          )}
        </Card>
      )}

      <Modal
        open={startOpen}
        onClose={() => { if (!busy) setStartOpen(false); }}
        title={t('newMessage')}
        description={t('communicationHint')}
      >
        <form className="space-y-4" onSubmit={startConversation}>
          <Field label={t('student')} required>
            <select className="input" value={startForm.student} onChange={(event) => setStartForm({ ...startForm, student: event.target.value, teacher: '' })} required>
              <option value="">{t('selectStudent')}</option>
              {students.map((student) => (
                <option key={student._id} value={student._id}>
                  {personName(student)} — {student.admissionNumber}
                </option>
              ))}
            </select>
          </Field>
          {role === 'parent' && (
            <Field label={t('assignedTeacher')} required>
              <select className="input" value={startForm.teacher} onChange={(event) => setStartForm({ ...startForm, teacher: event.target.value })} required>
                <option value="">{t('teacher')}</option>
                {teacherOptions.map((teacher) => (
                  <option key={teacher._id || teacher} value={teacher._id || teacher}>{teacher.name}</option>
                ))}
              </select>
            </Field>
          )}
          <Field label={t('notes')} required>
            <textarea className="textarea" rows={4} maxLength={2000} value={startForm.body}
              onChange={(event) => setStartForm({ ...startForm, body: event.target.value })} required />
          </Field>
          <ModalFooter>
            <button type="button" className="btn-secondary" onClick={() => setStartOpen(false)} disabled={busy}>{t('cancel')}</button>
            <button type="submit" className="btn-primary" disabled={busy}>
              {busy && <span className="animate-pulse">{t('loading')}</span>}
              {!busy && <Send className="h-4 w-4" />}
              {t('send')}
            </button>
          </ModalFooter>
        </form>
      </Modal>

      <Modal open={Boolean(openId)} onClose={() => { if (!busy) setOpenId(null); }} title={t('conversations')} description={t('communicationHint')} wide>
        {messagesError ? <ErrorState message={messageOf(messagesError, t('actionFailed'))} onRetry={() => loadMessages(openId)} /> : (
          <>
            <div className="mb-4 max-h-[48vh] space-y-3 overflow-y-auto rounded-2xl border border-line bg-surface-muted p-3 sm:p-4">
              {messagesLoading ? <Spinner label={t('loading')} /> : (
                <>
                  {messages.data.length === 0 && <EmptyState icon={MessageCircle} title={t('noData')} hint={t('communicationHint')} />}
                  {messages.data.map((message) => (
                    <div key={message._id} className="rounded-xl border border-line bg-surface p-3">
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge value={message.senderRole} />
                          <span className="text-xs text-ink-500">{fullDate(message.createdAt)}</span>
                        </div>
                        {message.senderRole !== role && (
                          <button type="button" className="btn-secondary btn-sm" onClick={() => setReportTarget(message)}>
                            <Flag className="h-3.5 w-3.5" /> {t('reason')}
                          </button>
                        )}
                      </div>
                      <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-ink-800">{message.body}</p>
                    </div>
                  ))}
                </>
              )}
            </div>
            <form onSubmit={sendMessage} className="space-y-3 border-t border-line pt-4">
              <Field label={t('notes')}>
                <textarea className="textarea" rows={2} maxLength={2000} value={draft}
                  onChange={(event) => setDraft(event.target.value)} disabled={!canSend} />
              </Field>
              <ModalFooter>
                <button type="button" className="btn-secondary" onClick={() => setOpenId(null)}>{t('close')}</button>
                <button type="submit" className="btn-primary" disabled={busy || !canSend || !draft.trim()}>
                  {busy && <span className="animate-pulse">{t('loading')}</span>}
                  {!busy && <Send className="h-4 w-4" />}
                  {t('send')}
                </button>
              </ModalFooter>
            </form>
          </>
        )}
      </Modal>

      <PromptDialog
        open={Boolean(reportTarget)}
        onClose={() => { if (!busy) setReportTarget(null); }}
        onConfirm={submitReport}
        title={t('reportedMessages')}
        description={`${t('reason')} — ${t('details')}`}
        label={t('reason')}
        placeholder={t('reason')}
        confirmLabel={t('send')}
        multiline
        busy={busy}
      />

      {statusTarget?.status === 'open' ? (
        <ConfirmDialog
          open
          onClose={() => { if (!busy) setStatusTarget(null); }}
          onConfirm={() => changeStatus('')}
          title={t('unrestrict')}
          description={t('confirmDescription')}
          confirmLabel={t('confirm')}
          tone="primary"
          busy={busy}
        />
      ) : (
        <PromptDialog
          open={Boolean(statusTarget)}
          onClose={() => { if (!busy) setStatusTarget(null); }}
          onConfirm={changeStatus}
          title={t('restrict')}
          description={`${t('reason')} — ${t('details')}`}
          label={t('reason')}
          placeholder={t('reason')}
          confirmLabel={t('restrict')}
          multiline
          busy={busy}
        />
      )}

      <ConfirmDialog
        open={Boolean(resolveTarget)}
        onClose={() => { if (!busy) setResolveTarget(null); }}
        onConfirm={resolveReport}
        title={resolveTarget?.status === 'reviewed' ? t('reviewed') : t('reject')}
        description={`${t('reportedMessages')} — ${t('details')}`}
        confirmLabel={resolveTarget?.status === 'reviewed' ? t('reviewed') : t('reject')}
        tone="primary"
        busy={busy}
      />

      {!canMessage && !isAdmin && (
        <div className="mt-5"><Alert variant="warning" title={t('noPermission')}>{t('featureAccess')}</Alert></div>
      )}
    </div>
  );
}
