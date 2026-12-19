import { useEffect, useState } from 'react';
import {
  Bell,
  BellRing,
  CalendarCheck,
  CheckCheck,
  CheckCircle2,
  ClipboardList,
  GraduationCap,
} from 'lucide-react';
import * as api from '../api/client.js';
import notify, { messageOf } from '../utils/feedback.js';
import { useI18n } from '../context/I18nContext.jsx';
import { Badge, Card, EmptyState, ErrorState, PageHeader, Pagination, Toolbar } from '../components/Ui.jsx';

const typeStyles = {
  para_test_published: { icon: GraduationCap, tone: 'bg-brand-50 text-brand-700' },
  daily_report_submitted: { icon: ClipboardList, tone: 'bg-info-50 text-info-700' },
  permission_requested: { icon: CalendarCheck, tone: 'bg-warning-50 text-warning-700' },
  permission_decided: { icon: CheckCircle2, tone: 'bg-success-50 text-success-700' },
  system: { icon: BellRing, tone: 'bg-surface-sunken text-ink-600' },
};

export default function Notifications() {
  const { t } = useI18n();
  const [result, setResult] = useState({ data: [], meta: null });
  const [filter, setFilter] = useState({ isRead: '', page: 1 });
  const [error, setError] = useState(null);

  const load = () => {
    setError(null);
    const params = {
      page: filter.page,
      ...(filter.isRead ? { isRead: filter.isRead } : {}),
    };
    return api.getMeta('/notifications', params).then(setResult).catch(setError);
  };
  useEffect(() => { load(); }, [filter.isRead, filter.page]);

  const markRead = async (item) => {
    if (item.isRead) return;
    try {
      await api.patch(`/notifications/${item._id}`, {});
      load();
    } catch (err) {
      notify.error(t('actionFailed'), messageOf(err, t('errorHint')));
    }
  };

  const markAll = async () => {
    try {
      await api.patch('/notifications/read-all', {});
      notify.success(t('allRead'));
      load();
    } catch (err) {
      notify.error(t('actionFailed'), messageOf(err, t('errorHint')));
    }
  };

  const unreadOnly = filter.isRead === 'false';

  return (
    <div className="min-w-0">
      <PageHeader
        eyebrow={t('inbox')}
        icon={Bell}
        title={t('notifications')}
        subtitle={t('notificationsHint')}
      >
        <button type="button" className="btn-secondary" onClick={markAll}>
          <CheckCheck className="h-4 w-4" /> {t('markAllRead')}
        </button>
      </PageHeader>

      <Card className="overflow-hidden">
        <Toolbar>
          <select
            className="select w-full min-w-0 sm:w-[180px]"
            value={filter.isRead}
            aria-label={t('status')}
            onChange={(event) => setFilter({ ...filter, isRead: event.target.value, page: 1 })}
          >
            <option value="">{t('all')}</option>
            <option value="false">{t('unreadNotifications')}</option>
            <option value="true">{t('read')}</option>
          </select>
        </Toolbar>

        {error ? (
          <ErrorState message={messageOf(error, t('errorHint'))} onRetry={load} />
        ) : result.data.length === 0 ? (
          <EmptyState
            icon={Bell}
            title={unreadOnly ? t('allCaughtUp') : t('noNotifications')}
            hint={unreadOnly ? t('noDataHint') : t('allCaughtUp')}
          />
        ) : (
          <ul className="divide-y divide-line">
            {result.data.map((item) => {
              const style = typeStyles[item.type] || { icon: Bell, tone: 'bg-surface-sunken text-ink-600' };
              const Icon = style.icon;
              return (
                <li key={item._id} className="min-w-0">
                  <button
                    type="button"
                    onClick={() => markRead(item)}
                    className={`flex w-full min-w-0 items-start gap-3 px-4 py-4 text-start transition hover:bg-brand-50/50 sm:px-5 ${
                      item.isRead ? '' : 'bg-brand-50/40'
                    }`}
                  >
                    <span className={`icon-tile h-11 w-11 ${style.tone}`}>
                      <Icon className="h-5 w-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="min-w-0 break-words font-semibold text-ink-800">{item.type?.startsWith('para_test_') ? t('examNotice') : item.title}</span>
                        {!item.isRead && (
                          <span className="h-2 w-2 shrink-0 rounded-full bg-brand-500" aria-label={t('unread')} />
                        )}
                        <Badge value={item.type?.replaceAll('_', ' ')} />
                      </span>
                      <span className="mt-1 block text-sm leading-relaxed text-ink-600">{item.type?.startsWith('para_test_') ? t(item.type==='para_test_published'?'resultNotice':'scheduleNotice') : item.message}</span>
                      <span className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-400">
                        <span>{new Date(item.createdAt).toLocaleString()}</span>
                        {!item.isRead && (
                          <span className="inline-flex items-center gap-1 font-semibold text-brand-700">
                            <BellRing className="h-3.5 w-3.5" /> Unread
                          </span>
                        )}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <Pagination meta={result.meta} onChange={(page) => setFilter({ ...filter, page })} />
      </Card>
    </div>
  );
}
