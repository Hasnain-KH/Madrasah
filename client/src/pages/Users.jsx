import { useEffect, useState } from 'react';
import {
  CalendarClock, CircleCheck, CircleX, Clock3, History, KeyRound, Pencil, Plus,
  Search, ShieldCheck, UserRound, Users as UsersIcon,
} from 'lucide-react';
import notify, { messageOf } from '../utils/feedback.js';
import * as api from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../context/I18nContext.jsx';
import {
  Badge, Card, ConfirmDialog, DataTable, EmptyState, ErrorState, Field,
  InlineNote, Modal, ModalFooter, PageHeader, Pagination, Spinner, Toolbar,
} from '../components/Ui.jsx';

const emptyCreate = { name: '', email: '', password: '', role: 'teacher' };
const emptyReset = { password: '', confirm: '' };

export default function Users() {
  const { t } = useI18n();
  const { user: currentUser } = useAuth();
  const [result, setResult] = useState({ data: [], meta: null });
  const [filters, setFilters] = useState({ role: '', isActive: '', search: '', page: 1 });
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState(emptyCreate);
  const [editForm, setEditForm] = useState({ name: '', email: '', role: 'teacher', isActive: true });
  const [resetForm, setResetForm] = useState(emptyReset);
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [error, setError] = useState(null);

  const load = () => {
    setError(null);
    const params = {
      page: filters.page,
      ...(filters.role ? { role: filters.role } : {}),
      ...(filters.isActive ? { isActive: filters.isActive } : {}),
      ...(filters.search ? { search: filters.search } : {}),
    };
    return api.getMeta('/users', params).then(setResult).catch(setError);
  };
  useEffect(() => { load(); }, [filters.role, filters.isActive, filters.search, filters.page]);

  const setFilter = (key, value) => setFilters((current) => ({ ...current, [key]: value, page: 1 }));

  const create = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      await api.post('/users', form);
      notify.success(t('accountCreated'), form.name);
      setModal(null);
      setForm(emptyCreate);
      load();
    } catch (err) {
      notify.apiError(err, 'Could not create user');
    } finally {
      setSaving(false);
    }
  };

  const openEdit = (row) => {
    setEditForm({ name: row.name, email: row.email, role: row.role, isActive: row.isActive });
    setModal({ type: 'edit', row });
  };

  const edit = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      await api.patch(`/users/${modal.row._id}`, editForm);
      notify.success(t('accountUpdated'), modal.row.name);
      setModal(null);
      load();
    } catch (err) {
      notify.apiError(err, 'Could not update user');
    } finally {
      setSaving(false);
    }
  };

  const activate = async (row) => {
    try {
      await api.patch(`/users/${row._id}`, { isActive: true });
      notify.success(t('activated'), row.name);
      load();
    } catch (err) {
      notify.apiError(err, 'Could not activate account');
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
      await api.patch(`/users/${row._id}`, { isActive: false });
      notify.success(t('deactivated'), row.name);
      setConfirm(null);
      load();
    } catch (err) {
      notify.apiError(err, 'Could not deactivate account');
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
      await api.post(`/users/${modal.row._id}/reset-password`, { password: resetForm.password });
      notify.success(t('temporaryPasswordSet'), modal.row.name);
      setModal(null);
      setResetForm(emptyReset);
    } catch (err) {
      notify.apiError(err, 'Could not reset password');
    } finally {
      setSaving(false);
    }
  };

  const openHistory = async (row) => {
    setModal({ type: 'history', row });
    setHistoryLoading(true);
    setHistory([]);
    try {
      setHistory(await api.get(`/users/${row._id}/audit`));
    } catch (err) {
      notify.apiError(err, 'Could not load account history');
    } finally {
      setHistoryLoading(false);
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
    { key: 'email', header: t('email') },
    {
      key: 'role',
      header: t('role'),
      render: (row) => <Badge value={t(row.role)} />,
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
      key: 'mustChangePassword',
      header: t('firstLogin'),
      render: (row) => (
        <span className="inline-flex items-center gap-1.5">
          {row.mustChangePassword ? <Clock3 className="h-3.5 w-3.5 text-warning-600" /> : <CircleCheck className="h-3.5 w-3.5 text-success-600" />}
          <Badge value={row.mustChangePassword ? 'pending' : 'active'} />
        </span>
      ),
    },
    {
      key: 'lastLogin',
      header: t('lastLogin'),
      render: (row) => (
        <span className="inline-flex items-center gap-1.5 text-ink-600">
          <CalendarClock className="h-3.5 w-3.5 shrink-0 text-ink-400" />
          {row.lastLogin ? new Date(row.lastLogin).toLocaleString() : '—'}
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
          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={() => { setResetForm(emptyReset); setModal({ type: 'reset', row }); }}
          >
            <KeyRound className="h-3.5 w-3.5" />{t('resetPassword')}
          </button>
          <button type="button" className="btn-secondary btn-sm" onClick={() => openHistory(row)}>
            <History className="h-3.5 w-3.5" />{t('viewHistory')}
          </button>
          <button
            type="button"
            className="btn-secondary btn-sm"
            disabled={String(row._id) === String(currentUser?._id)}
            onClick={() => toggleActive(row)}
          >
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
        icon={ShieldCheck}
        title={t('users')}
        subtitle={t('accountManagement')}
      >
        <button type="button" className="btn-primary" onClick={() => { setForm(emptyCreate); setModal({ type: 'create' }); }}>
          <Plus className="h-4 w-4" /> {t('addNew')}
        </button>
      </PageHeader>

      <Card className="p-4 sm:p-5">
        <Toolbar>
          <div className="relative min-w-[220px] max-w-sm flex-1">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <input
              className="input ps-9"
              placeholder={`${t('search')} ${t('users')}`}
              value={filters.search}
              onChange={(event) => setFilter('search', event.target.value)}
            />
          </div>
          <select className="input w-full max-w-[180px]" value={filters.role} onChange={(event) => setFilter('role', event.target.value)} aria-label={t('role')}>
            <option value="">{t('all')} — {t('role')}</option>
            <option value="admin">{t('admin')}</option>
            <option value="teacher">{t('teacher')}</option>
            <option value="parent">{t('parent')}</option>
          </select>
          <select className="input w-full max-w-[180px]" value={filters.isActive} onChange={(event) => setFilter('isActive', event.target.value)} aria-label={t('status')}>
            <option value="">{t('all')} — {t('status')}</option>
            <option value="true">{t('active')}</option>
            <option value="false">{t('inactive')}</option>
          </select>
        </Toolbar>
        {error ? (
          <ErrorState message={messageOf(error, 'Could not load users')} onRetry={load} />
        ) : (
          <>
            <DataTable
              columns={columns}
              rows={result.data}
              empty={{ icon: UsersIcon, title: t('noData'), hint: t('noDataHint') }}
            />
            <div className="-mx-4 sm:-mx-5">
              <Pagination meta={result.meta} onChange={(page) => setFilters((current) => ({ ...current, page }))} />
            </div>
          </>
        )}
      </Card>

      <Modal open={modal?.type === 'create'} onClose={() => setModal(null)} title={t('createUser')} wide>
        <form onSubmit={create} className="grid gap-4 sm:grid-cols-2">
          <Field label={t('name')} required>
            <input className="input" autoComplete="name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </Field>
          <Field label={t('email')} required>
            <input className="input" type="email" autoComplete="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </Field>
          <Field label={t('temporaryPassword')} required hint={t('passwordPolicy')}>
            <input className="input" type="password" autoComplete="new-password" required minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          </Field>
          <Field label={t('role')} required>
            <select className="input" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
              <option value="admin">{t('admin')}</option>
              <option value="teacher">{t('teacher')}</option>
              <option value="parent">{t('parent')}</option>
            </select>
          </Field>
          <div className="sm:col-span-2"><InlineNote>{t('deliverSecurely')} {t('forceChangeNote')}</InlineNote></div>
          <ModalFooter className="sm:col-span-2">
            <button type="button" className="btn-secondary" onClick={() => setModal(null)}>{t('cancel')}</button>
            <button type="submit" className="btn-primary" disabled={saving}>{saving ? t('loading') : t('save')}</button>
          </ModalFooter>
        </form>
      </Modal>

      <Modal open={modal?.type === 'edit'} onClose={() => setModal(null)} title={`${t('editUser')} — ${modal?.row?.name || ''}`} wide>
        <form onSubmit={edit} className="grid gap-4 sm:grid-cols-2">
          <Field label={t('name')} required>
            <input className="input" autoComplete="name" required value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} />
          </Field>
          <Field label={t('email')} required>
            <input className="input" type="email" autoComplete="email" required value={editForm.email} onChange={(e) => setEditForm({ ...editForm, email: e.target.value })} />
          </Field>
          <Field label={t('role')} required>
            <select className="input" value={editForm.role} onChange={(e) => setEditForm({ ...editForm, role: e.target.value })}>
              <option value="admin">{t('admin')}</option>
              <option value="teacher">{t('teacher')}</option>
              <option value="parent">{t('parent')}</option>
            </select>
          </Field>
          <Field label={t('status')}>
            <label className="flex items-center gap-2 rounded-xl border border-line bg-surface-muted px-3 py-2.5 text-sm text-ink-700">
              <input type="checkbox" checked={editForm.isActive} onChange={(e) => setEditForm({ ...editForm, isActive: e.target.checked })} />
              {editForm.isActive ? t('active') : t('inactive')}
            </label>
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

      <Modal open={modal?.type === 'history'} onClose={() => setModal(null)} title={`${t('accountHistory')} — ${modal?.row?.name || ''}`} wide>
        {historyLoading ? (
          <Spinner label={t('loading')} />
        ) : history.length === 0 ? (
          <EmptyState icon={History} title={t('noHistory')} hint={t('noDataHint')} />
        ) : (
          <div className="-mx-5 overflow-x-auto">
            <table className="w-full min-w-[560px] border-collapse text-sm">
              <thead>
                <tr>
                  <th className="table-head">{t('auditAction')}</th>
                  <th className="table-head">{t('resource')}</th>
                  <th className="table-head">{t('when')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {history.map((item) => (
                  <tr key={item._id} className="table-row">
                    <td className="table-cell break-words">{item.action}</td>
                    <td className="table-cell break-words">{item.resourceType}</td>
                    <td className="table-cell whitespace-nowrap">{new Date(item.createdAt).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={confirm?.type === 'deactivate'}
        onClose={() => setConfirm(null)}
        onConfirm={confirmDeactivate}
        title={t('deactivateAccount')}
        description={t('deactivateUserDescription')}
        recordName={confirm?.row?.name}
        confirmLabel={t('deactivate')}
        reversible
        busy={confirmBusy}
      />
    </div>
  );
}
