import { useEffect, useRef, useState } from 'react';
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
const asList = (result) => (Array.isArray(result) ? result : result?.data || []);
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
  const [absentFilters, setAbsentFilters] = useState({ date: today(), classId: '', page: 1, limit: 20 });
  const [repeatedFilters, setRepeatedFilters] = useState({ date: today(), classId: '', page: 1, limit: 20 });
  const [absent, setAbsent] = useState({ data: [], meta: null });
  const [repeated, setRepeated] = useState({ data: [], meta: null });
  const [summary, setSummary] = useState(null);
  const [policy, setPolicy] = useState(null);
  const [classes, setClasses] = useState([]);
  const [absentError, setAbsentError] = useState(null);
  const [repeatedError, setRepeatedError] = useState(null);
  const [summaryError, setSummaryError] = useState(null);
  const [policyError, setPolicyError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [repeatedLoading, setRepeatedLoading] = useState(true);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const summaryController = useRef(null);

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
    summaryController.current?.abort();
    const controller = new AbortController();
    summaryController.current = controller;
    setSummaryLoading(true);
    setSummaryError(null);
    const params = { date: absentFilters.date };
    if (absentFilters.classId) params.classId = absentFilters.classId;
    return api.getAbortable('/attendance-insights/summary', params, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setSummary(data); return data; })
      .catch((err) => {
        if (!controller.signal.aborted && err?.code !== 'ERR_CANCELED') setSummaryError(err);
      })
      .finally(() => { if (!controller.signal.aborted) setSummaryLoading(false); });
  };
  const loadPolicy = () => {
    if (!isAdmin) return Promise.resolve();
    return api.get('/attendance-insights/policy')
      .then((data) => { setPolicy(data); setPolicyError(null); })
      .catch(setPolicyError);
  };

  useEffect(() => { loadAbsent(); }, [absentFilters.date, absentFilters.classId, absentFilters.page]);
  useEffect(() => { loadRepeated(); }, [repeatedFilters.date, repeatedFilters.classId, repeatedFilters.page]);
  useEffect(() => {
    loadSummary();
    return () => summaryController.current?.abort();
  }, [absentFilters.date, absentFilters.classId]);
  useEffect(() => { loadPolicy(); }, [isAdmin]);
  useEffect(() => {
    if (!canManage) return;
    api.get('/classes?limit=200').then(asList).then(setClasses).catch(() => setClasses([]));
  }, [canManage]);

  const changeDate = (date) => {
    setAbsentFilters({ ...absentFilters, date, page: 1 });
    setRepeatedFilters({ ...repeatedFilters, date, page: 1 });
  };
  const changeClass = (classId) => {
    setAbsentFilters({ ...absentFilters, classId, page: 1 });
    setRepeatedFilters({ ...repeatedFilters, classId, page: 1 });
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
      const payload = { date: absentFilters.date };
      if (absentFilters.classId) payload.classId = absentFilters.classId;
      const data = await api.post('/attendance-insights/notify', payload);
      notify.success(t('saved'), `${t('absentRecordsReviewed')}: ${data?.notified ?? 0}`);
      setNotifyOpen(false);
      await loadSummary();
    } catch (err) {
      notify.error(t('actionFailed'), messageOf(err, t('genericError')));
    } finally {
      setNotifyBusy(false);
    }
  };

  const exportFile = async (url, extension) => {
    if (tab !== 'absent') return;
    try {
      const params = { date: absentFilters.date };
      if (absentFilters.classId) params.classId = absentFilters.classId;
      await api.download(url, params, `absentees-${absentFilters.date}.${extension}`);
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
      render: (row) => (
        <Badge
          value={row.needsFollowUp ? 'needsFollowUp' : 'inactive'}
          label={row.needsFollowUp ? t('needsFollowUp') : t('no')}
        />
      ),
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
          <span className="inline-flex" title={tab !== 'absent' ? t('exportAbsentTabOnly') : undefined}>
            <button
              type="button"
              className="btn-secondary"
              disabled={tab !== 'absent'}
              onClick={() => exportFile('/attendance-insights/export/pdf', 'pdf')}
            >
              <Download className="h-4 w-4" /> {t('exportPdf')}
            </button>
          </span>
          <span className="inline-flex" title={tab !== 'absent' ? t('exportAbsentTabOnly') : undefined}>
            <button
              type="button"
              className="btn-secondary"
              disabled={tab !== 'absent'}
              onClick={() => exportFile('/attendance-insights/export/excel', 'xlsx')}
            >
              <Download className="h-4 w-4" /> {t('exportExcel')}
            </button>
          </span>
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

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 min-[1280px]:grid-cols-3 min-[1440px]:grid-cols-4 min-[1536px]:grid-cols-6">
        <StatCard icon={CalendarX2} label={t('absentToday')} value={summary?.overall?.absent ?? 0} tone="rose" loading={summaryLoading} />
        <StatCard
          icon={ClipboardList}
          label={t('attendanceRate')}
          value={summary ? `${summary.overall?.percentage ?? 0}%` : '—'}
          loading={summaryLoading}
        />
        <StatCard
          icon={BellRing}
          label={t('needsFollowUp')}
          value={summary?.followUp?.students ?? 0}
          tone="amber"
          loading={summaryLoading}
        />
        <StatCard
          icon={ClipboardList}
          label={t('missingSubmissions')}
          value={missingSubmissions}
          tone="warning"
          loading={summaryLoading}
        />
        <StatCard icon={Settings2} label={t('absenceThreshold')} value={summary?.threshold ?? '—'} tone="violet" loading={summaryLoading} />
        <StatCard icon={CalendarX2} label={t('windowDays')} value={summary?.period?.windowDays ?? '—'} tone="sky" loading={summaryLoading} />
      </div>

      {summaryError && (
        <div className="mt-4"><ErrorState message={messageOf(summaryError, t('genericError'))} onRetry={loadSummary} /></div>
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
            <ErrorState message={messageOf(policyError, t('genericError'))} onRetry={loadPolicy} />
          ) : (
            <div className="grid gap-x-6 sm:grid-cols-2">
              <TextRow label={t('absenceThreshold')} value={policy?.absenceThreshold ?? '—'} />
              <TextRow label={t('windowDays')} value={policy?.windowDays ?? '—'} />
              <TextRow label={t('notifyParents')} value={<Badge value={policy?.notifyParents ? 'active' : 'inactive'} label={policy?.notifyParents ? t('yes') : t('no')} />} />
              <TextRow label={t('notifyAdmins')} value={<Badge value={policy?.notifyAdmins ? 'active' : 'inactive'} label={policy?.notifyAdmins ? t('yes') : t('no')} />} />
              <TextRow label={t('trackSubmission')} value={<Badge value={policy?.trackSubmission ? 'active' : 'inactive'} label={policy?.trackSubmission ? t('yes') : t('no')} />} />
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
          <select
            className="select w-full min-w-[160px] max-w-[220px]"
            aria-label={t('classes')}
            value={absentFilters.classId}
            onChange={(event) => changeClass(event.target.value)}
          >
            <option value="">{t('allClasses')}</option>
            {classes.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}
          </select>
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
            <span>{t('trackSubmission')}</span>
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
