import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Eye, GraduationCap, Inbox, Plus, Search, UserRound } from 'lucide-react';
import * as api from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../context/I18nContext.jsx';
import {
  Badge, Card, DataTable, EmptyState, ErrorState, Field, Modal, ModalFooter,
  PageHeader, Pagination, Toolbar,
} from '../components/Ui.jsx';
import notify, { messageOf } from '../utils/feedback.js';

const emptyForm = {
  admissionNumber: '', firstName: '', lastName: '', fatherName: '',
  dateOfBirth: '', contactNumber: '', guardianName: '', guardianPhone: '',
  address: '', admissionDate: new Date().toISOString().slice(0, 10),
  assignedTeacher: '', currentClass: '', educationalLevel: '', enrollmentStatus: 'active',
};

export default function Students() {
  const { role } = useAuth();
  const { t } = useI18n();
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState({ data: [], meta: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [teachers, setTeachers] = useState([]);
  const [classes, setClasses] = useState([]);
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [photoFile, setPhotoFile] = useState(null);

  const base = `/${role}`;
  const search = params.get('search') || '';
  const classId = params.get('classId') || '';
  const page = params.get('page') || '1';

  const load = () => {
    setLoading(true);
    setError(null);
    const endpoint = role === 'parent' ? '/parents/me/children' : '/students';
    const query = role === 'parent' ? {} : { search, classId, page, limit: 15 };
    api.getMeta(endpoint, query)
      .then((result) => setData({
        data: Array.isArray(result) ? result : result.data,
        meta: Array.isArray(result) ? null : result.meta,
      }))
      .catch(setError)
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, [search, classId, page, role]);

  useEffect(() => {
    if (role !== 'admin') return;
    api.get('/teachers?limit=200').then(setTeachers).catch(() => {});
    api.get('/classes?limit=200').then(setClasses).catch(() => {});
  }, [role]);

  const updateParam = (key, value) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    if (key !== 'page') next.delete('page');
    setParams(next);
  };

  const create = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      const payload = { ...form };
      Object.keys(payload).forEach((key) => {
        if (payload[key] === '' && ['assignedTeacher', 'currentClass', 'dateOfBirth'].includes(key)) delete payload[key];
      });
      const created = await api.post('/students', payload);

      if (photoFile) {
        const body = new FormData();
        body.append('file', photoFile);
        body.append('resourceType', 'student');
        body.append('resourceId', created._id);
        try {
          await api.upload('/media/profile-photo', body);
        } catch (uploadError) {
          notify.error(t('photoUploadFailed'), messageOf(uploadError, 'Photo upload failed'));
        }
      }

      notify.success(t('studentRegistered'));
      setModal(false);
      setPhotoFile(null);
      setForm(emptyForm);
      load();
    } catch (err) {
      notify.error(t('actionFailed'), messageOf(err, 'Could not register student'));
    } finally {
      setSaving(false);
    }
  };

  const columns = [
    {
      key: 'name',
      header: t('name'),
      render: (row) => (
        <div className="flex min-w-0 items-center gap-3">
          <span className="icon-tile h-10 w-10 rounded-xl bg-brand-50 text-brand-700">
            <UserRound className="h-5 w-5" />
          </span>
          <span className="min-w-0">
            <span className="block break-words font-semibold text-ink-800">
              {row.fullName || `${row.firstName} ${row.lastName}`}
            </span>
            <span className="mt-0.5 block break-words text-xs text-ink-500">{row.admissionNumber}</span>
          </span>
        </div>
      ),
    },
    { key: 'fatherName', header: t('fatherName') },
    {
      key: 'currentClass',
      header: t('classes'),
      render: (row) => row.currentClass?.name || row.currentClass || '—',
    },
    {
      key: 'assignedTeacher',
      header: t('teachers'),
      render: (row) => row.assignedTeacher?.name || row.assignedTeacher || '—',
    },
    {
      key: 'enrollmentStatus',
      header: t('status'),
      render: (row) => <Badge value={row.enrollmentStatus || row.status} />,
    },
    {
      key: 'actions',
      header: t('actions'),
      render: (row) => (
        <Link
          to={role === 'parent' ? `${base}/children/${row._id}` : `${base}/students/${row._id}`}
          className="btn-secondary btn-sm"
        >
          <Eye className="h-3.5 w-3.5" /> {t('view')}
        </Link>
      ),
    },
  ];

  const subtitle = role === 'admin'
    ? 'Register and manage student records'
    : role === 'teacher'
      ? 'View students and follow their academic progress'
      : "Follow your children's attendance, reports and progress";

  return (
    <div className="student-page space-y-5">
      <PageHeader
        icon={GraduationCap}
        title={role === 'parent' ? t('children') : t('students')}
        subtitle={subtitle}
      >
        {role === 'admin' && (
          <button className="btn-primary" onClick={() => setModal(true)}>
            <Plus className="h-4 w-4" /> {t('addNew')}
          </button>
        )}
      </PageHeader>

      <Card className="student-list-panel overflow-hidden">
        <Toolbar>
          {role !== 'parent' && (
            <>
              <form
                className="flex min-w-0 basis-full flex-wrap items-center gap-2 sm:basis-auto sm:flex-1"
                onSubmit={(event) => {
                  event.preventDefault();
                  updateParam('search', event.currentTarget.elements.search.value.trim());
                }}
              >
                <div className="relative min-w-0 flex-1">
                  <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
                  <input
                    name="search"
                    className="input ps-9"
                    placeholder={t('searchStudentsPlaceholder')}
                    defaultValue={search}
                  />
                </div>
                <button type="submit" className="btn-secondary btn-sm">
                  <Search className="h-4 w-4" /> <span className="hidden sm:inline">{t('search')}</span>
                </button>
              </form>
              <select
                className="input w-full min-w-0 sm:w-auto"
                value={classId}
                onChange={(event) => updateParam('classId', event.target.value)}
              >
                <option value="">{t('all')} {t('classes')}</option>
                {classes.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}
              </select>
            </>
          )}
        </Toolbar>

        {error ? (
          <ErrorState message={messageOf(error, 'Could not load students')} onRetry={load} />
        ) : (
          <>
            <div className="hidden md:block">
              <DataTable
                columns={columns}
                rows={data.data}
                loading={loading}
                empty={{
                  icon: Inbox,
                  title: t('noStudents'),
                  hint: role === 'parent'
                    ? 'Your children will appear here once they are linked to your account.'
                    : 'Register a student to start building their permanent record.',
                }}
              />
            </div>
            <div className="student-mobile-list md:hidden">
              {loading ? (
                <div className="space-y-3 p-4" aria-label={t('loading')} aria-busy="true">
                  {[0, 1, 2].map((item) => (
                    <div key={item} className="student-mobile-skeleton">
                      <span className="skeleton h-11 w-11 rounded-xl" />
                      <span className="min-w-0 flex-1 space-y-2">
                        <span className="skeleton block h-3 w-2/3" />
                        <span className="skeleton block h-3 w-1/3" />
                      </span>
                    </div>
                  ))}
                </div>
              ) : data.data.length ? (
                <ul className="space-y-3 p-4">
                  {data.data.map((student) => (
                    <li key={student._id} className="student-mobile-card">
                      <div className="flex min-w-0 items-start gap-3">
                        <span className="icon-tile h-11 w-11 rounded-xl bg-brand-50 text-brand-700">
                          <UserRound className="h-5 w-5" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="break-words font-bold text-ink-900">
                                {student.fullName || `${student.firstName} ${student.lastName}`}
                              </p>
                              <p className="mt-0.5 break-words text-xs font-medium text-ink-500">{student.admissionNumber}</p>
                            </div>
                            <Badge value={student.enrollmentStatus || student.status} />
                          </div>
                          <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-line pt-3 text-xs">
                            <div className="min-w-0">
                              <dt className="text-ink-500">{t('fatherName')}</dt>
                              <dd className="mt-0.5 break-words font-semibold text-ink-800">{student.fatherName || '—'}</dd>
                            </div>
                            <div className="min-w-0">
                              <dt className="text-ink-500">{t('classes')}</dt>
                              <dd className="mt-0.5 break-words font-semibold text-ink-800">{student.currentClass?.name || student.currentClass || '—'}</dd>
                            </div>
                            <div className="col-span-2 min-w-0">
                              <dt className="text-ink-500">{t('teachers')}</dt>
                              <dd className="mt-0.5 break-words font-semibold text-ink-800">{student.assignedTeacher?.name || student.assignedTeacher || '—'}</dd>
                            </div>
                          </dl>
                          <Link
                            to={role === 'parent' ? `${base}/children/${student._id}` : `${base}/students/${student._id}`}
                            className="btn-secondary btn-sm mt-3 w-full"
                          >
                            <Eye className="h-3.5 w-3.5" /> {t('view')}
                          </Link>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState
                  icon={Inbox}
                  title={t('noStudents')}
                  hint={role === 'parent'
                    ? 'Your children will appear here once they are linked to your account.'
                    : 'Register a student to start building their permanent record.'}
                />
              )}
            </div>
            {data.meta && <Pagination meta={data.meta} onChange={(value) => updateParam('page', String(value))} />}
          </>
        )}
      </Card>

      <Modal
        open={modal}
        onClose={() => setModal(false)}
        title="Register new student"
        description={t('createStudentDescription')}
        wide
      >
        <form onSubmit={create} className="grid gap-4 sm:grid-cols-2">
          {[
            ['admissionNumber', t('admissionNumber'), true],
            ['firstName', t('firstName'), true],
            ['lastName', t('lastName'), true],
            ['fatherName', t('fatherName'), true],
            ['dateOfBirth', 'Date of birth', false, 'date'],
            ['admissionDate', t('admissionDate'), false, 'date'],
            ['contactNumber', t('contactNumber'), false],
            ['guardianName', t('guardianName'), false],
            ['guardianPhone', t('guardianPhone'), false],
            ['educationalLevel', t('educationalLevel'), false],
          ].map(([key, label, required, type]) => (
            <Field key={key} label={label} required={required}>
              <input
                className="input"
                type={type || 'text'}
                required={required}
                value={form[key]}
                onChange={(event) => setForm({ ...form, [key]: event.target.value })}
              />
            </Field>
          ))}
          <Field label={t('classes')}>
            <select className="input" value={form.currentClass} onChange={(event) => setForm({ ...form, currentClass: event.target.value })}>
              <option value="">—</option>
              {classes.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}
            </select>
          </Field>
          <Field label={t('assignedTeacher')}>
            <select className="input" value={form.assignedTeacher} onChange={(event) => setForm({ ...form, assignedTeacher: event.target.value })}>
              <option value="">—</option>
              {teachers.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}
            </select>
          </Field>
          <Field label={t('address')} className="sm:col-span-2">
            <textarea
              className="textarea"
              rows={2}
              value={form.address}
              onChange={(event) => setForm({ ...form, address: event.target.value })}
            />
          </Field>
          <Field label={t('profilePhoto')} hint={t('profilePhotoHint')} className="sm:col-span-2">
            <input
              className="input"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(event) => setPhotoFile(event.target.files?.[0] || null)}
            />
          </Field>
          <ModalFooter className="sm:col-span-2">
            <button type="button" className="btn-secondary" onClick={() => { setModal(false); setPhotoFile(null); }}>{t('cancel')}</button>
            <button className="btn-primary" disabled={saving}>{saving ? t('loading') : t('save')}</button>
          </ModalFooter>
        </form>
      </Modal>
    </div>
  );
}
