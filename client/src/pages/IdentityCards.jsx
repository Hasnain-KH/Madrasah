import { useEffect, useState } from 'react';
import { Download, IdCard, Printer, Search, UserRound } from 'lucide-react';
import * as api from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../context/I18nContext.jsx';
import {
  Alert,
  Badge,
  Card,
  EmptyState,
  ErrorState,
  PageHeader,
  Spinner,
  TextRow,
  Toolbar,
} from '../components/Ui.jsx';
import notify, { messageOf } from '../utils/feedback.js';

const asList = (value) => (Array.isArray(value) ? value : value?.data || []);

export default function IdentityCards() {
  const { role } = useAuth();
  const { t } = useI18n();
  const canManage = role === 'admin' || role === 'teacher';
  const canIncludeContact = role === 'admin';

  const [classes, setClasses] = useState([]);
  const [classId, setClassId] = useState('');
  const [includeContact, setIncludeContact] = useState(false);
  const [cards, setCards] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [busyId, setBusyId] = useState(null);

  useEffect(() => {
    if (!canManage) return;
    api.get('/classes?limit=200').then(asList).then(setClasses).catch(() => setClasses([]));
  }, [canManage]);

  const loadCards = (targetClass, contact) => {
    if (!targetClass) {
      setCards([]);
      setError(null);
      setLoading(false);
      return Promise.resolve();
    }
    setLoading(true);
    setError(null);
    const params = canIncludeContact && contact ? { includeContact: 'true' } : {};
    return api.get(`/identity/id-cards/class/${targetClass}`, params)
      .then((result) => setCards(asList(result)))
      .catch(setError)
      .finally(() => setLoading(false));
  };

  useEffect(() => { loadCards(classId, includeContact); }, [classId, includeContact]);

  const downloadCard = async (card) => {
    if (busyId) return;
    setBusyId(card.studentId);
    try {
      const params = canIncludeContact && includeContact ? { includeContact: 'true' } : {};
      await api.download(
        `/identity/id-cards/${card.studentId}/pdf`,
        params,
        `id-card-${card.admissionNumber || card.studentId}.pdf`,
      );
      notify.success(t('exportPdf'), t('card'));
    } catch (err) {
      notify.apiError(err, t('actionFailed'));
    } finally {
      setBusyId(null);
    }
  };

  if (!canManage) {
    return (
      <div>
        <PageHeader title={t('idCards')} eyebrow={t('card')} subtitle={t('idCardsHint')} icon={IdCard} />
        <Card className="p-4 sm:p-5">
          <Alert variant="warning" title={t('noPermission')}>{t('featureAccess')}</Alert>
        </Card>
      </div>
    );
  }

  return (
    <div>
      <PageHeader title={t('idCards')} eyebrow={t('card')} subtitle={t('idCardsHint')} icon={IdCard}>
        <button type="button" className="btn-secondary" disabled={!cards.length} onClick={() => window.print()}>
          <Printer className="h-4 w-4" /> {t('print')}
        </button>
      </PageHeader>

      <Card className="p-4 sm:p-5">
        <Toolbar>
          <span className="icon-tile h-9 w-9 bg-brand-50 text-brand-700"><Search className="h-4 w-4" /></span>
          <select
            className="input w-full max-w-[260px]"
            aria-label={t('classes')}
            value={classId}
            onChange={(event) => setClassId(event.target.value)}
          >
            <option value="">{t('selectClass')}</option>
            {classes.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}
          </select>
          {canIncludeContact && (
            <label className="flex min-w-0 items-center gap-2 rounded-xl border border-line bg-surface-muted px-3 py-2 text-sm text-ink-700">
              <input
                type="checkbox"
                className="h-4 w-4"
                checked={includeContact}
                onChange={(event) => setIncludeContact(event.target.checked)}
              />
              <span className="min-w-0">{t('details')} — {t('guardianName')} / {t('guardianPhone')}</span>
            </label>
          )}
          <Badge value={`${cards.length} ${t('records')}`} />
        </Toolbar>

        {error ? <ErrorState message={messageOf(error, t('actionFailed'))} onRetry={() => loadCards(classId, includeContact)} /> : (
          <>
            {loading ? <Spinner label={t('loading')} /> : (
              <>
                {!classId ? (
                  <EmptyState icon={IdCard} title={t('noData')} hint={t('selectClass')} />
                ) : cards.length === 0 ? (
                  <EmptyState icon={IdCard} title={t('noData')} hint={t('idCardsHint')} />
                ) : (
                  <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    {cards.map((card) => (
                      <Card key={card.studentId} className="card-interactive flex min-w-0 flex-col p-4 sm:p-5">
                        <div className="mb-4 flex min-w-0 items-start gap-3">
                          {card.photoUrl ? (
                            <img
                              src={card.photoUrl}
                              alt={card.name || t('student')}
                              className="h-14 w-14 shrink-0 rounded-2xl border border-line object-cover"
                            />
                          ) : (
                            <span className="icon-tile h-14 w-14 shrink-0 bg-brand-50 text-brand-700">
                              <UserRound className="h-6 w-6" />
                            </span>
                          )}
                          <div className="min-w-0">
                            <p className="break-words text-base font-bold text-ink-900">{card.name}</p>
                            <p className="break-words text-xs text-ink-500">{card.admissionNumber}</p>
                          </div>
                        </div>
                        <div className="min-w-0">
                          <TextRow label={t('class')} value={card.className} />
                          <TextRow label={t('category')} value={card.category} />
                          <TextRow label={t('academicYear')} value={card.academicYear || '—'} />
                          {canIncludeContact && card.emergencyContact && (
                            <>
                              <TextRow label={t('guardianName')} value={card.emergencyContact.name} />
                              <TextRow label={t('guardianPhone')} value={card.emergencyContact.phone} />
                            </>
                          )}
                        </div>
                        <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-3">
                          <button
                            type="button"
                            className="btn-secondary btn-sm"
                            disabled={Boolean(busyId)}
                            onClick={() => downloadCard(card)}
                          >
                            <Download className="h-3.5 w-3.5" />
                            {busyId === card.studentId ? t('loading') : t('exportPdf')}
                          </button>
                        </div>
                      </Card>
                    ))}
                  </div>
                )}
              </>
            )}
          </>
        )}
      </Card>
    </div>
  );
}
