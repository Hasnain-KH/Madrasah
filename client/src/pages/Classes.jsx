import { useEffect, useState } from 'react';
import {
  BookOpenCheck, GraduationCap, Inbox, Pencil, Plus, School, UserRound, UsersRound,
} from 'lucide-react';
import * as api from '../api/client.js';
import { useI18n } from '../context/I18nContext.jsx';
import {
  Badge, Card, DataTable, EmptyState, ErrorState, Field, InlineNote,
  Modal, ModalFooter, PageHeader, SectionHeader, Spinner, StatCard,
} from '../components/Ui.jsx';
import notify, { messageOf } from '../utils/feedback.js';

const empty = { name: '', description: '', category: '', academicYear: String(new Date().getFullYear()), capacity: '' };

export default function Classes() {
  const { t } = useI18n();
  const [classes, setClasses] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [students, setStudents] = useState([]);
  const [modal, setModal] = useState(false);
  const [manage, setManage] = useState(null);
  const [form, setForm] = useState(empty);
  const [selectedTeachers, setSelectedTeachers] = useState([]);
  const [selectedStudents, setSelectedStudents] = useState([]);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [manageLoading, setManageLoading] = useState(false);
  const [manageError, setManageError] = useState(null);
  const [busy, setBusy] = useState('');

  const load = () => {
    setLoading(true);
    setError(null);
    return api.get('/classes?limit=200')
      .then((result) => setClasses(result.data || result))
      .catch((err) => {
        setError(err);
        notify.error(t('actionFailed'), messageOf(err, 'Could not load classes'));
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
    api.get('/teachers?limit=200')
      .then((result) => setTeachers(result.data || result))
      .catch((err) => notify.error(t('actionFailed'), messageOf(err, 'Could not load teachers')));
    api.get('/students?limit=200')
      .then((result) => setStudents(result.data || result))
      .catch((err) => notify.error(t('actionFailed'), messageOf(err, 'Could not load students')));
  }, []);

  const create = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      await api.post('/classes', { ...form, capacity: form.capacity ? Number(form.capacity) : undefined });
      notify.success(t('classCreated'));
      setModal(false);
      setForm(empty);
      load();
    } catch (err) {
      notify.error(t('actionFailed'), messageOf(err, 'Could not create class'));
    } finally {
      setSaving(false);
    }
  };

  const openManage = async (item) => {
    setManage({ ...item, detail: null });
    setManageLoading(true);
    setManageError(null);
    setSelectedTeachers([]);
    setSelectedStudents([]);
    try {
      const detail = await api.get(`/classes/${item._id}`);
      setManage({ ...item, detail });
      setSelectedTeachers((detail.teachers || []).map((teacher) => String(teacher._id)));
    } catch (err) {
      setManageError(err);
      notify.error(t('actionFailed'), messageOf(err, 'Could not load class details'));
    } finally {
      setManageLoading(false);
    }
  };

  const saveTeachers = async () => {
    setBusy('teachers');
    try {
      await api.post(`/classes/${manage._id}/teachers`, { teachers: selectedTeachers });
      notify.success(t('teachersAssigned'));
      await openManage(manage);
      load();
    } catch (err) {
      notify.error(t('actionFailed'), messageOf(err, 'Could not assign teachers'));
    } finally {
      setBusy('');
    }
  };

  const enroll = async () => {
    setBusy('students');
    try {
      await api.post(`/classes/${manage._id}/students`, { students: selectedStudents });
      notify.success(t('enrolledSuccess'));
      await openManage(manage);
      load();
    } catch (err) {
      notify.error(t('actionFailed'), messageOf(err, 'Could not enroll students'));
    } finally {
      setBusy('');
    }
  };

  const transfer = async (studentId) => {
    setBusy(studentId);
    try {
      await api.patch(`/students/${studentId}/transfer`, { classId: manage._id });
      notify.success(t('studentTransferred'), t('historyPreserved'));
      await openManage(manage);
    } catch (err) {
      notify.error(t('actionFailed'), messageOf(err, 'Transfer failed'));
    } finally {
      setBusy('');
    }
  };

  const toggleTeacher = (teacherId) => {
    const id = String(teacherId);
    setSelectedTeachers((items) => (
      items.includes(id) ? items.filter((item) => item !== id) : [...items, id]
    ));
  };

  const columns = [
    {
      key: 'name',
      header: t('class'),
      render: (row) => (
        <div className="flex min-w-0 items-center gap-3">
          <span className="icon-tile h-10 w-10 rounded-xl bg-brand-50 text-brand-700">
            <School className="h-5 w-5" />
          </span>
          <span className="min-w-0">
            <span className="block break-words font-semibold text-ink-800">{row.name}</span>
            <span className="mt-0.5 block break-words text-xs text-ink-500">{row.description || row.category}</span>
          </span>
        </div>
      ),
    },
    { key: 'category', header: t('category') },
    { key: 'academicYear', header: t('academicYear') },
    {
      key: 'studentCount',
      header: t('students'),
      render: (row) => (
        <span className="flex items-center gap-1.5">
          <UsersRound className="h-4 w-4 shrink-0 text-ink-400" /> {row.studentCount ?? 0}
        </span>
      ),
    },
    { key: 'isActive', header: t('status'), render: (row) => <Badge value={row.isActive ? 'active' : 'inactive'} /> },
    {
      key: 'actions',
      header: t('actions'),
      render: (row) => (
        <button className="btn-secondary btn-sm" onClick={() => openManage(row)}>
          <Pencil className="h-3.5 w-3.5" /> {t('manage')}
        </button>
      ),
    },
  ];

  const enrolledStudents = manage?.detail?.students || [];

  return (
    <div>
      <PageHeader
        icon={School}
        title={t('classes')}
        subtitle={t('classesHint')}
      >
        <button className="btn-primary" onClick={() => setModal(true)}>
          <Plus className="h-4 w-4" /> {t('addNew')}
        </button>
      </PageHeader>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard icon={School} label={t('totalClasses')} value={classes.length} tone="brand" />
        <StatCard
          icon={UsersRound}
          label={t('studentsEnrolled')}
          value={classes.reduce((sum, item) => sum + (item.studentCount || 0), 0)}
          tone="sky"
        />
        <StatCard
          icon={BookOpenCheck}
          label={t('activeClasses')}
          value={classes.filter((item) => item.isActive).length}
          tone="violet"
        />
      </div>

      <Card className="mt-5">
        {error ? (
          <ErrorState message={messageOf(error, 'Could not load classes')} onRetry={load} />
        ) : (
          <DataTable
            columns={columns}
            rows={classes}
            loading={loading}
            empty={{ icon: Inbox, title: t('noData'), hint: t('createClassToStart') }}
          />
        )}
      </Card>

      <Modal
        open={modal}
        onClose={() => setModal(false)}
        title={t('createClass')}
        description={t('createClassDescription')}
        wide
      >
        <form onSubmit={create} className="grid gap-4 sm:grid-cols-2">
          <Field label={t('className')} required>
            <input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </Field>
          <Field label={t('category')} required hint={t('classCategoryHint')}>
            <input className="input" required value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} />
          </Field>
          <Field label={t('academicYear')}>
            <input className="input" value={form.academicYear} onChange={(e) => setForm({ ...form, academicYear: e.target.value })} />
          </Field>
          <Field label={t('capacity')}>
            <input className="input" type="number" min="1" value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value })} />
          </Field>
          <Field label={t('description')} className="sm:col-span-2">
            <textarea className="textarea" rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </Field>
          <ModalFooter className="sm:col-span-2">
            <button type="button" className="btn-secondary" onClick={() => setModal(false)}>{t('cancel')}</button>
            <button className="btn-primary" disabled={saving}>{saving ? t('loading') : t('save')}</button>
          </ModalFooter>
        </form>
      </Modal>

      <Modal
        open={Boolean(manage)}
        onClose={() => setManage(null)}
        title={`${t('manage')} — ${manage?.name || ''}`}
        description={manage?.category ? `${manage.category}${manage.academicYear ? ` · ${manage.academicYear}` : ''}` : undefined}
        wide
      >
        {manage && (
          manageLoading ? (
            <Spinner />
          ) : manageError ? (
            <ErrorState
              message={messageOf(manageError, 'Could not load class details')}
              onRetry={() => openManage(manage)}
            />
          ) : (
            <div className="space-y-6">
              <div className="min-w-0 rounded-2xl border border-line bg-surface-muted p-4">
                <SectionHeader
                  title={t('assignedTeachers')}
                  subtitle={t('selectTeachersHint')}
                  icon={UsersRound}
                />
                {teachers.length ? (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {teachers.map((teacher) => {
                      const selected = selectedTeachers.includes(String(teacher._id));
                      return (
                        <label
                          key={teacher._id}
                          className={`flex min-w-0 items-center gap-3 rounded-xl border px-3 py-2.5 text-sm transition ${
                            selected
                              ? 'border-brand-200 bg-brand-50 text-brand-800'
                              : 'border-line bg-surface text-ink-700 hover:border-brand-200'
                          }`}
                        >
                          <input
                            type="checkbox"
                            className="h-4 w-4 shrink-0"
                            checked={selected}
                            onChange={() => toggleTeacher(teacher._id)}
                          />
                          <span className="min-w-0 flex-1">
                            <span className="flex flex-wrap items-center gap-2">
                              <span className="min-w-0 break-words font-semibold">{teacher.name}</span>
                              {teacher.isExaminer && <Badge value={t('authorizedExaminer')} />}
                            </span>
                            {teacher.specialization && (
                              <span className="mt-0.5 block break-words text-xs text-ink-500">{teacher.specialization}</span>
                            )}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                ) : (
                  <EmptyState icon={UsersRound} title={t('noData')} hint={t('addTeachersBefore')} />
                )}
                <ModalFooter>
                  <button className="btn-primary" disabled={busy === 'teachers'} onClick={saveTeachers}>
                    {busy === 'teachers' ? t('loading') : `${t('save')} ${t('teachers')}`}
                  </button>
                </ModalFooter>
              </div>

              <div className="min-w-0 border-t border-line pt-5">
                <SectionHeader
                  title={t('enrolledStudents')}
                  subtitle={`${enrolledStudents.length} ${t('students')}`}
                  icon={GraduationCap}
                />
                {enrolledStudents.length ? (
                  <div className="max-h-56 space-y-2 overflow-y-auto pe-1">
                    {enrolledStudents.map((student) => (
                      <div
                        key={student._id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface px-3 py-2.5 text-sm"
                      >
                        <span className="flex min-w-0 items-center gap-3">
                          <span className="icon-tile h-9 w-9 bg-brand-50 text-brand-700">
                            <UserRound className="h-4 w-4" />
                          </span>
                          <span className="min-w-0">
                            <span className="block break-words font-semibold text-ink-800">
                              {student.firstName} {student.lastName}
                            </span>
                            <span className="mt-0.5 block break-words text-xs text-ink-500">{student.admissionNumber}</span>
                          </span>
                        </span>
                        <button
                          className="btn-secondary btn-sm"
                          disabled={busy === student._id}
                          onClick={() => transfer(student._id)}
                        >
                          {t('transferHere')}
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <EmptyState icon={GraduationCap} title={t('noRecords')} hint={t('noStudentsInClass')} />
                )}

                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <Field
                    label={`${t('students')} · ${t('all')}`}
                    hint={t('multiSelectHint')}
                  >
                    <select
                      className="input min-h-[120px]"
                      value={selectedStudents}
                      multiple
                      size={5}
                      onChange={(event) => setSelectedStudents([...event.target.selectedOptions].map((option) => option.value))}
                    >
                      {students.map((student) => (
                        <option key={student._id} value={student._id}>
                          {student.firstName} {student.lastName} · {student.admissionNumber}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <div className="flex min-w-0 flex-col justify-end gap-3">
                    <InlineNote icon={GraduationCap}>
                      {t('transferPreserves')}
                    </InlineNote>
                    <button
                      className="btn-primary w-full"
                      disabled={!selectedStudents.length || busy === 'students'}
                      onClick={enroll}
                    >
                      {busy === 'students' ? t('loading') : t('enroll')}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )
        )}
      </Modal>
    </div>
  );
}
