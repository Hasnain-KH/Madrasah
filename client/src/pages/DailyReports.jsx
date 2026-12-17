import { useEffect, useState } from 'react';
import { CheckCircle2, Clock3, Eye, FileText, Pencil, Plus, Search, SlidersHorizontal, UserRound } from 'lucide-react';
import * as api from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../context/I18nContext.jsx';
import {
  ActionMenu, ActionMenuItem, Badge, Card, DataTable, ErrorState, Field, Modal, ModalFooter, PageHeader, Pagination,
  PromptDialog, StatCard, TextRow, Toolbar,
} from '../components/Ui.jsx';
import notify, { messageOf } from '../utils/feedback.js';

const empty = {
  student: '', date: new Date().toISOString().slice(0, 10), subject: 'Quran', surahName: '',
  previousLesson: '', newLesson: '', memorizationProgress: '', revision: '', mistakes: 0,
  performanceRating: 3, remarks: '', nextLessonTarget: '',
};

export default function DailyReports() {
  const { role } = useAuth();
  const { t } = useI18n();
  const isStaff = role === 'admin' || role === 'teacher';
  const [result, setResult] = useState({ data: [], meta: null });
  const [filters, setFilters] = useState({ status: '', search: '', page: 1 });
  const [students, setStudents] = useState([]);
  const [classes, setClasses] = useState([]);
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState(empty);
  const [saving, setSaving] = useState(false);
  const [reviewingId, setReviewingId] = useState(null);
  const [correction, setCorrection] = useState(null);
  const [correcting, setCorrecting] = useState(false);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState(null);

  const load = () => {
    setError(null);
    setLoading(true);
    return api.getMeta('/reports', filters)
      .then(setResult)
      .catch(setError)
      .finally(() => setLoading(false));
  };
  useEffect(() => { load(); }, [filters.status, filters.search, filters.page]);

  useEffect(() => {
    if (!isStaff) return;
    api.get('/students?limit=200').then((r) => setStudents(r.data || r)).catch(() => {});
    api.get('/classes?limit=200').then((r) => setClasses(r.data || r)).catch(() => {});
  }, [isStaff]);

  const submit = async (event) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await api.post('/reports', {
        ...form,
        mistakes: Number(form.mistakes),
        performanceRating: Number(form.performanceRating),
      });
      notify.success(t('reportSubmitted'));
      setModal(false);
      setForm(empty);
      load();
    } catch (err) {
      notify.error(t('actionFailed'), messageOf(err, 'Could not submit report'));
    } finally {
      setSaving(false);
    }
  };

  const review = async (row) => {
    if (reviewingId) return;
    setReviewingId(row._id);
    try {
      await api.patch(`/reports/${row._id}/review`, {});
      notify.success(t('reportReviewed'));
      load();
      setDetail(null);
    } catch (err) {
      notify.error(t('actionFailed'), messageOf(err, 'Review failed'));
    } finally {
      setReviewingId(null);
    }
  };

  const submitCorrection = async (note) => {
    if (correcting || !correction || !note?.trim()) return;
    setCorrecting(true);
    try {
      await api.patch(`/reports/${correction._id}/request-correction`, { note: note.trim() });
      notify.success(t('correctionRequested'));
      setCorrection(null);
      load();
    } catch (err) {
      notify.error(t('actionFailed'), messageOf(err, 'Could not request correction'));
    } finally {
      setCorrecting(false);
    }
  };

  const rowActions = (row) => {
    const actions = [
      <ActionMenuItem key="view" onClick={() => setDetail(row)}>
        <Eye className="h-4 w-4" /> {t('view')}
      </ActionMenuItem>,
    ];
    if (role === 'admin' && ['submitted', 'correction_requested'].includes(row.status)) {
      actions.push(
        <ActionMenuItem key="review" disabled={Boolean(reviewingId)} onClick={() => review(row)}>
          <CheckCircle2 className="h-4 w-4" />
          {reviewingId === row._id ? t('loading') : t('review')}
        </ActionMenuItem>,
      );
    }
    if (role === 'teacher' && ['submitted', 'reviewed'].includes(row.status)) {
      actions.push(
        <ActionMenuItem key="correction" onClick={() => setCorrection(row)}>
          <Pencil className="h-4 w-4" /> {t('requestCorrection')}
        </ActionMenuItem>,
      );
    }
    return actions.length > 1
      ? <ActionMenu label={t('actions')}>{actions}</ActionMenu>
      : actions[0];
  };

  const columns = [
    {
      key: 'date', header: t('date'),
      render: (row) => new Date(row.date).toLocaleDateString(),
    },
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
    { key: 'subject', header: t('subject') },
    { key: 'surahName', header: t('surah') },
    { key: 'newLesson', header: t('newLesson') },
    { key: 'mistakes', header: t('mistakes') },
    { key: 'performanceRating', header: t('rating') },
    { key: 'teacher', header: t('teachers'), render: (row) => row.teacher?.name || '—' },
    { key: 'status', header: t('status'), render: (row) => <Badge value={row.status} /> },
    { key: 'actions', header: t('actions'), render: (row) => rowActions(row) },
  ];

  const reviewed = result.data.filter((item) => item.status === 'reviewed').length;
  const needsReview = result.data.filter((item) => ['submitted', 'correction_requested'].includes(item.status)).length;

  return (
    <div>
      <PageHeader
        title={t('dailyReports')}
        eyebrow={t('studentProgress')}
        subtitle={t('dailyReportsHint')}
        icon={FileText}
      >
        {isStaff && (
          <button className="btn-primary" onClick={() => setModal(true)}>
            <Plus className="h-4 w-4" /> {t('newReport')}
          </button>
        )}
      </PageHeader>

      <div className="mb-5 grid gap-4 sm:grid-cols-3">
        <StatCard icon={FileText} label={t('recordsInView')} value={result.meta?.total ?? result.data.length} />
        <StatCard icon={Clock3} label={t('pendingReview')} value={needsReview} tone="amber" />
        <StatCard icon={CheckCircle2} label={t('completed')} value={reviewed} tone="sky" />
      </div>

      <Card className="p-4 sm:p-5">
        <Toolbar>
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <input
              className="input ps-9"
              placeholder={`${t('search')} ${t('dailyReports')}`}
              aria-label={t('search')}
              value={filters.search}
              onChange={(e) => setFilters({ ...filters, search: e.target.value, page: 1 })}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-ink-400" />
            <select
              className="input w-full min-w-[180px] max-w-[200px]"
              aria-label={t('status')}
              value={filters.status}
              onChange={(e) => setFilters({ ...filters, status: e.target.value, page: 1 })}
            >
              <option value="">{t('allStatuses')}</option>
              {['draft', 'submitted', 'correction_requested', 'reviewed'].map((status) => (
                <option key={status} value={status}>{status.replaceAll('_', ' ')}</option>
              ))}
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
                icon: FileText,
                title: t('noRecords'),
                hint: t('reportFilterHint'),
              }}
            />
            <Pagination meta={result.meta} onChange={(page) => setFilters({ ...filters, page })} />
          </>
        )}
      </Card>

      <Modal
        open={modal}
        onClose={() => setModal(false)}
        title={t('recordDailyPerformance')}
        description={t('reportFormDescription')}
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
          <Field label={t('date')}>
            <input className="input" type="date" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
          </Field>
          <Field label="Subject / lesson">
            <input className="input" required value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
          </Field>
          <Field label="Surah name">
            <input className="input" value={form.surahName} onChange={(e) => setForm({ ...form, surahName: e.target.value })} />
          </Field>
          <Field label={t('class')}>
            <select className="input" value={form.classId || ''} onChange={(e) => setForm({ ...form, classId: e.target.value })}>
              <option value="">{t('autoFromStudent')}</option>
              {classes.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="Previous lesson (Sabaq)">
            <input className="input" value={form.previousLesson} onChange={(e) => setForm({ ...form, previousLesson: e.target.value })} />
          </Field>
          <Field label="New lesson">
            <input className="input" value={form.newLesson} onChange={(e) => setForm({ ...form, newLesson: e.target.value })} />
          </Field>
          <Field label="Memorization progress">
            <input className="input" value={form.memorizationProgress} onChange={(e) => setForm({ ...form, memorizationProgress: e.target.value })} />
          </Field>
          <Field label="Revision (Daur)">
            <input className="input" value={form.revision} onChange={(e) => setForm({ ...form, revision: e.target.value })} />
          </Field>
          <Field label="Number of mistakes">
            <input className="input" type="number" min="0" value={form.mistakes} onChange={(e) => setForm({ ...form, mistakes: e.target.value })} />
          </Field>
          <Field label="Performance rating (1–5)">
            <input className="input" type="number" min="1" max="5" value={form.performanceRating} onChange={(e) => setForm({ ...form, performanceRating: e.target.value })} />
          </Field>
          <Field label="Next lesson target">
            <input className="input" value={form.nextLessonTarget} onChange={(e) => setForm({ ...form, nextLessonTarget: e.target.value })} />
          </Field>
          <Field label="Teacher remarks" className="sm:col-span-2">
            <textarea className="textarea" rows={2} value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} />
          </Field>
          <ModalFooter className="sm:col-span-2">
            <button type="button" className="btn-secondary" onClick={() => setModal(false)}>{t('cancel')}</button>
            <button type="submit" className="btn-primary" disabled={saving}>
              {saving && <span className="animate-pulse">{t('loading')}</span>}
              {!saving && 'Submit report'}
            </button>
          </ModalFooter>
        </form>
      </Modal>

      <Modal
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title="Report details"
        description={detail ? `${detail.student?.firstName || ''} ${detail.student?.lastName || ''} · ${new Date(detail.date).toLocaleDateString()}` : undefined}
        wide
      >
        {detail && (
          <>
            <div className="grid gap-x-6 sm:grid-cols-2">
              <TextRow label={t('student')} value={`${detail.student?.firstName || ''} ${detail.student?.lastName || ''}`} />
              <TextRow label={t('date')} value={new Date(detail.date).toLocaleDateString()} />
              <TextRow label={t('subject')} value={detail.subject} />
              <TextRow label="Surah" value={detail.surahName} />
              <TextRow label={t('class')} value={detail.className} />
              <TextRow label={t('teacher')} value={detail.teacher?.name} />
              <TextRow label={t('status')} value={<Badge value={detail.status} />} />
              <TextRow label="Mistakes" value={detail.mistakes} />
              <TextRow label="Performance rating" value={detail.performanceRating} />
            </div>
            <div className="mt-3 border-t border-line pt-2">
              <TextRow label="Previous lesson (Sabaq)" value={detail.previousLesson} />
              <TextRow label="New lesson" value={detail.newLesson} />
              <TextRow label="Memorization progress" value={detail.memorizationProgress} />
              <TextRow label="Revision (Daur)" value={detail.revision} />
              <TextRow label="Next lesson target" value={detail.nextLessonTarget} />
              <TextRow label={t('remarks')} value={detail.remarks} />
              {detail.correctionNote && <TextRow label={t('correctionReason')} value={detail.correctionNote} />}
            </div>
            <ModalFooter>{rowActions(detail)}</ModalFooter>
          </>
        )}
      </Modal>

      <PromptDialog
        open={Boolean(correction)}
        onClose={() => { if (!correcting) setCorrection(null); }}
        onConfirm={submitCorrection}
        title={t('requestCorrection')}
        description={correction ? `${correction.student?.firstName || ''} ${correction.student?.lastName || ''} · ${new Date(correction.date).toLocaleDateString()}` : undefined}
        label={t('correctionReason')}
        placeholder={t('correctionReason')}
        confirmLabel={t('requestCorrection')}
        multiline
        busy={correcting}
      />
    </div>
  );
}
