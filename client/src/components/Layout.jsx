import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Award,
  BarChart3,
  Bell,
  BookOpenCheck,
  CalendarCheck,
  CalendarDays,
  CheckCheck,
  ChevronDown,
  ClipboardCheck,
  ClipboardList,
  DatabaseBackup,
  FileBarChart,
  GraduationCap,
  IdCard,
  KeyRound,
  Languages,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  School,
  ScrollText,
  Search,
  Settings2,
  ShieldCheck,
  Trophy,
  Upload,
  UserRoundCog,
  UserX,
  Users,
  UsersRound,
  Video,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../context/I18nContext.jsx';
import { get, patch } from '../api/client.js';
import notify, { messageOf } from '../utils/feedback.js';
import { Badge, EmptyState } from './Ui.jsx';

const navByRole = {
  admin: [
    { to: '/admin', key: 'dashboard', icon: LayoutDashboard, end: true, group: 'workspace' },
    { to: '/admin/students', key: 'students', icon: GraduationCap, group: 'people' },
    { to: '/admin/teachers', key: 'teachers', icon: Users, group: 'people' },
    { to: '/admin/parents', key: 'parents', icon: UsersRound, group: 'people' },
    { to: '/admin/classes', key: 'classes', icon: School, group: 'people' },
    { to: '/admin/attendance', key: 'attendance', icon: CalendarCheck, group: 'operations' },
    { to: '/admin/reports', key: 'dailyReports', icon: ClipboardList, group: 'operations' },
    { to: '/admin/permissions', key: 'permissions', icon: BookOpenCheck, group: 'operations' },
    { to: '/admin/para', key: 'paraExams', icon: Trophy, group: 'operations' },
    { to: '/admin/analytics', key: 'reports', icon: FileBarChart, group: 'insights' },
    { to: '/admin/notifications', key: 'notifications', icon: Bell, group: 'insights' },
    { to: '/admin/users', key: 'users', icon: Settings2, group: 'insights' },
    { to: '/admin/timetable', key: 'timetable', icon: CalendarDays, group: 'advanced' },
    { to: '/admin/approvals', key: 'approvalCenter', icon: ClipboardCheck, group: 'advanced' },
    { to: '/admin/promotion', key: 'promotion', icon: GraduationCap, group: 'advanced' },
    { to: '/admin/calendar', key: 'calendar', icon: CalendarDays, group: 'advanced' },
    { to: '/admin/performance', key: 'teacherPerformance', icon: BarChart3, group: 'advanced' },
    { to: '/admin/communication', key: 'communication', icon: MessageSquare, group: 'advanced' },
    { to: '/admin/id-cards', key: 'idCards', icon: IdCard, group: 'advanced' },
    { to: '/admin/certificates', key: 'certificates', icon: Award, group: 'advanced' },
    { to: '/admin/imports', key: 'bulkImport', icon: Upload, group: 'advanced' },
    { to: '/admin/audit', key: 'auditLogs', icon: ScrollText, group: 'advanced' },
    { to: '/admin/backups', key: 'backups', icon: DatabaseBackup, group: 'advanced' },
    { to: '/admin/online-classes', key: 'onlineClasses', icon: Video, group: 'advanced' },
    { to: '/admin/absence-followup', key: 'absenceFollowUp', icon: UserX, group: 'advanced' },
  ],
  teacher: [
    { to: '/teacher', key: 'dashboard', icon: LayoutDashboard, end: true, group: 'workspace' },
    { to: '/teacher/students', key: 'students', icon: GraduationCap, group: 'people' },
    { to: '/teacher/attendance', key: 'attendance', icon: CalendarCheck, group: 'operations' },
    { to: '/teacher/reports', key: 'dailyReports', icon: ClipboardList, group: 'operations' },
    { to: '/teacher/permissions', key: 'permissions', icon: BookOpenCheck, group: 'operations' },
    { to: '/teacher/para', key: 'paraExams', icon: Trophy, group: 'operations' },
    { to: '/teacher/notifications', key: 'notifications', icon: Bell, group: 'insights' },
    { to: '/teacher/timetable', key: 'timetable', icon: CalendarDays, group: 'advanced' },
    { to: '/teacher/approvals', key: 'approvalCenter', icon: ClipboardCheck, group: 'advanced' },
    { to: '/teacher/calendar', key: 'calendar', icon: CalendarDays, group: 'advanced' },
    { to: '/teacher/performance', key: 'teacherPerformance', icon: BarChart3, group: 'advanced' },
    { to: '/teacher/communication', key: 'communication', icon: MessageSquare, group: 'advanced' },
    { to: '/teacher/id-cards', key: 'idCards', icon: IdCard, group: 'advanced' },
    { to: '/teacher/certificates', key: 'certificates', icon: Award, group: 'advanced' },
    { to: '/teacher/online-classes', key: 'onlineClasses', icon: Video, group: 'advanced' },
    { to: '/teacher/absence-followup', key: 'absenceFollowUp', icon: UserX, group: 'advanced' },
  ],
  parent: [
    { to: '/parent', key: 'dashboard', icon: LayoutDashboard, end: true, group: 'workspace' },
    { to: '/parent/children', key: 'children', icon: GraduationCap, group: 'people' },
    { to: '/parent/attendance', key: 'attendance', icon: CalendarCheck, group: 'operations' },
    { to: '/parent/permissions', key: 'permissions', icon: BookOpenCheck, group: 'operations' },
    { to: '/parent/para', key: 'paraExams', icon: Trophy, group: 'operations' },
    { to: '/parent/notifications', key: 'notifications', icon: Bell, group: 'insights' },
    { to: '/parent/timetable', key: 'timetable', icon: CalendarDays, group: 'advanced' },
    { to: '/parent/calendar', key: 'calendar', icon: CalendarDays, group: 'advanced' },
    { to: '/parent/approvals', key: 'approvalCenter', icon: ClipboardCheck, group: 'advanced' },
    { to: '/parent/communication', key: 'communication', icon: MessageSquare, group: 'advanced' },
    { to: '/parent/certificates', key: 'certificates', icon: Award, group: 'advanced' },
    { to: '/parent/online-classes', key: 'onlineClasses', icon: Video, group: 'advanced' },
  ],
};

