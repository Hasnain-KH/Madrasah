import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CircleCheck, CircleX, KeyRound, Pencil, Plus, School, Search, UserRound, UsersRound,
} from 'lucide-react';
import notify, { messageOf } from '../utils/feedback.js';
import * as api from '../api/client.js';
import { useI18n } from '../context/I18nContext.jsx';
import {
  Badge, Card, ConfirmDialog, DataTable, ErrorState, Field, InlineNote,
  Modal, ModalFooter, PageHeader, Pagination, Toolbar,
} from '../components/Ui.jsx';

const empty = {
  name: '', email: '', password: '', employeeId: '', phone: '',
  specialization: '', isExaminer: false,
};
const idOf = (value) => (value && typeof value === 'object' ? value._id : value);

export default function Teachers() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [result, setResult] = useState({ data: [], meta: null });
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState(empty);
  const [resetForm, setResetForm] = useState({ password: '', confirm: '' });
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [error, setError] = useState(null);
  const [photoFile, setPhotoFile] = useState(null);

  const uploadPhoto = async (resourceType, resourceId) => {
    if (!photoFile) return;
    const body = new FormData();
    body.append('file', photoFile);
    body.append('resourceType', resourceType);
    body.append('resourceId', resourceId);
    await api.upload('/media/profile-photo', body);
  };

  const load = () => {
    setError(null);
    return api.getMeta('/teachers', { search, page, limit: 15 }).then(setResult).catch(setError);
  };
  useEffect(() => { load(); }, [search, page]);

  const saveCreate = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      const created = await api.post('/teachers', form);
      try {
        await uploadPhoto('teacher', created._id);
      } catch (uploadError) {
        notify.error(t('photoUploadFailed'), messageOf(uploadError, 'Photo upload failed'));
      }
      notify.success(t('accountCreated'), form.name);
      setModal(null);
      setPhotoFile(null);
      setForm(empty);
      load();
    } catch (err) {
      notify.apiError(err, 'Could not create teacher');
    } finally {
      setSaving(false);
    }
  };

  const openEdit = (row) => {
    setPhotoFile(null);
    setForm({
      name: row.name,
      email: row.email || '',
      password: '',
      employeeId: row.employeeId,
      phone: row.phone || '',
      specialization: row.specialization || '',
      isExaminer: Boolean(row.isExaminer),
    });
    setModal({ type: 'edit', row });
  };

  const saveEdit = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      const { name, email, employeeId, phone, specialization, isExaminer } = form;
      await api.patch(`/teachers/${modal.row._id}`, { name, email, employeeId, phone, specialization, isExaminer });
      try {
        await uploadPhoto('teacher', modal.row._id);
      } catch (uploadError) {
        notify.error(t('photoUploadFailed'), messageOf(uploadError, 'Photo upload failed'));
      }
      notify.success(t('accountUpdated'), modal.row.name);
      setModal(null);
      setPhotoFile(null);
      load();
    } catch (err) {
      notify.apiError(err, 'Could not update teacher');
    } finally {
      setSaving(false);
    }
  };

  const removePhoto = async () => {
    const row = modal?.row;
    if (!row) return;
    setSaving(true);
    try {
      await api.delData('/media/profile-photo', { resourceType: 'teacher', resourceId: row._id });
      notify.success(t('photoRemoved'), row.name);
      setModal(null);
      setPhotoFile(null);
      load();
    } catch (err) {
      notify.apiError(err, 'Could not remove photo');
    } finally {
      setSaving(false);
    }
  };

  const activate = async (row) => {
    try {
      await api.patch(`/teachers/${row._id}`, { isActive: true });
      notify.success(t('activated'), row.name);
      load();
    } catch (err) {
      notify.apiError(err, 'Could not activate teacher');
    }
  };

  const toggleActive = (row) => {
    if (row.isActive) setConfirm({ type: 'deactivate', row });
    else activate(row);
  };

  const confirmDeactivate = async () => {
    const row = confirm?.row;
    if (!row) return;
    setConfirmBusy(true);
    try {
      await api.patch(`/teachers/${row._id}`, { isActive: false });
      notify.success(t('deactivated'), row.name);
      setConfirm(null);
      load();
    } catch (err) {
      notify.apiError(err, 'Could not deactivate teacher');
      setConfirm(null);
    } finally {
      setConfirmBusy(false);
    }
  };

  const resetPassword = async (event) => {
    event.preventDefault();
    if (resetForm.password !== resetForm.confirm) {
      notify.error(t('passwordsDoNotMatch'));
      return;
    }
    setSaving(true);
    try {
      await api.post(`/users/${idOf(modal.row.user)}/reset-password`, { password: resetForm.password });
      notify.success(t('temporaryPasswordSet'), modal.row.name);
      setModal(null);
    } catch (err) {
      notify.apiError(err, 'Could not reset password');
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
          <span className="icon-tile h-9 w-9 rounded-full bg-brand-50 text-brand-700"><UserRound className="h-4 w-4" /></span>
          <div className="min-w-0">
            <p className="truncate font-semibold text-ink-800">{row.name}</p>
            <p className="truncate text-xs text-ink-500">{row.email}</p>
          </div>
        </div>
      ),
    },
    { key: 'employeeId', header: t('employeeId') },
    { key: 'specialization', header: t('specialization') },
    {
      key: 'isExaminer',
      header: t('examiner'),
      render: (row) => <Badge value={row.isExaminer ? 'active' : 'inactive'} />,
    },
    {
      key: 'isActive',
      header: t('status'),
      render: (row) => (
        <span className="inline-flex items-center gap-1.5">
          {row.isActive ? <CircleCheck className="h-3.5 w-3.5 text-success-600" /> : <CircleX className="h-3.5 w-3.5 text-ink-400" />}
          <Badge value={row.isActive ? 'active' : 'inactive'} />
        </span>
      ),
    },
    {
      key: 'actions',
      header: t('actions'),
      render: (row) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" className="btn-secondary btn-sm" onClick={() => openEdit(row)}>
            <Pencil className="h-3.5 w-3.5" />{t('edit')}
          </button>
          <button type="button" className="btn-secondary btn-sm" onClick={() => navigate('/admin/classes')}>
            <School className="h-3.5 w-3.5" />{t('manageClasses')}
          </button>
          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={() => { setResetForm({ password: '', confirm: '' }); setModal({ type: 'reset', row }); }}
          >
            <KeyRound className="h-3.5 w-3.5" />{t('resetPassword')}
          </button>
          <button type="button" className="btn-secondary btn-sm" onClick={() => toggleActive(row)}>
            {row.isActive ? <CircleX className="h-3.5 w-3.5" /> : <CircleCheck className="h-3.5 w-3.5" />}
            {row.isActive ? t('deactivate') : t('activate')}
          </button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        icon={UsersRound}
        title={t('teachers')}
        subtitle={t('teachersHint')}
      >
        <button type="button" className="btn-primary" onClick={() => { setForm(empty); setPhotoFile(null); setModal({ type: 'create' }); }}>
          <Plus className="h-4 w-4" /> {t('addNew')}
        </button>
      </PageHeader>

      <Card className="p-4 sm:p-5">
        <Toolbar>
          <div className="relative min-w-[220px] max-w-sm flex-1">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <input
              className="input ps-9"
              placeholder={`${t('search')} ${t('teachers')}`}
              value={search}
              onChange={(event) => { setSearch(event.target.value); setPage(1); }}
            />
          </div>
        </Toolbar>
        {error ? (
          <ErrorState message={messageOf(error, 'Could not load teachers')} onRetry={load} />
        ) : (
          <>
            <DataTable
              columns={columns}
              rows={result.data}
              empty={{ icon: UsersRound, title: t('noData'), hint: t('noDataHint') }}
            />
            <div className="-mx-4 sm:-mx-5">
              <Pagination meta={result.meta} onChange={setPage} />
            </div>
          </>
        )}
      </Card>

      <Modal open={modal?.type === 'create'} onClose={() => setModal(null)} title={t('createUser')} wide>
        <form onSubmit={saveCreate} className="grid gap-4 sm:grid-cols-2">
          <Field label={t('name')} required>
            <input className="input" autoComplete="name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </Field>
          <Field label={t('email')} required>
            <input className="input" type="email" autoComplete="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </Field>
          <Field label={t('temporaryPassword')} hint={t('passwordPolicy')} required>
            <input className="input" type="password" autoComplete="new-password" required minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          </Field>
          <Field label={t('employeeId')} required>
            <input className="input" autoComplete="off" required value={form.employeeId} onChange={(e) => setForm({ ...form, employeeId: e.target.value })} />
          </Field>
          <Field label={t('phone')}>
            <input className="input" type="tel" autoComplete="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </Field>
          <Field label={t('specialization')}>
            <input className="input" autoComplete="off" value={form.specialization} onChange={(e) => setForm({ ...form, specialization: e.target.value })} />
          </Field>
          <Field label={t('profilePhoto')} hint={t('profilePhotoHint')} className="sm:col-span-2">
            <input
              className="input"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => setPhotoFile(e.target.files?.[0] || null)}
            />
          </Field>
          <label className="flex items-center gap-2 text-sm text-ink-700 sm:col-span-2">
            <input type="checkbox" checked={form.isExaminer} onChange={(e) => setForm({ ...form, isExaminer: e.target.checked })} />
            {t('authorisedExaminer')}
          </label>
          <div className="sm:col-span-2"><InlineNote>{t('assignClasses')}. {t('deliverSecurely')} {t('forceChangeNote')}</InlineNote></div>
          <ModalFooter className="sm:col-span-2">
            <button type="button" className="btn-secondary" onClick={() => setModal(null)}>{t('cancel')}</button>
            <button type="submit" className="btn-primary" disabled={saving}>{saving ? t('loading') : t('save')}</button>
          </ModalFooter>
        </form>
      </Modal>

      <Modal open={modal?.type === 'edit'} onClose={() => setModal(null)} title={`${t('edit')} — ${modal?.row?.name || ''}`} wide>
        <form onSubmit={saveEdit} className="grid gap-4 sm:grid-cols-2">
          <Field label={t('name')} required>
            <input className="input" autoComplete="name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </Field>
          <Field label={t('email')} required>
            <input className="input" type="email" autoComplete="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </Field>
          <Field label={t('employeeId')} required>
            <input className="input" autoComplete="off" required value={form.employeeId} onChange={(e) => setForm({ ...form, employeeId: e.target.value })} />
          </Field>
          <Field label={t('phone')}>
            <input className="input" type="tel" autoComplete="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </Field>
          <Field label={t('specialization')} className="sm:col-span-2">
            <input className="input" autoComplete="off" value={form.specialization} onChange={(e) => setForm({ ...form, specialization: e.target.value })} />
          </Field>
          <Field label={t('profilePhoto')} hint={t('profilePhotoHint')} className="sm:col-span-2">
            <div className="flex flex-wrap items-center gap-2">
              <input
                className="input"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => setPhotoFile(e.target.files?.[0] || null)}
              />
              {modal?.row?.photoUrl && (
                <button type="button" className="btn-secondary btn-sm" disabled={saving} onClick={removePhoto}>
                  {t('removePhoto')}
                </button>
              )}
            </div>
          </Field>
          <label className="flex items-center gap-2 text-sm text-ink-700 sm:col-span-2">
            <input type="checkbox" checked={form.isExaminer} onChange={(e) => setForm({ ...form, isExaminer: e.target.checked })} />
            {t('authorisedExaminer')}
          </label>
          <ModalFooter className="sm:col-span-2">
            <button type="button" className="btn-secondary" onClick={() => setModal(null)}>{t('cancel')}</button>
            <button type="submit" className="btn-primary" disabled={saving}>{saving ? t('loading') : t('save')}</button>
          </ModalFooter>
        </form>
      </Modal>

      <Modal open={modal?.type === 'reset'} onClose={() => setModal(null)} title={`${t('resetPassword')} — ${modal?.row?.name || ''}`} wide>
        <form onSubmit={resetPassword} className="grid gap-4 sm:grid-cols-2">
          <Field label={t('temporaryPassword')} hint={t('passwordPolicy')} required>
            <input className="input" type="password" autoComplete="new-password" required minLength={8} value={resetForm.password} onChange={(e) => setResetForm({ ...resetForm, password: e.target.value })} />
          </Field>
          <Field label={t('confirmPassword')} required>
            <input className="input" type="password" autoComplete="new-password" required minLength={8} value={resetForm.confirm} onChange={(e) => setResetForm({ ...resetForm, confirm: e.target.value })} />
          </Field>
          <div className="sm:col-span-2"><InlineNote>{t('deliverSecurely')} {t('forceChangeNote')}</InlineNote></div>
          <ModalFooter className="sm:col-span-2">
            <button type="button" className="btn-secondary" onClick={() => setModal(null)}>{t('cancel')}</button>
            <button type="submit" className="btn-primary" disabled={saving}>{saving ? t('loading') : t('resetPassword')}</button>
          </ModalFooter>
        </form>
      </Modal>

      <ConfirmDialog
        open={confirm?.type === 'deactivate'}
        onClose={() => setConfirm(null)}
        onConfirm={confirmDeactivate}
        title={t('deactivateAccount')}
        description={t('deactivateTeacherDescription')}
        recordName={confirm?.row?.name}
        confirmLabel={t('deactivate')}
        reversible
        busy={confirmBusy}
      />
    </div>
  );
}
