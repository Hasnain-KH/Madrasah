import { useEffect, useState } from 'react';
import {
  CalendarClock, ClipboardList, Download, Eye, LogIn, LogOut,
  Megaphone, Pencil, Play, Plus, RefreshCw, Send, Square, VideoOff,
} from 'lucide-react';
import * as api from '../api/client.js';
import JaasMeeting from '../components/JaasMeeting.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../context/I18nContext.jsx';
import {
  ActionMenu, ActionMenuItem, Alert, Badge, Card, ConfirmDialog, DataTable, EmptyState, ErrorState, Field, InlineNote,
  Modal, ModalFooter, PageHeader, Pagination, PromptDialog, SectionHeader, Spinner,
  Tabs, TextRow, Toolbar,
} from '../components/Ui.jsx';
import notify, { messageOf } from '../utils/feedback.js';

const emptySession = {
  title: '', description: '', subject: '', class: '', teacher: '',
  startsAt: '', endsAt: '', academicYear: '', participants: [],
};
const emptyShare = { message: '', title: '', description: '', url: '' };
const asList = (result) => (Array.isArray(result) ? result : result?.data || []);
const statusBadge = (status) => status || 'inactive';
const attendanceBadge = (status) => status || 'inactive';
const toLocalInput = (value) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

export default function OnlineClasses() {
  const { role, user } = useAuth();
  const { t, language } = useI18n();
  const canManage = role === 'admin' || role === 'teacher';
  const canJoin = role === 'teacher' || role === 'parent';

  const [tab, setTab] = useState('sessions');
  const [result, setResult] = useState({ data: [], meta: null });
  const [filters, setFilters] = useState({ page: 1, limit: 20, status: '', classId: '', from: '', to: '' });
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  const [provider, setProvider] = useState(null);
  const [providerError, setProviderError] = useState(null);

  const [classes, setClasses] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [students, setStudents] = useState([]);

  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptySession);
  const [formBusy, setFormBusy] = useState(false);

  const [confirmAction, setConfirmAction] = useState(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [rescheduleTarget, setRescheduleTarget] = useState(null);
  const [rescheduleConfirm, setRescheduleConfirm] = useState(false);
  const [rescheduleForm, setRescheduleForm] = useState({ startsAt: '', endsAt: '', reason: '' });

  const [joinStudent, setJoinStudent] = useState('');
  const [joiningId, setJoiningId] = useState(null);
  const [joinInfo, setJoinInfo] = useState(null);
  const [joinError, setJoinError] = useState(null);

  const [share, setShare] = useState(null);
  const [shareForm, setShareForm] = useState(emptyShare);

  const [attendance, setAttendance] = useState(null);
  const [attendanceLoading, setAttendanceLoading] = useState(false);
  const [attendanceDraft, setAttendanceDraft] = useState({});
  const [attendanceBusyId, setAttendanceBusyId] = useState(null);

  const [reports, setReports] = useState({ data: [], meta: null });
  const [reportFilters, setReportFilters] = useState({ page: 1, limit: 20 });
  const [reportLoading, setReportLoading] = useState(false);
  const [reportError, setReportError] = useState(null);

  const formatDateTime = (value) => {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    return new Intl.DateTimeFormat(language === 'ur' ? 'ur-PK' : 'en-US', {
      dateStyle: 'medium', timeStyle: 'short',
    }).format(date);
  };
  const statusLabel = (status) => ({
    scheduled: t('scheduled'),
    live: t('live'),
    completed: t('completed'),
    cancelled: t('cancelled'),
  }[status] || status || '—');
  const attendanceLabel = (status) => ({
    joined: t('onlineJoined'),
    left: t('onlineLeft'),
    absent: t('absent'),
    unrecorded: t('notRecorded'),
  }[status] || status || '—');
  const nameOf = (id) => {
    const teacher = teachers.find((item) => String(item._id) === String(id));
    return teacher?.name || '—';
  };
  const studentName = (student) => student
    ? `${student.firstName || ''} ${student.lastName || ''}`.trim() || student.admissionNumber
    : '—';
  const canJoinSession = (row) => Boolean(provider?.configured && ['scheduled', 'live'].includes(row?.status));
  const ownTeacher = role === 'teacher'
    ? teachers.find((item) => String(item.user) === String(user?._id))
    : null;

  const load = () => {
    setLoading(true);
    setError(null);
    return api.getMeta('/online-sessions', filters)
      .then(setResult)
      .catch(setError)
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, [filters.page, filters.status, filters.classId, filters.from, filters.to]);

  useEffect(() => {
    let active = true;
    api.get('/online-sessions/provider')
      .then((data) => { if (active) { setProvider(data); setProviderError(null); } })
      .catch((err) => {
        if (!active) return;
        setProviderError(err);
        setProvider({ configured: false, provider: 'unconfigured', note: messageOf(err, t('configurationRequired')) });
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    Promise.allSettled([
      api.get('/students?limit=200'),
      canManage ? api.get('/classes?limit=200') : Promise.resolve([]),
      canManage ? api.get('/teachers?limit=200') : Promise.resolve([]),
    ]).then(([studentRows, classRows, teacherRows]) => {
      if (!active) return;
      setStudents(asList(studentRows.status === 'fulfilled' ? studentRows.value : []));
      setClasses(asList(classRows.status === 'fulfilled' ? classRows.value : []));
      setTeachers(asList(teacherRows.status === 'fulfilled' ? teacherRows.value : []));
    });
    return () => { active = false; };
  }, [canManage]);

  const loadReports = () => {
    setReportLoading(true);
    setReportError(null);
    return api.getMeta('/online-sessions/reports', reportFilters)
      .then(setReports)
      .catch(setReportError)
      .finally(() => setReportLoading(false));
  };

  useEffect(() => {
    if (tab === 'reports' && canManage) loadReports();
  }, [tab, canManage, reportFilters.page]);

  const refreshSession = async (row) => {
    await load();
    if (detail?._id === row?._id) {
      const session = await api.get(`/online-sessions/${row._id}`).catch(() => null);
      if (session) setDetail(session);
    }
  };

  const openDetail = async (row) => {
    setDetailLoading(true);
    setDetail(null);
    setJoinError(null);
    try {
      setDetail(await api.get(`/online-sessions/${row._id}`));
    } catch (err) {
      notify.error(t('actionFailed'), messageOf(err, t('genericError')));
    } finally {
      setDetailLoading(false);
    }
  };

  const openCreate = () => {
    setEditing(null);
    setForm({ ...emptySession, teacher: ownTeacher?._id || '' });
    setFormOpen(true);
  };

  const openEdit = async (row) => {
    setFormBusy(true);
    try {
      const session = await api.get(`/online-sessions/${row._id}`);
      setEditing(session);
      setForm({
        title: session.title || '',
        description: session.description || '',
        subject: session.subject || '',
        class: String(session.class?._id || session.class || ''),
        teacher: String(session.teacher?._id || session.teacher || ''),
        startsAt: toLocalInput(session.startsAt),
        endsAt: toLocalInput(session.endsAt),
        academicYear: session.academicYear || '',
        participants: (session.participants || []).map(String),
      });
      setFormOpen(true);
    } catch (err) {
      notify.error(t('actionFailed'), messageOf(err, t('genericError')));
    } finally {
      setFormBusy(false);
    }
  };

  const classStudents = form.class
    ? students.filter((student) => String(student.currentClass?._id || student.currentClass || '') === String(form.class))
    : [];
  const selectedClass = form.class ? classes.find((item) => String(item._id) === String(form.class)) : null;
  const assignedTeacherIds = (selectedClass?.teachers || []).map((item) => String(item?._id || item));
  const classTeachers = form.class ? teachers.filter((item) => assignedTeacherIds.includes(String(item._id))) : [];
  const teacherOptions = role === 'teacher'
    ? teachers.filter((item) => String(item._id) === String(ownTeacher?._id)
      && (!form.class || assignedTeacherIds.includes(String(item._id))))
    : form.class ? classTeachers : teachers;
  const teacherAssignmentMissing = Boolean(form.class) && teacherOptions.length === 0;

  const changeFormClass = (classId) => {
    const nextClass = classes.find((item) => String(item._id) === String(classId));
    const assigned = (nextClass?.teachers || []).map((item) => String(item?._id || item));
    const teacher = role === 'teacher'
      ? (assigned.includes(String(ownTeacher?._id)) ? String(ownTeacher._id) : '')
      : (assigned.includes(String(form.teacher)) ? form.teacher : '');
    setForm({ ...form, class: classId, teacher, participants: [] });
  };

  const saveSession = async (event) => {
    event.preventDefault();
    if (formBusy) return;
    setFormBusy(true);
    try {
      const reasonPayload = {
        title: form.title.trim(),
        description: form.description.trim() || undefined,
        subject: form.subject.trim() || undefined,
        class: form.class,
        teacher: form.teacher,
        startsAt: new Date(form.startsAt).toISOString(),
        endsAt: new Date(form.endsAt).toISOString(),
        academicYear: form.academicYear.trim() || undefined,
        participants: form.participants.map(String),
      };
      if (editing) await api.patch(`/online-sessions/${editing._id}`, reasonPayload);
      else await api.post('/online-sessions', reasonPayload);
      notify.success(editing ? t('updated') : t('created'), t('onlineClasses'));
      setFormOpen(false);
      await load();
    } catch (err) {
      notify.error(t('actionFailed'), messageOf(err, t('genericError')));
    } finally {
      setFormBusy(false);
    }
  };

  const requestJoin = async (row) => {
    if (joiningId) return;
    if (!canJoinSession(row)) {
      setJoinError({ title: t('configurationRequired'), message: t('configurationRequired') });
      return;
    }
    if (role === 'parent' && !joinStudent) {
      notify.error(t('actionFailed'), t('selectStudent'));
      return;
    }
    setJoiningId(row._id);
    setJoinError(null);
    try {
      const data = await api.post(`/online-sessions/${row._id}/join`, role === 'parent' ? { student: joinStudent } : {});
      if (!data?.token || !data?.appId || !data?.roomName) {
        setJoinError({ title: t('configurationRequired'), message: t('configurationRequired') });
        return;
      }
      setJoinInfo({ ...data, session: row });
      await load();
    } catch (err) {
      if (err?.response?.status === 503) {
        setJoinError({ title: t('configurationRequired'), message: messageOf(err, t('genericError')) });
      } else if (err?.response?.status === 409) {
        setJoinError({ title: t('joinUnavailable'), message: messageOf(err, t('genericError')) });
      } else {
        notify.error(t('actionFailed'), messageOf(err, t('genericError')));
      }
      await load();
    } finally {
      setJoiningId(null);
    }
  };

  const confirmTitle = confirmAction?.type === 'start'
    ? t('startClass')
    : confirmAction?.type === 'end' ? t('endClass') : t('leaveClass');

  const performConfirm = async () => {
    if (!confirmAction || actionBusy) return;
    const { type, row } = confirmAction;
    setActionBusy(true);
    try {
      if (type === 'leave') {
        await api.post(`/online-sessions/${row._id}/leave`, role === 'parent' ? { student: joinStudent } : {});
      } else {
        await api.post(`/online-sessions/${row._id}/${type}`);
      }
      notify.success(t('updated'), t('onlineClasses'));
      setConfirmAction(null);
      await refreshSession(row);
    } catch (err) {
      notify.error(t('actionFailed'), messageOf(err, t('genericError')));
    } finally {
      setActionBusy(false);
    }
  };

  const cancelSession = async (reason) => {
    if (!cancelTarget || actionBusy) return;
    if (reason.trim().length < 3) {
      notify.error(t('actionFailed'), t('genericError'));
      return;
    }
    setActionBusy(true);
    try {
      await api.post(`/online-sessions/${cancelTarget._id}/cancel`, { reason: reason.trim() });
      notify.success(t('updated'), t('onlineClasses'));
      setCancelTarget(null);
      await refreshSession(cancelTarget);
    } catch (err) {
      notify.error(t('actionFailed'), messageOf(err, t('genericError')));
    } finally {
      setActionBusy(false);
    }
  };

  const openReschedule = (row) => {
    setRescheduleTarget(row);
    setRescheduleConfirm(false);
    setRescheduleForm({ startsAt: toLocalInput(row.startsAt), endsAt: toLocalInput(row.endsAt), reason: '' });
  };

  const reschedule = (event) => {
    event.preventDefault();
    if (!rescheduleTarget || actionBusy) return;
    if (rescheduleForm.reason.trim().length < 3 || !rescheduleForm.startsAt || !rescheduleForm.endsAt
      || rescheduleForm.startsAt >= rescheduleForm.endsAt) {
      notify.error(t('actionFailed'), t('genericError'));
      return;
    }
    setRescheduleConfirm(true);
  };

  const performReschedule = async () => {
    if (!rescheduleTarget || actionBusy) return;
    setActionBusy(true);
    try {
      await api.post(`/online-sessions/${rescheduleTarget._id}/reschedule`, {
        startsAt: new Date(rescheduleForm.startsAt).toISOString(),
        endsAt: new Date(rescheduleForm.endsAt).toISOString(),
        reason: rescheduleForm.reason.trim(),
      });
      notify.success(t('updated'), t('onlineClasses'));
      const target = rescheduleTarget;
      setRescheduleTarget(null);
      setRescheduleConfirm(false);
      await refreshSession(target);
    } catch (err) {
      notify.error(t('actionFailed'), messageOf(err, t('genericError')));
    } finally {
      setActionBusy(false);
    }
  };

  const shareSubmit = async (event) => {
    event.preventDefault();
    if (!share || actionBusy) return;
    setActionBusy(true);
    try {
      if (share.kind === 'announcement') {
        await api.post(`/online-sessions/${share.row._id}/announcements`, { message: shareForm.message.trim() });
      } else {
        await api.post(`/online-sessions/${share.row._id}/materials`, {
          title: shareForm.title.trim(),
          description: shareForm.description.trim(),
          url: shareForm.url.trim(),
        });
      }
      notify.success(t('saved'), t('onlineClasses'));
      setShare(null);
      setShareForm(emptyShare);
      const session = await api.get(`/online-sessions/${share.row._id}`).catch(() => null);
      if (session) setDetail(session);
      await load();
    } catch (err) {
      notify.error(t('actionFailed'), messageOf(err, t('genericError')));
    } finally {
      setActionBusy(false);
    }
  };

  const openAttendance = async (row) => {
    setAttendanceLoading(true);
    setAttendance(null);
    try {
      const data = await api.get(`/online-sessions/${row._id}/attendance`);
      setAttendance({ ...data, title: row.title });
      const drafts = {};
      (data.rows || []).forEach((item) => {
        const id = String(item.student?._id || item.student);
        drafts[id] = { status: item.status, notes: item.notes || '' };
      });
      setAttendanceDraft(drafts);
    } catch (err) {
      notify.error(t('actionFailed'), messageOf(err, t('genericError')));
    } finally {
      setAttendanceLoading(false);
    }
  };

  const saveAttendance = async (row) => {
    const id = String(row.student?._id || row.student);
    const draft = attendanceDraft[id] || {};
    if (!draft.status || attendanceBusyId) return;
    setAttendanceBusyId(id);
    try {
      await api.post(`/online-sessions/${attendance.sessionId}/attendance`, {
        student: id,
        status: draft.status,
        notes: draft.notes || '',
      });
      notify.success(t('saved'), t('onlineAttendance'));
      const data = await api.get(`/online-sessions/${attendance.sessionId}/attendance`);
      setAttendance({ ...data, title: attendance.title });
    } catch (err) {
      notify.error(t('actionFailed'), messageOf(err, t('genericError')));
    } finally {
      setAttendanceBusyId(null);
    }
  };

  const exportReport = async () => {
    try {
      await api.download('/online-sessions/reports/export/pdf', reportFilters, 'online-sessions.pdf');
    } catch (err) {
      notify.error(t('exportFailed'), messageOf(err, t('actionFailed')));
    }
  };

  const sessionColumns = [
    {
      key: 'title', header: t('title'),
      render: (row) => (
        <div className="min-w-0">
          <p className="break-words font-semibold text-ink-800">{row.title}</p>
          <p className="truncate text-xs text-ink-500">{row.subject || '—'}</p>
        </div>
      ),
    },
    { key: 'date', header: t('date'), render: (row) => formatDateTime(row.startsAt) },
    { key: 'class', header: t('classes'), render: (row) => row.class?.name || '—' },
    { key: 'teacher', header: t('teacher'), render: (row) => row.teacher?.name || '—' },
    {
      key: 'status', header: t('status'),
      render: (row) => (
        <Badge value={statusBadge(row.status)} label={statusLabel(row.status)} />
      ),
    },
    {
      key: 'actions', header: t('actions'),
      render: (row) => {
        const actions = [
          <ActionMenuItem key="view" onClick={() => openDetail(row)}>
            <Eye className="h-4 w-4" /> {t('view')}
          </ActionMenuItem>,
        ];
        if (canManage && row.status === 'scheduled') {
          actions.push(
            <ActionMenuItem key="edit" onClick={() => openEdit(row)}>
              <Pencil className="h-4 w-4" /> {t('edit')}
            </ActionMenuItem>,
          );
        }
        if (canJoin && ['scheduled', 'live'].includes(row.status)) {
          actions.push(
            <ActionMenuItem
              key="join"
              disabled={!canJoinSession(row) || joiningId === row._id || (role === 'parent' && !joinStudent)}
              title={!canJoinSession(row) ? t('configurationRequired') : undefined}
              onClick={() => requestJoin(row)}
            >
              <LogIn className={`h-4 w-4 ${joiningId === row._id ? 'animate-pulse' : ''}`} /> {t('joinClass')}
            </ActionMenuItem>,
          );
        }
        return actions.length > 1
          ? <ActionMenu label={t('actions')}>{actions}</ActionMenu>
          : actions[0];
      },
    },
  ];

  const reportColumns = [
    { key: 'date', header: t('date'), render: (row) => formatDateTime(row.startsAt) },
    { key: 'title', header: t('title') },
    { key: 'class', header: t('classes'), render: (row) => row.className || '—' },
    { key: 'teacher', header: t('teacher') },
    { key: 'status', header: t('status'), render: (row) => <Badge value={statusBadge(row.status)} label={statusLabel(row.status)} /> },
    { key: 'participants', header: t('students'), render: (row) => row.participants ?? '—' },
    { key: 'joined', header: t('present'), render: (row) => row.joined ?? 0 },
    { key: 'announcements', header: t('announcements'), render: (row) => row.announcements ?? 0 },
  ];

  const activeDetailAction = (type) => {
    if (!detail || !canManage) return false;
    if (type === 'start') return detail.status === 'scheduled';
    if (type === 'end') return detail.status === 'live';
    return ['scheduled', 'live'].includes(detail.status);
  };

  return (
    <div>
      <PageHeader title={t('onlineClasses')} eyebrow={t('advanced')} subtitle={t('onlineHint')} icon={CalendarClock}>
        <div className="flex flex-wrap gap-2">
          {canManage && (
            <button type="button" className="btn-secondary" onClick={exportReport}>
              <Download className="h-4 w-4" /> {t('exportPdf')}
            </button>
          )}
          {canManage && (
            <button type="button" className="btn-primary" onClick={openCreate}>
              <Plus className="h-4 w-4" /> {t('create')}
            </button>
          )}
        </div>
      </PageHeader>

      {providerError ? (
        <Alert variant="warning" title={t('configurationRequired')}>{messageOf(providerError, t('genericError'))}</Alert>
      ) : provider && !provider.configured ? (
        <Alert variant="warning" title={t('configurationRequired')}>{t('jitsiSetupRequired')}</Alert>
      ) : (
        <InlineNote icon={CalendarClock}>{t('onlineHint')}</InlineNote>
      )}
      <div className="mt-3"><InlineNote icon={ClipboardList}>{t('separateAttendanceNote')}</InlineNote></div>

      {canManage && (
        <Tabs
          tabs={[{ key: 'sessions', label: t('onlineClasses') }, { key: 'reports', label: t('reports') }]}
          active={tab}
          onChange={setTab}
        />
      )}

      {tab === 'sessions' ? (
        <Card className="p-4 sm:p-5">
          <Toolbar>
            <span className="icon-tile h-9 w-9 bg-brand-50 text-brand-700"><CalendarClock className="h-4 w-4" /></span>
            <select
              className="input w-full min-w-[160px] max-w-[220px]"
              aria-label={t('status')}
              value={filters.status}
              onChange={(event) => setFilters({ ...filters, status: event.target.value, page: 1 })}
            >
              <option value="">{t('allStatuses')}</option>
              {['scheduled', 'live', 'completed', 'cancelled'].map((status) => (
                <option key={status} value={status}>{statusLabel(status)}</option>
              ))}
            </select>
            {canManage && (
              <select
                className="input w-full min-w-[160px] max-w-[220px]"
                aria-label={t('classes')}
                value={filters.classId}
                onChange={(event) => setFilters({ ...filters, classId: event.target.value, page: 1 })}
              >
                <option value="">{t('all')} — {t('classes')}</option>
                {classes.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}
              </select>
            )}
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
            {role === 'parent' && (
              <select
                className="input w-full min-w-[160px] max-w-[240px]"
                aria-label={t('student')}
                value={joinStudent}
                onChange={(event) => setJoinStudent(event.target.value)}
              >
                <option value="">{t('selectStudent')}</option>
                {students.map((student) => (
                  <option key={student._id} value={student._id}>{studentName(student)} — {student.admissionNumber}</option>
                ))}
              </select>
            )}
          </Toolbar>

          {error ? <ErrorState message={messageOf(error, t('actionFailed'))} onRetry={load} /> : (
            <>
              <DataTable
                columns={sessionColumns}
                rows={result.data}
                loading={loading}
                empty={{ icon: CalendarClock, title: t('onlineClasses'), hint: t('onlineHint') }}
              />
              <Pagination meta={result.meta} onChange={(page) => setFilters({ ...filters, page })} />
            </>
          )}
        </Card>
      ) : (
        <Card className="p-4 sm:p-5">
          <SectionHeader
            title={t('reports')}
            subtitle={t('separateAttendanceNote')}
            icon={ClipboardList}
            actions={(
              <button type="button" className="btn-secondary btn-sm" onClick={exportReport}>
                <Download className="h-3.5 w-3.5" /> {t('exportPdf')}
              </button>
            )}
          />
          {reportError ? <ErrorState message={messageOf(reportError, t('actionFailed'))} onRetry={loadReports} /> : (
            <>
              <DataTable
                columns={reportColumns}
                rows={reports.data}
                loading={reportLoading}
                empty={{ icon: ClipboardList, title: t('reports'), hint: t('onlineHint') }}
              />
              <Pagination meta={reports.meta} onChange={(page) => setReportFilters({ ...reportFilters, page })} />
            </>
          )}
        </Card>
      )}

      <Modal
        open={Boolean(detail) || detailLoading}
        onClose={() => setDetail(null)}
        title={t('onlineClasses')}
        description={detail ? detail.title : undefined}
        wide
      >
        {detailLoading ? <Spinner /> : detail && (
          <div className="space-y-5">
            <div className="grid gap-x-6 sm:grid-cols-2">
              <TextRow label={t('title')} value={detail.title} />
              <TextRow label={t('status')} value={<Badge value={statusBadge(detail.status)} label={statusLabel(detail.status)} />} />
              <TextRow label={t('date')} value={formatDateTime(detail.startsAt)} />
              <TextRow label={t('endTime')} value={formatDateTime(detail.endsAt)} />
              <TextRow label={t('classes')} value={detail.class?.name || classes.find((item) => String(item._id) === String(detail.class))?.name || '—'} />
              <TextRow label={t('teacher')} value={nameOf(detail.teacher?._id || detail.teacher)} />
              <TextRow label={t('provider')} value={detail.provider || '—'} />
              <TextRow label={t('notes')} value={detail.description || '—'} />
            </div>

            <div className="flex flex-wrap gap-2 border-t border-line pt-4">
              {canManage && activeDetailAction('start') && (
                <button type="button" className="btn-secondary btn-sm" disabled={actionBusy} onClick={() => setConfirmAction({ type: 'start', row: detail })}>
                  <Play className="h-3.5 w-3.5" /> {t('startClass')}
                </button>
              )}
              {canManage && activeDetailAction('end') && (
                <button type="button" className="btn-secondary btn-sm" disabled={actionBusy} onClick={() => setConfirmAction({ type: 'end', row: detail })}>
                  <Square className="h-3.5 w-3.5" /> {t('endClass')}
                </button>
              )}
              {canManage && activeDetailAction('cancel') && (
                <button type="button" className="btn-secondary btn-sm" disabled={actionBusy} onClick={() => setCancelTarget(detail)}>
                  <VideoOff className="h-3.5 w-3.5" /> {t('cancel')}
                </button>
              )}
              {canManage && detail.status === 'scheduled' && (
                <button type="button" className="btn-secondary btn-sm" disabled={actionBusy} onClick={() => openReschedule(detail)}>
                  <RefreshCw className="h-3.5 w-3.5" /> {t('reschedule')}
                </button>
              )}
              {canManage && (
                <button type="button" className="btn-secondary btn-sm" onClick={() => openAttendance(detail)}>
                  <ClipboardList className="h-3.5 w-3.5" /> {t('onlineAttendance')}
                </button>
              )}
              {canJoin && ['scheduled', 'live'].includes(detail.status) && (
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  disabled={!canJoinSession(detail) || Boolean(joiningId) || (role === 'parent' && !joinStudent)}
                  title={!canJoinSession(detail) ? t('configurationRequired') : undefined}
                  onClick={() => requestJoin(detail)}
                >
                  <LogIn className="h-3.5 w-3.5" /> {t('joinClass')}
                </button>
              )}
              {canJoin && ['scheduled', 'live'].includes(detail.status) && (
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  disabled={actionBusy || (role === 'parent' && !joinStudent)}
                  onClick={() => setConfirmAction({ type: 'leave', row: detail })}
                >
                  <LogOut className="h-3.5 w-3.5" /> {t('leaveClass')}
                </button>
              )}
            </div>

            {joinError && <Alert variant="warning" title={joinError.title || t('configurationRequired')}>{joinError.message}</Alert>}

            {canManage && ['scheduled', 'live'].includes(detail.status) && (
              <div className="grid gap-5 border-t border-line pt-4 lg:grid-cols-2">
                <form className="space-y-3" onSubmit={(event) => {
                  event.preventDefault();
                  setShare({ kind: 'announcement', row: detail });
                  setShareForm({ ...emptyShare, message: shareForm.message });
                }}>
                  <p className="text-sm font-bold text-ink-800">{t('announcements')}</p>
                  <Field label={t('notes')} required>
                    <textarea
                      className="textarea"
                      rows={2}
                      maxLength={1000}
                      value={shareForm.message}
                      onChange={(event) => setShareForm({ ...shareForm, message: event.target.value })}
                    />
                  </Field>
                  <button type="submit" className="btn-secondary btn-sm" disabled={actionBusy || !shareForm.message.trim()}>
                    <Megaphone className="h-3.5 w-3.5" /> {t('shareAnnouncement')}
                  </button>
                </form>
                <form className="space-y-3" onSubmit={(event) => {
                  event.preventDefault();
                  setShare({ kind: 'material', row: detail });
                }}>
                  <p className="text-sm font-bold text-ink-800">{t('materials')}</p>
                  <Field label={t('title')} required>
                    <input className="input" value={shareForm.title} onChange={(event) => setShareForm({ ...shareForm, title: event.target.value })} />
                  </Field>
                  <Field label={t('notes')}>
                    <input className="input" value={shareForm.description} onChange={(event) => setShareForm({ ...shareForm, description: event.target.value })} />
                  </Field>
                  <Field label={t('joinUrl')}>
                    <input className="input" type="url" value={shareForm.url} onChange={(event) => setShareForm({ ...shareForm, url: event.target.value })} />
                  </Field>
                  <button type="submit" className="btn-secondary btn-sm" disabled={actionBusy || !shareForm.title.trim()}>
                    <Send className="h-3.5 w-3.5" /> {t('shareMaterial')}
                  </button>
                </form>
              </div>
            )}

            <div className="grid gap-4 border-t border-line pt-4 lg:grid-cols-2">
              <div>
                <p className="mb-2 text-sm font-bold text-ink-800">{t('announcements')}</p>
                <div className="space-y-2">
                  {(detail.announcements || []).length ? detail.announcements.map((item) => (
                    <div key={item._id} className="rounded-xl border border-line bg-surface-muted px-3 py-2 text-sm text-ink-700">
                      <p className="break-words">{item.message}</p>
                      <p className="mt-1 text-xs text-ink-500">{formatDateTime(item.at)}</p>
                    </div>
                  )) : <p className="text-sm text-ink-500">{t('noData')}</p>}
                </div>
              </div>
              <div>
                <p className="mb-2 text-sm font-bold text-ink-800">{t('materials')}</p>
                <div className="space-y-2">
                  {(detail.materials || []).length ? detail.materials.map((item) => (
                    <div key={item._id} className="rounded-xl border border-line bg-surface-muted px-3 py-2 text-sm text-ink-700">
                      <p className="break-words font-semibold">{item.title}</p>
                      <p className="break-words text-xs text-ink-500">{item.description || '—'}</p>
                      {item.url && <a className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-brand-700" href={item.url} target="_blank" rel="noreferrer">{t('resourceUrl')} <ExternalLink className="h-3 w-3" /></a>}
                    </div>
                  )) : <p className="text-sm text-ink-500">{t('noData')}</p>}
                </div>
              </div>
            </div>
          </div>
        )}
        <ModalFooter>
          <button type="button" className="btn-secondary" onClick={() => setDetail(null)}>{t('close')}</button>
        </ModalFooter>
      </Modal>

      <Modal open={Boolean(joinInfo)} onClose={() => setJoinInfo(null)} title={t('joinClass')} description={joinInfo?.expiresAt ? `${t('meetingTokenExpires')}: ${formatDateTime(joinInfo.expiresAt)}` : undefined} wide>
        {joinInfo && (
          <JaasMeeting
            appId={joinInfo.appId}
            roomName={joinInfo.roomName}
            token={joinInfo.token}
            expiresAt={joinInfo.expiresAt}
            onRenew={() => {
              setJoinInfo(null);
              requestJoin(joinInfo.session);
            }}
            language={language}
          />
        )}
        <ModalFooter>
          <button type="button" className="btn-secondary" onClick={() => setJoinInfo(null)}>{t('close')}</button>
        </ModalFooter>
      </Modal>

      <Modal open={formOpen} onClose={() => { if (!formBusy) setFormOpen(false); }} title={editing ? t('edit') : t('create')} description={t('onlineHint')} wide>
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={saveSession}>
          <Field label={t('title')} required className="sm:col-span-2">
            <input className="input" required maxLength={200} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} />
          </Field>
          <Field label={t('notes')}>
            <textarea className="textarea" rows={2} maxLength={2000} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} />
          </Field>
          <Field label={t('subject')}>
            <input className="input" maxLength={120} value={form.subject} onChange={(event) => setForm({ ...form, subject: event.target.value })} />
          </Field>
          <Field label={t('classes')} required>
            <select
              className="input"
              required
              value={form.class}
              onChange={(event) => changeFormClass(event.target.value)}
            >
              <option value="">{t('selectClass')}</option>
              {classes.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}
            </select>
          </Field>
          <Field
            label={t('teacher')}
            required
            hint={role === 'teacher' ? t('teacherAutoAssigned') : teacherAssignmentMissing ? t('teacherAssignmentRequired') : undefined}
          >
            <select
              className="input"
              required
              disabled={teacherAssignmentMissing}
              value={form.teacher}
              onChange={(event) => setForm({ ...form, teacher: event.target.value })}
            >
              <option value="">{t('teacher')}</option>
              {teacherOptions.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}
            </select>
          </Field>
          <Field label={t('startTime')} required>
            <input className="input" type="datetime-local" required value={form.startsAt} onChange={(event) => setForm({ ...form, startsAt: event.target.value })} />
          </Field>
          <Field label={t('endTime')} required>
            <input className="input" type="datetime-local" required value={form.endsAt} onChange={(event) => setForm({ ...form, endsAt: event.target.value })} />
          </Field>
          <Field label={t('academicYear')}>
            <input className="input" maxLength={20} value={form.academicYear} onChange={(event) => setForm({ ...form, academicYear: event.target.value })} />
          </Field>
          <Field label={t('students')} className="sm:col-span-2" hint={t('multiSelectHint')}>
            <select
              className="input min-h-[110px]"
              multiple
              value={form.participants}
              onChange={(event) => setForm({ ...form, participants: Array.from(event.target.selectedOptions, (option) => option.value) })}
            >
              {classStudents.map((student) => (
                <option key={student._id} value={student._id}>{studentName(student)} — {student.admissionNumber}</option>
              ))}
            </select>
          </Field>
          <ModalFooter className="sm:col-span-2">
            <button type="button" className="btn-secondary" onClick={() => setFormOpen(false)} disabled={formBusy}>{t('cancel')}</button>
            <button type="submit" className="btn-primary" disabled={formBusy}>{formBusy ? t('loading') : t('save')}</button>
          </ModalFooter>
        </form>
      </Modal>

      <Modal
        open={Boolean(rescheduleTarget) && !rescheduleConfirm}
        onClose={() => { if (!actionBusy) setRescheduleTarget(null); }}
        title={t('reschedule')}
        description={t('onlineHint')}
      >
        <form className="space-y-4" onSubmit={reschedule}>
          <Field label={t('startTime')} required>
            <input className="input" type="datetime-local" required value={rescheduleForm.startsAt} onChange={(event) => setRescheduleForm({ ...rescheduleForm, startsAt: event.target.value })} />
          </Field>
          <Field label={t('endTime')} required>
            <input className="input" type="datetime-local" required value={rescheduleForm.endsAt} onChange={(event) => setRescheduleForm({ ...rescheduleForm, endsAt: event.target.value })} />
          </Field>
          <Field label={t('reason')} required>
            <textarea className="textarea" rows={2} required minLength={3} maxLength={500} value={rescheduleForm.reason} onChange={(event) => setRescheduleForm({ ...rescheduleForm, reason: event.target.value })} />
          </Field>
          <ModalFooter>
            <button type="button" className="btn-secondary" onClick={() => setRescheduleTarget(null)} disabled={actionBusy}>{t('cancel')}</button>
            <button type="submit" className="btn-primary" disabled={actionBusy}>{actionBusy ? t('loading') : t('save')}</button>
          </ModalFooter>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(rescheduleTarget) && rescheduleConfirm}
        onClose={() => { if (!actionBusy) setRescheduleConfirm(false); }}
        onConfirm={performReschedule}
        title={t('reschedule')}
        description={t('confirmDescription')}
        confirmLabel={t('reschedule')}
        busy={actionBusy}
      />

      <Modal open={Boolean(share)} onClose={() => { if (!actionBusy) setShare(null); }} title={share?.kind === 'announcement' ? t('shareAnnouncement') : t('shareMaterial')}>
        <form className="space-y-4" onSubmit={shareSubmit}>
          {share?.kind === 'announcement' ? (
            <Field label={t('notes')} required>
              <textarea className="textarea" rows={3} required maxLength={1000} value={shareForm.message} onChange={(event) => setShareForm({ ...shareForm, message: event.target.value })} />
            </Field>
          ) : (
            <>
              <Field label={t('title')} required>
                <input className="input" required maxLength={160} value={shareForm.title} onChange={(event) => setShareForm({ ...shareForm, title: event.target.value })} />
              </Field>
              <Field label={t('notes')}>
                <input className="input" maxLength={1000} value={shareForm.description} onChange={(event) => setShareForm({ ...shareForm, description: event.target.value })} />
              </Field>
              <Field label={t('joinUrl')}>
                <input className="input" type="url" value={shareForm.url} onChange={(event) => setShareForm({ ...shareForm, url: event.target.value })} />
              </Field>
            </>
          )}
          <ModalFooter>
            <button type="button" className="btn-secondary" onClick={() => setShare(null)} disabled={actionBusy}>{t('cancel')}</button>
            <button type="submit" className="btn-primary" disabled={actionBusy}>{actionBusy ? t('loading') : t('send')}</button>
          </ModalFooter>
        </form>
      </Modal>

      <Modal open={attendanceLoading || Boolean(attendance)} onClose={() => setAttendance(null)} title={t('onlineAttendance')} description={attendance?.title} wide>
        {attendanceLoading ? <Spinner /> : attendance && (
          <div className="space-y-4">
            <InlineNote icon={ClipboardList}>{t('separateAttendanceNote')}</InlineNote>
            <div className="grid gap-3 sm:grid-cols-2">
              <TextRow label={t('onlineJoined')} value={attendance.summary?.joined ?? 0} />
              <TextRow label={t('absent')} value={attendance.summary?.absent ?? 0} />
            </div>
            <div className="divide-y divide-line rounded-2xl border border-line">
              {(attendance.rows || []).length ? (attendance.rows || []).map((row) => {
                const id = String(row.student?._id || row.student);
                const draft = attendanceDraft[id] || {};
                return (
                  <div key={id} className="flex flex-wrap items-start gap-3 p-3 sm:p-4">
                    <div className="min-w-0 flex-1">
                      <p className="break-words font-semibold text-ink-800">{studentName(row.student)}</p>
                      <p className="text-xs text-ink-500">{row.student?.admissionNumber || '—'}</p>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <Badge value={attendanceBadge(row.status)} label={attendanceLabel(row.status)} />
                        <select
                          className="input w-full min-w-[140px] max-w-[190px]"
                          aria-label={t('status')}
                          value={draft.status || row.status || 'absent'}
                          onChange={(event) => setAttendanceDraft({ ...attendanceDraft, [id]: { ...draft, status: event.target.value } })}
                        >
                          <option value="joined">{t('present')}</option>
                          <option value="left">{t('leaveClass')}</option>
                          <option value="absent">{t('absent')}</option>
                        </select>
                        <input
                          className="input w-full min-w-[160px] flex-1"
                          aria-label={t('notes')}
                          maxLength={300}
                          placeholder={t('notes')}
                          value={draft.notes || ''}
                          onChange={(event) => setAttendanceDraft({ ...attendanceDraft, [id]: { ...draft, notes: event.target.value } })}
                        />
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn-secondary btn-sm"
                      disabled={attendanceBusyId === id}
                      onClick={() => saveAttendance(row)}
                    >
                      {attendanceBusyId === id ? t('loading') : t('save')}
                    </button>
                  </div>
                );
              }) : (
                <div className="p-3">
                  <EmptyState icon={ClipboardList} title={t('onlineAttendance')} hint={t('noDataHint')} />
                </div>
              )}
            </div>
          </div>
        )}
        <ModalFooter>
          <button type="button" className="btn-secondary" onClick={() => setAttendance(null)}>{t('close')}</button>
        </ModalFooter>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmAction)}
        onClose={() => { if (!actionBusy) setConfirmAction(null); }}
        onConfirm={performConfirm}
        title={confirmTitle}
        description={t('confirmDescription')}
        confirmLabel={confirmTitle}
        busy={actionBusy}
      />
      <PromptDialog
        open={Boolean(cancelTarget)}
        onClose={() => { if (!actionBusy) setCancelTarget(null); }}
        onConfirm={cancelSession}
        title={t('cancel')}
        description={t('confirmDescription')}
        label={t('reason')}
        placeholder={t('reason')}
        confirmLabel={t('confirm')}
        busy={actionBusy}
      />
    </div>
  );
}