const notificationIcons = {
  para_test_published: Trophy,
  daily_report_submitted: ClipboardList,
  permission_requested: BookOpenCheck,
  permission_decided: CheckCheck,
  system: Bell,
};

function Sidebar({ open, onClose }) {
  const { role } = useAuth();
  const { t } = useI18n();
  const location = useLocation();
  const nav = navByRole[role] || [];
  const groups = useMemo(() => {
    const order = [];
    nav.forEach((item) => { if (!order.includes(item.group)) order.push(item.group); });
    return order.map((group) => ({
      key: group,
      items: nav.filter((item) => item.group === group),
    }));
  }, [nav]);

  useEffect(() => { onClose(); }, [location.pathname, onClose]);

  useEffect(() => {
    if (!open) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event) => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  return (
    <>
      {open && (
        <button
          type="button"
          aria-label={t('closeMenu')}
          className="fixed inset-0 z-30 bg-ink-950/55 backdrop-blur-[2px] lg:hidden"
          onClick={onClose}
        />
      )}
      <aside
        className={`fixed inset-y-0 start-0 z-40 flex w-[272px] flex-col border-e border-line bg-surface shadow-card transition-transform duration-300 ease-out lg:translate-x-0 ${
          open ? 'translate-x-0' : '-translate-x-full rtl:translate-x-full'
        }`}
      >
        <div className="flex h-[72px] shrink-0 items-center gap-3 border-b border-line px-5">
          <div className="icon-tile h-10 w-10 rounded-xl bg-brand-600 text-white shadow-sm shadow-brand-600/25">
            <BookOpenCheck className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-extrabold text-ink-900">{t('appName')}</p>
            <p className="truncate text-[11px] font-semibold uppercase tracking-wide text-brand-700">{t(role)}</p>
          </div>
          <button
            type="button"
            className="btn-icon ms-auto lg:hidden"
            onClick={onClose}
            aria-label={t('closeMenu')}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-5" aria-label={t('sections')}>
          {groups.map((group) => (
            <div key={group.key}>
              <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[.16em] text-ink-400">
                {t(group.key)}
              </p>
              <div className="space-y-1">
                {group.items.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) =>
                      `relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition before:absolute before:inset-y-1.5 before:start-0 before:w-1 before:rounded-full before:bg-brand-600 before:opacity-0 ${
                        isActive
                          ? 'bg-brand-50 text-brand-800 shadow-sm before:opacity-100'
                          : 'text-ink-600 hover:bg-surface-muted hover:text-ink-900'
                      }`
                    }
                  >
                    <item.icon className="h-[18px] w-[18px] shrink-0" />
                    <span className="truncate">{t(item.key)}</span>
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>

        <div className="shrink-0 border-t border-line p-4">
          <div className="rounded-2xl border border-brand-100 bg-brand-50/70 p-3.5">
            <p className="flex items-center gap-2 text-xs font-bold text-brand-900">
              <ShieldCheck className="h-4 w-4" /> {t('appName')}
            </p>
            <p className="mt-1.5 text-[11px] leading-relaxed text-brand-800/80">
              {t('sidebarHint')}
            </p>
          </div>
        </div>
      </aside>
    </>
  );
}

function Topbar({ onMenu }) {
  const { user, logout } = useAuth();
  const { t, toggle, language } = useI18n();
  const location = useLocation();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [notifications, setNotifications] = useState([]);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showAccount, setShowAccount] = useState(false);
  const notificationRef = useRef(null);
  const accountRef = useRef(null);

  useEffect(() => {
    get('/notifications?limit=6')
      .then((data) => setNotifications(Array.isArray(data) ? data : data?.data || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    setShowNotifications(false);
    setShowAccount(false);
  }, [location.pathname]);

  useEffect(() => {
    const onPointerDown = (event) => {
      if (notificationRef.current && !notificationRef.current.contains(event.target)) setShowNotifications(false);
      if (accountRef.current && !accountRef.current.contains(event.target)) setShowAccount(false);
    };
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        setShowNotifications(false);
        setShowAccount(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const unread = notifications.filter((item) => !item.isRead).length;

  const onSearch = (event) => {
    event.preventDefault();
    const value = query.trim();
    if (!value || !user?.role) return;
    const section = user.role === 'parent' ? 'children' : 'students';
    navigate(`/${user.role}/${section}?search=${encodeURIComponent(value)}`);
  };

  const markRead = async (item) => {
    if (item.isRead) return;
    try {
      await patch(`/notifications/${item._id}`, {});
      setNotifications((items) => items.map((current) => (
        current._id === item._id ? { ...current, isRead: true } : current
      )));
    } catch (error) {
      notify.apiError(error, 'Could not update the notification');
    }
  };

  const markAll = async () => {
    try {
      await patch('/notifications/read-all', {});
      setNotifications((items) => items.map((item) => ({ ...item, isRead: true })));
      notify.success(t('allRead'));
    } catch (error) {
      notify.apiError(error, 'Could not update notifications');
    }
  };

  return (
    <header className="sticky top-0 z-20 border-b border-line bg-surface/90 backdrop-blur-xl">
      <div className="flex h-[72px] items-center gap-3 px-4 sm:px-6">
        <button className="btn-icon lg:hidden" onClick={onMenu} aria-label={t('openMenu')}>
          <Menu className="h-5 w-5" />
        </button>

        <form onSubmit={onSearch} className="relative hidden max-w-md flex-1 sm:block" role="search">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('searchPlaceholder')}
            className="input ps-9"
            aria-label={t('search')}
          />
        </form>

        <div className="ms-auto flex items-center gap-1.5">
          <button
            type="button"
            className="btn-ghost gap-1.5 px-2.5 text-xs"
            onClick={toggle}
            aria-label={`${t('language')}: ${language.toUpperCase()}`}
          >
            <Languages className="h-4 w-4" />
            <span className="hidden sm:inline">{language.toUpperCase()}</span>
          </button>

          <div className="relative" ref={notificationRef}>
            <button
              type="button"
              className={`btn-icon ${showNotifications ? 'bg-brand-50 text-brand-700' : ''}`}
              onClick={() => setShowNotifications((value) => !value)}
              aria-label={t('viewNotifications')}
              aria-expanded={showNotifications}
            >
              <Bell className="h-5 w-5" />
              {unread > 0 && (
                <span className="absolute -end-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-danger-600 px-1 text-[10px] font-bold text-white ring-2 ring-surface">
                  {unread}
                </span>
              )}
            </button>
            {showNotifications && (
              <div className="absolute end-0 top-12 z-30 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-line bg-surface shadow-dialog animate-slide-up">
                <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
                  <p className="font-bold text-ink-900">{t('notifications')}</p>
                  <button
                    type="button"
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-700 hover:text-brand-800 disabled:opacity-50"
                    onClick={markAll}
                    disabled={!notifications.length || unread === 0}
                  >
                    <CheckCheck className="h-4 w-4" /> {t('markAllRead')}
                  </button>
                </div>
                <div className="max-h-80 overflow-y-auto">
                  {notifications.length === 0 ? (
                    <EmptyState
                      icon={Bell}
                      title={t('noNotifications')}
                      hint={t('allCaughtUp')}
                    />
                  ) : notifications.map((item) => {
                    const Icon = notificationIcons[item.type] || Bell;
                    return (
                      <button
                        key={item._id}
                        type="button"
                        onClick={() => markRead(item)}
                        className={`flex w-full items-start gap-3 border-b border-line/70 px-4 py-3 text-start transition last:border-0 hover:bg-surface-muted ${
                          item.isRead ? '' : 'bg-brand-50/60'
                        }`}
                      >
                        <span className={`icon-tile h-9 w-9 shrink-0 ${item.isRead ? 'bg-surface-sunken text-ink-500' : 'bg-brand-100 text-brand-700'}`}>
                          <Icon className="h-4 w-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-2">
                            <span className="truncate text-sm font-bold text-ink-800">{item.type?.startsWith('para_test_') ? t('examNotice') : item.title}</span>
                            {!item.isRead && <span className="h-2 w-2 shrink-0 rounded-full bg-brand-600" aria-hidden="true" />}
                          </span>
                          <span className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-ink-500">{item.type?.startsWith('para_test_') ? t(item.type==='para_test_published'?'resultNotice':'scheduleNotice') : item.message}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  className="w-full border-t border-line bg-surface-muted px-4 py-2.5 text-xs font-bold text-brand-700 hover:bg-brand-50"
                  onClick={() => navigate(`/${user?.role}/notifications`)}
                >
                  {t('viewNotifications')}
                </button>
              </div>
            )}
          </div>

          <div className="relative" ref={accountRef}>
            <button
              type="button"
              className="flex items-center gap-2 rounded-xl p-1.5 transition hover:bg-surface-muted"
              onClick={() => setShowAccount((value) => !value)}
              aria-label={t('accountMenu')}
              aria-expanded={showAccount}
            >
              <span className="icon-tile h-9 w-9 bg-ink-900 text-sm font-bold text-white">
                {user?.name?.[0]?.toUpperCase()}
              </span>
              <span className="hidden text-start leading-tight sm:block">
                <span className="block max-w-[140px] truncate text-sm font-bold text-ink-800">{user?.name}</span>
                <span className="block text-[11px] font-semibold text-ink-500">{t(user?.role)}</span>
              </span>
              <ChevronDown className={`hidden h-4 w-4 text-ink-400 transition sm:block ${showAccount ? 'rotate-180' : ''}`} />
            </button>
            {showAccount && (
              <div className="absolute end-0 top-14 z-30 w-56 overflow-hidden rounded-2xl border border-line bg-surface p-1.5 shadow-dialog animate-slide-up">
                <div className="border-b border-line px-3 py-2.5 sm:hidden">
                  <p className="truncate text-sm font-bold text-ink-800">{user?.name}</p>
                  <p className="text-xs text-ink-500">{t(user?.role)}</p>
                </div>
                <button
                  type="button"
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold text-ink-700 transition hover:bg-surface-muted"
                  onClick={() => navigate('/change-password')}
                >
                  <KeyRound className="h-4 w-4 text-brand-600" /> {t('changePassword')}
                </button>
                <button
                  type="button"
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold text-danger-700 transition hover:bg-danger-50"
                  onClick={logout}
                >
                  <LogOut className="h-4 w-4" /> {t('logout')}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}

export default function Layout() {
  const paraCenter = useLocation().pathname.endsWith('/para');
  const [open, setOpen] = useState(false);
  const closeSidebar = useCallback(() => setOpen(false), []);

  return (
    <div className={'min-h-screen bg-canvas' + (paraCenter ? ' para-shell' : '')}>
      <Sidebar open={open} onClose={closeSidebar} />
      <div className={paraCenter ? 'para-shell-content lg:ps-[272px]' : 'lg:ps-[272px] rtl:lg:pe-[272px] rtl:lg:ps-0'}>
        <Topbar onMenu={() => setOpen(true)} />
        <main className="page-shell">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
