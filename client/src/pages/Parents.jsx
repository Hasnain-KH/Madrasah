import { useEffect, useState } from 'react';
import {
  CircleCheck, CircleX, KeyRound, Link2, Pencil, Plus, Search, ShieldCheck,
  Unlink, UserRound, Users,
} from 'lucide-react';
import notify, { messageOf } from '../utils/feedback.js';
import * as api from '../api/client.js';
import { useI18n } from '../context/I18nContext.jsx';
import {
  Badge, Card, ConfirmDialog, DataTable, ErrorState, Field, InlineNote,
  Modal, ModalFooter, PageHeader, SectionHeader, Toolbar,
} from '../components/Ui.jsx';

const emptyAccount = {
  name: '', email: '', password: '', phone: '', relation: '', address: '', occupation: '',
};
const emptyLink = { student: '', relation: '', isPrimary: false };
const idOf = (value) => (value && typeof value === 'object' ? value._id : value);

export default function Parents() {
  const { t } = useI18n();
  const [parents, setParents] = useState([]);
  const [students, setStudents] = useState([]);
  const [search, setSearch] = useState('');
  const [modal, setModal] = useState(null);
  const [linkModal, setLinkModal] = useState(null);
  const [form, setForm] = useState(emptyAccount);
  const [linkForm, setLinkForm] = useState(emptyLink);
  const [resetForm, setResetForm] = useState({ password: '', confirm: '' });
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [error, setError] = useState(null);

  const load = () => {
    setError(null);
    return api.get('/parents').then(setParents).catch(setError);
  };
  useEffect(() => {
    load();
    api.get('/students?limit=200').then((result) => setStudents(result.data || result)).catch(() => {});
  }, []);

  const openCreate = () => { setForm(emptyAccount); setModal({ type: 'create' }); };

  const saveCreate = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      await api.post('/parents', form);
      notify.success(t('accountCreated'), form.name);
      setModal(null);
      load();
    } catch (err) {
      notify.apiError(err, 'Could not create parent');
    } finally {
      setSaving(false);
    }
  };

  const openEdit = (row) => {
    setForm({
      name: row.name,
      email: row.email || row.user?.email || '',
      password: '',
      phone: row.phone || '',
      relation: row.relation || '',
      address: row.address || '',
      occupation: row.occupation || '',
    });
    setModal({ type: 'edit', row });
  };

  const saveEdit = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      const { name, email, phone, relation, address, occupation } = form;
      await api.patch(`/parents/${modal.row._id}`, { name, email, phone, relation, address, occupation });
      notify.success(t('accountUpdated'), modal.row.name);
      setModal(null);
      load();
    } catch (err) {
      notify.apiError(err, 'Could not update parent');
    } finally {
      setSaving(false);
    }
  };

  const activate = async (row) => {
    try {
      await api.patch(`/parents/${row._id}`, { isActive: true });
      notify.success(t('activated'), row.name);
      load();
    } catch (err) {
      notify.apiError(err, 'Could not activate parent');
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
      await api.del(`/parents/${row._id}`);
      notify.success(t('deactivated'), row.name);
      setConfirm(null);
      load();
    } catch (err) {
      notify.apiError(err, 'Could not deactivate parent');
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

  const openLinks = async (row) => {
    try {
      const detail = await api.get(`/parents/${row._id}`);
      setLinkModal({ ...row, links: detail.links });
      setLinkForm(emptyLink);
    } catch (err) {
      notify.apiError(err, 'Could not load links');
    }
  };

  const link = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      await api.post(`/parents/${linkModal._id}/link`, linkForm);
      const linkedStudent = students.find((item) => String(item._id) === String(linkForm.student));
      notify.success(t('studentLinked'), linkedStudent ? `${linkedStudent.firstName} ${linkedStudent.lastName}` : linkModal.name);
      setLinkForm(emptyLink);
      await openLinks(linkModal);
      load();
    } catch (err) {
      notify.apiError(err, 'Could not link student');
    } finally {
      setSaving(false);
    }
  };

  const confirmUnlink = async () => {
    const { studentId, studentName } = confirm || {};
    if (!studentId || !linkModal) return;
    setConfirmBusy(true);
    try {
      await api.del(`/parents/${linkModal._id}/link/${studentId}`);
      notify.success(t('unlinked'), studentName);
      setConfirm(null);
      await openLinks(linkModal);
      load();
    } catch (err) {
      notify.apiError(err, 'Could not remove link');
      setConfirm(null);
    } finally {
      setConfirmBusy(false);
    }
  };

  const query = search.trim().toLowerCase();
  const visibleParents = parents.filter((row) => {
    if (!query) return true;
    return [row.name, row.email || row.user?.email, row.phone, row.relation]
      .some((value) => String(value || '').toLowerCase().includes(query));
  });

  const columns = [
    {
      key: 'name',
      header: t('name'),
      render: (row) => (
        <div className="flex min-w-0 items-center gap-3">
          <span className="icon-tile h-9 w-9 rounded-full bg-brand-50 text-brand-700"><ShieldCheck className="h-4 w-4" /></span>
          <div className="min-w-0">
            <p className="truncate font-semibold text-ink-800">{row.name}</p>
            <p className="truncate text-xs text-ink-500">{row.email || row.user?.email}</p>
          </div>
        </div>
      ),
    },
    { key: 'phone', header: t('phone') },
    { key: 'relation', header: t('relation') },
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
      key: 'linkedStudents',
      header: t('linkedStudents'),
      render: (row) => (
        <button type="button" className="btn-secondary btn-sm" onClick={() => openLinks(row)}>
          <Link2 className="h-3.5 w-3.5" />{t('view')} / {t('linkStudents')}
        </button>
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
        icon={Users}
        title={t('parents')}
        subtitle={t('parentsHint')}
      >
        <button type="button" className="btn-primary" onClick={openCreate}>
          <Plus className="h-4 w-4" /> {t('addNew')}
        </button>
      </PageHeader>

      <Card className="p-4 sm:p-5">
        <Toolbar>
          <div className="relative min-w-[220px] max-w-sm flex-1">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <input
              className="input ps-9"
              placeholder={`${t('search')} ${t('parents')}`}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
        </Toolbar>
        {error ? (
          <ErrorState message={messageOf(error, 'Could not load parents')} onRetry={load} />
        ) : (
          <DataTable
            columns={columns}
            rows={visibleParents}
            empty={{ icon: Users, title: t('noData'), hint: t('noDataHint') }}
          />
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
          <Field label={t('phone')}>
            <input className="input" type="tel" autoComplete="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </Field>
          <Field label={t('relation')}>
            <input className="input" autoComplete="off" value={form.relation} onChange={(e) => setForm({ ...form, relation: e.target.value })} />
          </Field>
          <Field label={t('occupation')}>
            <input className="input" autoComplete="organization-title" value={form.occupation} onChange={(e) => setForm({ ...form, occupation: e.target.value })} />
          </Field>
          <Field label={t('address')} className="sm:col-span-2">
            <input className="input" autoComplete="street-address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          </Field>
          <div className="sm:col-span-2"><InlineNote>{t('deliverSecurely')} {t('forceChangeNote')}</InlineNote></div>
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
          <Field label={t('phone')}>
            <input className="input" type="tel" autoComplete="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </Field>
          <Field label={t('relation')}>
            <input className="input" autoComplete="off" value={form.relation} onChange={(e) => setForm({ ...form, relation: e.target.value })} />
          </Field>
          <Field label={t('occupation')}>
            <input className="input" autoComplete="organization-title" value={form.occupation} onChange={(e) => setForm({ ...form, occupation: e.target.value })} />
          </Field>
          <Field label={t('address')}>
            <input className="input" autoComplete="street-address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          </Field>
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

      <Modal
        open={Boolean(linkModal) && confirm?.type !== 'unlink'}
        onClose={() => setLinkModal(null)}
        title={`${t('linkStudents')} — ${linkModal?.name || ''}`}
        wide
      >
        {linkModal?.links?.length > 0 && (
          <div className="mb-5">
            <SectionHeader icon={Link2} title={t('currentlyLinked')} />
            <div className="space-y-2">
              {linkModal.links.map((item) => (
                <div key={item._id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface-muted px-3 py-2.5 text-sm">
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span className="icon-tile h-8 w-8 rounded-full bg-brand-50 text-brand-700"><UserRound className="h-3.5 w-3.5" /></span>
                    <span className="min-w-0 break-words">
                      {item.student?.firstName} {item.student?.lastName}{' '}
                      <span className="text-ink-500">· {item.student?.admissionNumber || ''}</span>
                    </span>
                  </span>
                  <span className="flex flex-wrap items-center gap-2">
                    <Badge value={item.isActive ? 'active' : 'inactive'} />
                    {item.isActive && (
                      <button
                        type="button"
                        className="btn-secondary btn-sm"
                        onClick={() => setConfirm({
                          type: 'unlink',
                          studentId: item.student?._id,
                          studentName: `${item.student?.firstName || ''} ${item.student?.lastName || ''}`.trim(),
                        })}
                      >
                        <Unlink className="h-3.5 w-3.5" />{t('removeLink')}
                      </button>
                    )}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
        <form onSubmit={link} className="grid gap-4 sm:grid-cols-2">
          <Field label={t('student')} className="sm:col-span-2" required>
            <select className="input" required value={linkForm.student} onChange={(e) => setLinkForm({ ...linkForm, student: e.target.value })}>
              <option value="">{t('selectStudent')}</option>
              {students.map((item) => (
                <option key={item._id} value={item._id}>
                  {item.firstName} {item.lastName} — {item.admissionNumber}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('relation')}>
            <input className="input" autoComplete="off" value={linkForm.relation} onChange={(e) => setLinkForm({ ...linkForm, relation: e.target.value })} />
          </Field>
          <label className="flex items-center gap-2 rounded-xl border border-line bg-surface-muted px-3 py-2.5 text-sm text-ink-700">
            <input type="checkbox" checked={linkForm.isPrimary} onChange={(e) => setLinkForm({ ...linkForm, isPrimary: e.target.checked })} />
            {t('primaryGuardian')}
          </label>
          <ModalFooter className="sm:col-span-2">
            <button type="button" className="btn-secondary" onClick={() => setLinkModal(null)}>{t('cancel')}</button>
            <button type="submit" className="btn-primary" disabled={saving}>{saving ? t('loading') : t('save')}</button>
          </ModalFooter>
        </form>
      </Modal>

      <ConfirmDialog
        open={confirm?.type === 'deactivate'}
        onClose={() => setConfirm(null)}
        onConfirm={confirmDeactivate}
        title={t('deactivateAccount')}
        description={t('deactivateParentDescription')}
        recordName={confirm?.row?.name}
        confirmLabel={t('deactivate')}
        reversible
        busy={confirmBusy}
      />
      <ConfirmDialog
        open={confirm?.type === 'unlink'}
        onClose={() => setConfirm(null)}
        onConfirm={confirmUnlink}
        title={t('unlinkStudent')}
        description={t('unlinkDescription')}
        recordName={confirm?.studentName}
        confirmLabel={t('removeLink')}
        reversible
        busy={confirmBusy}
      />
    </div>
  );
}
