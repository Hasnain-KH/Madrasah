import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  BellRing,
  BookOpenCheck,
  CalendarCheck,
  ClipboardList,
  FileText,
  GraduationCap,
  LayoutDashboard,
  UserMinus,
  UserRound,
  UserRoundCheck,
  Users,
  UsersRound,
} from 'lucide-react';
import * as api from '../api/client.js';
import { messageOf } from '../utils/feedback.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../context/I18nContext.jsx';
import {
  Badge,
  Card,
  EmptyState,
  ErrorState,
  PageHeader,
  SectionHeader,
  Spinner,
  StatCard,
} from '../components/Ui.jsx';
import { AttendanceBar, PerformanceArea, StatusPie } from '../components/Charts.jsx';

const valueOrDash = (value) => (Number.isFinite(Number(value)) ? Number(value) : '—');

export default function Dashboard() {
  const { role, user } = useAuth();
  const { t, language } = useI18n();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  const load = () => {
    setError(null);
    return api.get('/dashboard').then(setData).catch(setError);
  };
  useEffect(() => { load(); }, []);

  const dateFormatter = new Intl.DateTimeFormat(language === 'ur' ? 'ur-PK' : 'en-US', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const shortDateFormatter = new Intl.DateTimeFormat(language === 'ur' ? 'ur-PK' : 'en-US', {
    day: 'numeric',
    month: 'short',
  });
  const formatDate = (value) => {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    return shortDateFormatter.format(date);
  };

  if (error) return <ErrorState message={messageOf(error, t('errorHint'))} onRetry={load} />;
  if (!data) return <Spinner />;

  const base = `/${role}`;
  const { stats = {}, context = {} } = data;
  const reports = Array.isArray(data.recentReports) ? data.recentReports : [];

  const identityCards = role === 'parent'
    ? [
      { icon: UsersRound, label: t('children'), value: context.children, tone: 'brand' },
      { icon: UserRoundCheck, label: t('activeStudents'), value: stats.activeStudents, tone: 'success' },
    ]
    : role === 'teacher'
      ? [
        { icon: Users, label: t('totalStudents'), value: stats.totalStudents, tone: 'brand' },
        { icon: UserRoundCheck, label: t('activeStudents'), value: stats.activeStudents, tone: 'success' },
        { icon: ClipboardList, label: t('pendingExaminations'), value: context.pendingExaminations, tone: 'warning' },
      ]
      : [
        { icon: Users, label: t('totalStudents'), value: stats.totalStudents, tone: 'brand' },
        { icon: UserRoundCheck, label: t('activeStudents'), value: stats.activeStudents, tone: 'success' },
        { icon: UserRound, label: t('totalTeachers'), value: stats.totalTeachers, tone: 'violet' },
      ];

  const statCards = [
    ...identityCards,
    { icon: CalendarCheck, label: t('presentToday'), value: stats.presentToday, tone: 'success' },
    { icon: UserMinus, label: t('absentToday'), value: stats.absentToday, tone: 'danger' },
    { icon: BookOpenCheck, label: t('pendingPermissions'), value: stats.pendingPermissions, tone: 'warning' },
    { icon: GraduationCap, label: t('completedParaTests'), value: stats.completedParaTests, tone: 'info' },
    { icon: BellRing, label: t('unreadNotifications'), value: stats.unreadNotifications, tone: 'violet' },
  ];

  const quickLinks = role === 'parent'
    ? [
      { to: `${base}/children`, label: t('children'), icon: GraduationCap },
      { to: `${base}/attendance`, label: t('attendance'), icon: CalendarCheck },
      { to: `${base}/permissions`, label: t('permissions'), icon: BookOpenCheck },
    ]
    : [
      { to: `${base}/students`, label: t('students'), icon: GraduationCap },
      { to: `${base}/attendance`, label: t('attendance'), icon: CalendarCheck },
      { to: `${base}/reports`, label: t('dailyReports'), icon: ClipboardList },
    ];

  return (
    <div>
      <PageHeader
        title={t('dashboard')}
        subtitle={`${t('welcome')}${user?.name ? `, ${user.name}` : ''} · ${dateFormatter.format(new Date())}`}
        eyebrow={t('workspace')}
        icon={LayoutDashboard}
      >
        <Link to={`${base}/notifications`} className="btn-secondary">
          <BellRing className="h-4 w-4" />
          <span>{valueOrDash(stats.unreadNotifications)}</span>
          <span className="hidden sm:inline">{t('unreadNotifications')}</span>
        </Link>
      </PageHeader>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {statCards.map((card) => (
          <StatCard
            key={card.label}
            icon={card.icon}
            label={card.label}
            value={valueOrDash(card.value)}
            tone={card.tone}
          />
        ))}
      </div>

      <Card className="mt-6 p-4 sm:p-5">
        <SectionHeader
          title={t('quickActions')}
          subtitle={t('overview')}
          icon={ArrowUpRight}
        />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {quickLinks.map((link) => (
            <Link
              key={link.to}
              to={link.to}
              className="card-interactive flex min-w-0 items-center gap-3 p-4 text-ink-700"
            >
              <span className="icon-tile h-10 w-10 bg-brand-50 text-brand-700">
                <link.icon className="h-5 w-5" />
              </span>
              <span className="min-w-0 flex-1 truncate font-semibold">{link.label}</span>
              <ArrowUpRight className="h-4 w-4 shrink-0 text-ink-400" />
            </Link>
          ))}
        </div>
      </Card>

      <div className="mt-6 grid min-w-0 gap-5 xl:grid-cols-3">
        <Card className="min-w-0 p-4 sm:p-5 xl:col-span-2">
          <SectionHeader
            title={t('attendanceTrend')}
            subtitle={t('attendanceTrendHint')}
            icon={CalendarCheck}
          />
          <AttendanceBar data={data.attendanceTrend} />
        </Card>
        <Card className="min-w-0 p-4 sm:p-5">
          <SectionHeader
            title={t('permissions')}
            subtitle={t('permissionStatusHint')}
            icon={BookOpenCheck}
          />
          <StatusPie data={data.permissionStatus} />
        </Card>
        <Card className="min-w-0 p-4 sm:p-5 xl:col-span-3">
          <SectionHeader
            title={t('performanceTrend')}
            subtitle={t('performanceTrendHint')}
            icon={ClipboardList}
          />
          <PerformanceArea data={data.performanceTrend} />
        </Card>
      </div>

      <Card className="mt-6 min-w-0">
        <SectionHeader
          title={t('recentReports')}
          subtitle={t('overview')}
          icon={FileText}
          actions={(
            <Link to={role === 'parent' ? `${base}/children` : `${base}/reports`} className="btn-secondary btn-sm">
              {t('viewAll')}
              <ArrowUpRight className="h-4 w-4" />
            </Link>
          )}
        />
        {reports.length === 0 ? (
          <EmptyState icon={FileText} title={t('noReports')} hint={t('noReportsHint')} />
        ) : (
          <div className="divide-y divide-line">
            {reports.map((report) => (
              <div key={report._id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="icon-tile h-10 w-10 bg-info-50 text-info-700">
                    <FileText className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-ink-800">
                      {report.student?.firstName} {report.student?.lastName}
                      <span className="ms-2 text-xs font-medium text-ink-500">· {report.subject}</span>
                    </p>
                    <p className="mt-0.5 truncate text-xs text-ink-500">
                      {formatDate(report.date)} · {report.teacher?.name || '—'} · {t('rating')} {report.performanceRating}
                    </p>
                  </div>
                </div>
                <Badge value={report.status} />
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
