import { useEffect, useState } from 'react';
import { BellRing, CalendarX2, ClipboardList, Download, Send, Settings2 } from 'lucide-react';
import * as api from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../context/I18nContext.jsx';
import {
  Alert, Badge, Card, ConfirmDialog, DataTable, ErrorState, Field, InlineNote,
  Modal, ModalFooter, PageHeader, Pagination, SectionHeader, StatCard, Tabs,
  TextRow, Toolbar,
} from '../components/Ui.jsx';
import notify, { messageOf } from '../utils/feedback.js';

const today = () => new Date().toISOString().slice(0, 10);
const emptyPolicy = {
  absenceThreshold: 3,
  windowDays: 30,
  notifyParents: true,
  notifyAdmins: true,
  trackSubmission: true,
};

export default function AbsenceFollowUp() {
  const { role } = useAuth();
  const { t, language } = useI18n();
  const canManage = role === 'admin' || role === 'teacher';
  const isAdmin = role === 'admin';

  const [tab, setTab] = useState('absent');
  const [absentFilters, setAbsentFilters] = useState({ date: today(), page: 1, limit: 20 });
  const [repeatedFilters, setRepeatedFilters] = useState({ date: today(), page: 1, limit: 20 });
  const [absent, setAbsent] = useState({ data: [], meta: null });
  const [repeated, setRepeated] = useState({ data: [], meta: null });
  const [summary, setSummary] = useState(null);
  const [policy, setPolicy] = useState(null);
  const [absentError, setAbsentError] = useState(null);
  const [repeatedError, setRepeatedError] = useState(null);
  const [summaryError, setSummaryError] = useState(null);
  const [policyError, setPolicyError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [repeatedLoading, setRepeatedLoading] = useState(true);

  const [policyOpen, setPolicyOpen] = useState(false);
  const [policyConfirm, setPolicyConfirm] = useState(false);
  const [policyForm, setPolicyForm] = useState(emptyPolicy);
  const [policyBusy, setPolicyBusy] = useState(false);
  const [notifyOpen, setNotifyOpen] = useState(false);
  const [notifyBusy, setNotifyBusy] = useState(false);

  const formatDate = (value) => {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    return new Intl.DateTimeFormat(language === 'ur' ? 'ur-PK' : 'en-US', {
      year: 'numeric', month: 'short', day: 'numeric',
    }).format(date);
  };

  const loadAbsent = () => {
    setLoading(true);
    setAbsentError(null);
    return api.getMeta('/attendance-insights/absent-today', absentFilters)
      .then(setAbsent)
      .catch(setAbsentError)
      .finally(() => setLoading(false));
  };
  const loadRepeated = () => {
    setRepeatedLoading(true);
    setRepeatedError(null);
    return api.getMeta('/attendance-insights/repeated', repeatedFilters)
      .then(setRepeated)
      .catch(setRepeatedError)
      .finally(() => setRepeatedLoading(false));
  };
  const loadSummary = () => {
    setSummaryError(null);
    return api.get('/attendance-insights/summary', { date: absentFilters.date })
      .then(setSummary)
      .catch(setSummaryError);
  };
  const loadPolicy = () => {
    if (!isAdmin) return Promise.resolve();
    return api.get('/attendance-insights/policy')
      .then((data) => { setPolicy(data); setPolicyError(null); })
      .catch(setPolicyError);
  };

  useEffect(() => { loadAbsent(); }, [absentFilters.date, absentFilters.page]);
  useEffect(() => { loadRepeated(); }, [repeatedFilters.date, repeatedFilters.page]);
  useEffect(() => { loadSummary(); }, [absentFilters.date]);
  useEffect(() => { loadPolicy(); }, [isAdmin]);

  const changeDate = (date) => {
    setAbsentFilters({ ...absentFilters, date, page: 1 });
    setRepeatedFilters({ ...repeatedFilters, date, page: 1 });
  };

  const openPolicy = () => {
    setPolicyConfirm(false);
    setPolicyForm({
      absenceThreshold: Number(policy?.absenceThreshold ?? emptyPolicy.absenceThreshold),
      windowDays: Number(policy?.windowDays ?? emptyPolicy.windowDays),
      notifyParents: policy?.notifyParents ?? emptyPolicy.notifyParents,
      notifyAdmins: policy?.notifyAdmins ?? emptyPolicy.notifyAdmins,
      trackSubmission: policy?.trackSubmission ?? emptyPolicy.trackSubmission,
    });
    setPolicyOpen(true);
  };

  const savePolicy = (event) => {
    event.preventDefault();
    if (policyBusy) return;
    const threshold = Number(policyForm.absenceThreshold);
    const windowDays = Number(policyForm.windowDays);
    if (threshold < 1 || threshold > 60 || windowDays < 1 || windowDays > 365) {
      notify.error(t('actionFailed'), t('genericError'));
      return;
    }
    setPolicyConfirm(true);
  };

  const performPolicySave = async () => {
    if (policyBusy) return;
    setPolicyBusy(true);
    try {
      const data = await api.patch('/attendance-insights/policy', {
        absenceThreshold: Number(policyForm.absenceThreshold),
        windowDays: Number(policyForm.windowDays),
        notifyParents: Boolean(policyForm.notifyParents),
        notifyAdmins: Boolean(policyForm.notifyAdmins),
        trackSubmission: Boolean(policyForm.trackSubmission),
      });
      setPolicy(data);
      setPolicyOpen(false);
      setPolicyConfirm(false);
      notify.success(t('saved'), t('absenceFollowUp'));
      await Promise.all([loadAbsent(), loadRepeated(), loadSummary()]);
    } catch (err) {
      notify.error(t('actionFailed'), messageOf(err, t('genericError')));
    } finally {
      setPolicyBusy(false);
    }
  };

  const sendFollowUp = async () => {
    if (notifyBusy) return;
    setNotifyBusy(true);
    try {
      const data = await api.post('/attendance-insights/notify', { date: absentFilters.date });
      notify.success(t('saved'), `${t('records')}: ${data?.notified ?? 0}`);
      setNotifyOpen(false);
      await loadSummary();
    } catch (err) {
      notify.error(t('actionFailed'), messageOf(err, t('genericError')));
    } finally {
      setNotifyBusy(false);
    }
  };

  const exportFile = async (url, extension) => {
    try {
      await api.download(url, { date: absentFilters.date }, `absentees-${absentFilters.date}.${extension}`);
    } catch (err) {
      notify.error(t('exportFailed'), messageOf(err, t('actionFailed')));
    }
  };

  const absentColumns = [
    { key: 'date', header: t('date'), render: (row) => formatDate(row.date) },
    {
      key: 'student', header: t('students'),
      render: (row) => (
        <div className="min-w-0">
          <p className="break-words font-semibold text-ink-800">{row.student?.name || '—'}</p>
          <p className="text-xs text-ink-500">{row.student?.admissionNumber || '—'}</p>
        </div>
      ),
    },
    { key: 'class', header: t('classes'), render: (row) => row.className || '—' },
    { key: 'repeated', header: t('repeatedAbsences'), render: (row) => row.repeatedAbsences ?? 0 },
    {
      key: 'status', header: t('status'),
      render: (row) => <Badge value={row.needsFollowUp ? 'needsFollowUp' : 'inactive'} />,
    },
    { key: 'remarks', header: t('remarks'), render: (row) => row.remarks || '—' },
  ];

  const repeatedColumns = [
    {
      key: 'student', header: t('students'),
      render: (row) => (
        <div className="min-w-0">
          <p className="break-words font-semibold text-ink-800">{row.student?.name || '—'}</p>
          <p className="text-xs text-ink-500">{row.student?.admissionNumber || '—'}</p>
        </div>
      ),
    },
    { key: 'count', header: t('records'), render: (row) => row.count ?? 0 },
    { key: 'threshold', header: t('absenceThreshold'), render: (row) => row.threshold ?? '—' },
    { key: 'lastDate', header: t('date'), render: (row) => formatDate(row.lastDate) },
  ];

  if (!canManage) {
    return (
      <div>
        <PageHeader title={t('absenceFollowUp')} subtitle={t('absenceHint')} icon={CalendarX2} />
        <Alert variant="warning" title={t('permissionDenied')}>{t('noPermission')}</Alert>
      </div>
    );
  }

  const missingSubmissions = Array.isArray(summary?.submission)
    ? summary.submission.filter((item) => item.isMissing).length
    : 0;

  return (
    <div>
      <PageHeader title={t('absenceFollowUp')} eyebrow={t('advanced')} subtitle={t('absenceHint')} icon={CalendarX2}>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary" onClick={() => exportFile('/attendance-insights/export/pdf', 'pdf')}>
            <Download className="h-4 w-4" /> {t('exportPdf')}
          </button>
          <button type="button" className="btn-secondary" onClick={() => exportFile('/attendance-insights/export/excel', 'xlsx')}>
            <Download className="h-4 w-4" /> {t('exportExcel')}
          </button>
          <ConfirmDialog
            open={notifyOpen}
            onClose={() => { if (!notifyBusy) setNotifyOpen(false); }}
            onConfirm={sendFollowUp}
            title={t('sendFollowUp')}
            description={t('absenceHint')}
            confirmLabel={t('sendFollowUp')}
            busy={notifyBusy}
          />
          <button type="button" className="btn-primary" onClick={() => setNotifyOpen(true)}>
            <Send className="h-4 w-4" /> {t('sendFollowUp')}
          </button>
        </div>
      </PageHeader>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard icon={CalendarX2} label={t('absentToday')} value={summary?.overall?.absent ?? 0} tone="rose" />
        <StatCard icon={ClipboardList} label={t('attendance')} value={`${summary?.overall?.percentage ?? '—'}`} />
        <StatCard icon={BellRing} label={t('needsFollowUp')} value={missingSubmissions} tone="amber" />
        <StatCard icon={Settings2} label={t('absenceThreshold')} value={summary?.threshold ?? '—'} tone="violet" />
        <StatCard icon={CalendarX2} label={t('windowDays')} value={summary?.period?.windowDays ?? '—'} tone="sky" />
      </div>

      {summaryError && (
        <div className="mt-4"><Alert variant="warning" title={t('overview')}>{messageOf(summaryError, t('genericError'))}</Alert></div>
      )}
      <div className="mt-4"><InlineNote icon={ClipboardList}>{t('separateAttendanceNote')}</InlineNote></div>

      {isAdmin && (
        <Card className="mt-5 p-4 sm:p-5">
          <SectionHeader
            title={t('absenceFollowUp')}
            subtitle={t('absenceHint')}
            icon={Settings2}
            actions={(
              <button type="button" className="btn-secondary btn-sm" onClick={openPolicy}>
                <Settings2 className="h-3.5 w-3.5" /> {t('edit')}
              </button>
            )}
          />
          {policyError ? (
            <Alert variant="warning" title={t('configurationRequired')}>{messageOf(policyError, t('genericError'))}</Alert>
          ) : (
            <div className="grid gap-x-6 sm:grid-cols-2">
              <TextRow label={t('absenceThreshold')} value={policy?.absenceThreshold ?? '—'} />
              <TextRow label={t('windowDays')} value={policy?.windowDays ?? '—'} />
              <TextRow label={t('notifyParents')} value={<Badge value={policy?.notifyParents ? 'active' : 'inactive'} />} />
              <TextRow label={t('notifyAdmins')} value={<Badge value={policy?.notifyAdmins ? 'active' : 'inactive'} />} />
              <TextRow label={t('attendanceRecords')} value={<Badge value={policy?.trackSubmission ? 'active' : 'inactive'} />} />
            </div>
          )}
        </Card>
      )}

      <Tabs
        tabs={[{ key: 'absent', label: t('absentToday') }, { key: 'repeated', label: t('repeatedAbsences') }]}
        active={tab}
        onChange={setTab}
      />

      <Card className="p-4 sm:p-5">
        <Toolbar>
          <span className="icon-tile h-9 w-9 bg-brand-50 text-brand-700"><CalendarX2 className="h-4 w-4" /></span>
          <input
            type="date"
            className="input w-full min-w-[160px] max-w-[210px]"
            aria-label={t('date')}
            value={absentFilters.date}
            onChange={(event) => changeDate(event.target.value)}
          />
          <Badge value={`${(tab === 'absent' ? absent : repeated).meta?.total ?? 0} ${t('records')}`} />
        </Toolbar>

        {tab === 'absent' ? (
          absentError ? <ErrorState message={messageOf(absentError, t('actionFailed'))} onRetry={loadAbsent} /> : (
            <>
              <DataTable
                columns={absentColumns}
                rows={absent.data}
                loading={loading}
                rowKey={(row) => row._id}
                empty={{ icon: CalendarX2, title: t('absentToday'), hint: t('absenceHint') }}
              />
              <Pagination meta={absent.meta} onChange={(page) => setAbsentFilters({ ...absentFilters, page })} />
            </>
          )
        ) : repeatedError ? <ErrorState message={messageOf(repeatedError, t('actionFailed'))} onRetry={loadRepeated} /> : (
          <>
            <DataTable
              columns={repeatedColumns}
              rows={repeated.data}
              loading={repeatedLoading}
              rowKey={(row) => row.student?._id || row._id}
              empty={{ icon: ClipboardList, title: t('repeatedAbsences'), hint: t('absenceHint') }}
            />
            <Pagination meta={repeated.meta} onChange={(page) => setRepeatedFilters({ ...repeatedFilters, page })} />
          </>
        )}
      </Card>

      <Modal open={policyOpen && !policyConfirm} onClose={() => { if (!policyBusy) setPolicyOpen(false); }} title={t('absenceFollowUp')} description={t('absenceHint')}>
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={savePolicy}>
          <Field label={t('absenceThreshold')} required>
            <input
              className="input"
              type="number"
              min="1"
              max="60"
              required
              value={policyForm.absenceThreshold}
              onChange={(event) => setPolicyForm({ ...policyForm, absenceThreshold: event.target.value })}
            />
          </Field>
          <Field label={t('windowDays')} required>
            <input
              className="input"
              type="number"
              min="1"
              max="365"
              required
              value={policyForm.windowDays}
              onChange={(event) => setPolicyForm({ ...policyForm, windowDays: event.target.value })}
            />
          </Field>
          <label className="flex items-start gap-2 rounded-xl border border-line bg-surface-muted p-3 text-sm text-ink-700">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={Boolean(policyForm.notifyParents)}
              onChange={(event) => setPolicyForm({ ...policyForm, notifyParents: event.target.checked })}
            />
            <span>{t('notifyParents')}</span>
          </label>
          <label className="flex items-start gap-2 rounded-xl border border-line bg-surface-muted p-3 text-sm text-ink-700">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={Boolean(policyForm.notifyAdmins)}
              onChange={(event) => setPolicyForm({ ...policyForm, notifyAdmins: event.target.checked })}
            />
            <span>{t('notifyAdmins')}</span>
          </label>
          <label className="flex items-start gap-2 rounded-xl border border-line bg-surface-muted p-3 text-sm text-ink-700 sm:col-span-2">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={Boolean(policyForm.trackSubmission)}
              onChange={(event) => setPolicyForm({ ...policyForm, trackSubmission: event.target.checked })}
            />
            <span>{t('attendanceRecords')}</span>
          </label>
          <ModalFooter className="sm:col-span-2">
            <button type="button" className="btn-secondary" onClick={() => setPolicyOpen(false)} disabled={policyBusy}>{t('cancel')}</button>
            <button type="submit" className="btn-primary" disabled={policyBusy}>{policyBusy ? t('loading') : t('save')}</button>
          </ModalFooter>
        </form>
      </Modal>

      <ConfirmDialog
        open={policyConfirm}
        onClose={() => { if (!policyBusy) setPolicyConfirm(false); }}
        onConfirm={performPolicySave}
        title={t('absenceFollowUp')}
        description={t('confirmDescription')}
        confirmLabel={t('save')}
        busy={policyBusy}
      />
    </div>
  );
}
