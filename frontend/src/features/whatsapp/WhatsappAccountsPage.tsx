import { LevelBar } from '../../shared/ui/Shapes';
import { Stepper } from '../../shared/ui/Stepper';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { askConfirm } from '../../shared/ui/ConfirmDialog';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { LoaderCircle } from 'lucide-react';
import { CircleAlert, Smartphone, QrCode, Send, Unlink } from '../../shared/ui/solidGlyphs';
import { ApiError, apiRequest } from '../../api/client';
import { InlineAlert, LoadingState, PageHeader } from '../../shared/ui/Primitives';
import { ACCOUNT_STATUS_LABELS, type WhatsappAccount, type WhatsappAccountList, type WhatsappLinkState } from './whatsappTypes';

// WA-008: the branches a number can be assigned to (from the signed-in session).
type BranchOption = { id: string; name: string };
type Props = { isArabic: boolean; branches?: BranchOption[] };

type Linking = { accountId: string; method: 'QR' | 'PAIRING_CODE'; state: WhatsappLinkState | null; phone: string; error: string | null; busy: boolean };
type TestForm = { accountId: string; to: string; text: string; result: string | null; error: string | null; busy: boolean };

const POLL_MS = 3000;
const SECONDARY = 'rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50';

function messageFor(error: unknown, fallback: string): string {
  if (error instanceof ApiError) return error.message;
  return error instanceof Error ? error.message : fallback;
}

// WA-002: WhatsApp numbers linked by QR scan or pairing code (the unofficial WhatsApp Web method the owner chose),
// with the official Cloud API kept as a slot for later. Linking works only when the server switches it on.
export default function WhatsappAccountsPage({ isArabic, branches = [] }: Props) {
  const [list, setList] = useState<WhatsappAccountList | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [label, setLabel] = useState('');
  const [dailyLimit, setDailyLimit] = useState('30');
  const [isAutoSend, setIsAutoSend] = useState(false);
  const [branchId, setBranchId] = useState('');
  const [adding, setAdding] = useState(false);
  const [linking, setLinking] = useState<Linking | null>(null);
  const [test, setTest] = useState<TestForm | null>(null);

  const t = {
    eyebrow: isArabic ? 'التسويق' : 'Marketing',
    title: isArabic ? 'حسابات واتساب' : 'WhatsApp numbers',
    description: isArabic
      ? 'اربط أرقام النادي بمسح رمز QR أو برمز ربط من الهاتف. الربط الرسمي عبر Meta يُضاف لاحقاً من الإعدادات دون تغيير القوالب.'
      : 'Link the gym numbers by QR scan or a pairing code from the phone. The official Meta connection is added later from the settings without changing templates.',
    risk: isArabic
      ? 'هذا الربط يعمل بطريقة واتساب ويب غير الرسمية، وقد يحظر واتساب الرقم. أرسل للموافقين فقط، وابدأ بحد يومي منخفض.'
      : 'This link uses the unofficial WhatsApp Web method, and WhatsApp may ban the number. Message only people who agreed, and start with a low daily limit.',
    unavailable: isArabic
      ? 'الربط غير مفعّل على الخادم. يفعّله المسؤول بضبط WHATSAPP_WEB_ENABLED=true ومفتاح WHATSAPP_SESSION_KEY في إعدادات Render.'
      : 'Linking is switched off on the server. An administrator sets WHATSAPP_WEB_ENABLED=true and WHATSAPP_SESSION_KEY in the Render settings.',
    total: isArabic ? 'الإجمالي' : 'Total',
    connected: isArabic ? 'متصل' : 'Connected',
    disconnected: isArabic ? 'منقطع' : 'Disconnected',
    notLinked: isArabic ? 'غير مربوط' : 'Not linked',
    capacity: isArabic ? 'المرسل اليوم من السعة' : 'Sent today of capacity',
    held: isArabic ? 'رسائل معلقة' : 'Held messages',
    sentToday: isArabic ? 'أُرسل اليوم' : 'sent today',
    add: isArabic ? 'إضافة رقم' : 'Add a number',
    label: isArabic ? 'اسم الرقم' : 'Name',
    labelPlaceholder: isArabic ? 'مثل: رقم الاستقبال' : 'e.g. Front desk',
    limit: isArabic ? 'الحد اليومي للرسائل' : 'Daily message limit',
    autoSend: isArabic ? 'يرسل الرسائل التلقائية' : 'Sends automatic messages',
    autoTag: isArabic ? 'الإرسال التلقائي' : 'Automatic sender',
    branch: isArabic ? 'رقم فرع' : 'Branch number',
    noBranch: isArabic ? 'بدون فرع' : 'No branch',
    branchHelp: isArabic
      ? 'رقم الفرع يرسل رسائل أعضاء فرعه التلقائية ما دام متصلاً، والرقم التلقائي يرسل الباقي.'
      : "A branch number sends its branch members' automatic messages while connected; the automatic sender covers the rest.",
    empty: isArabic ? 'لا توجد أرقام بعد.' : 'No numbers yet.',
    linkQr: isArabic ? 'ربط بـ QR' : 'Link by QR',
    linkCode: isArabic ? 'ربط برمز' : 'Link by code',
    unlink: isArabic ? 'فك الربط' : 'Unlink',
    archive: isArabic ? 'أرشفة' : 'Archive',
    testMessage: isArabic ? 'رسالة تجريبية' : 'Test message',
    perDay: isArabic ? 'رسالة في اليوم' : 'messages a day',
    scan: isArabic
      ? 'افتح واتساب على الهاتف ← الأجهزة المرتبطة ← ربط جهاز، ثم امسح الرمز. يتجدد الرمز تلقائياً.'
      : 'On the phone open WhatsApp > Linked devices > Link a device, then scan the code. It refreshes by itself.',
    codeHelp: isArabic
      ? 'في واتساب على الهاتف: الأجهزة المرتبطة ← ربط جهاز ← الربط برقم الهاتف بدلاً من ذلك، ثم اكتب هذا الرمز.'
      : 'In WhatsApp on the phone: Linked devices > Link a device > Link with phone number instead, then type this code.',
    phoneToLink: isArabic ? 'رقم الهاتف المراد ربطه' : 'Number to link',
    getCode: isArabic ? 'اطلب رمز الربط' : 'Get the code',
    waiting: isArabic ? 'بانتظار الرمز…' : 'Waiting for the code…',
    linked: isArabic ? 'تم الربط بنجاح.' : 'Linked.',
    close: isArabic ? 'إغلاق' : 'Close',
    to: isArabic ? 'إلى رقم' : 'To',
    text: isArabic ? 'نص الرسالة' : 'Message',
    send: isArabic ? 'إرسال' : 'Send',
    testHelp: isArabic ? 'تُرسل فقط لرقم سُجلت موافقته على الرسائل الخدمية، وتُحسب من الحد اليومي.' : 'Sent only to a number with service consent, and counted against the daily limit.',
    sent: isArabic ? 'أُرسلت الرسالة' : 'Sent',
    loading: isArabic ? 'جارٍ تحميل الأرقام…' : 'Loading numbers…',
    loadFailed: isArabic ? 'تعذر تحميل الأرقام.' : 'Could not load the numbers.',
    failed: isArabic ? 'تعذر تنفيذ الطلب.' : 'The request failed.',
    confirmUnlink: isArabic ? 'فك ربط هذا الرقم؟' : 'Unlink this number?', confirmUnlinkText: isArabic ? 'يُحذف الجهاز المرتبط من الهاتف.' : 'The linked device is removed from the phone.', confirmUnlinkButton: isArabic ? 'فك الربط' : 'Unlink',
    confirmArchive: isArabic ? 'أرشفة هذا الرقم وفك ربطه؟' : 'Unlink and archive this number?', confirmArchiveButton: isArabic ? 'أرشفة' : 'Archive',
  };

  const load = useCallback(async () => {
    try {
      setList(await apiRequest<WhatsappAccountList>('/whatsapp/accounts'));
      setLoadError(null);
    } catch (error) {
      setLoadError(messageFor(error, t.loadFailed));
    } finally {
      setLoading(false);
    }
    // t only holds fixed strings for the current language.
  }, [isArabic]);

  useEffect(() => {
    void load();
  }, [load]);

  // While a link is waiting, read its QR or code every few seconds until the number connects.
  useEffect(() => {
    if (!linking || linking.state?.account.status === 'CONNECTED') return;
    if (!linking.state) return;
    const timer = setInterval(() => {
      apiRequest<WhatsappLinkState>(`/whatsapp/accounts/${linking.accountId}/link`)
        .then((state) => {
          setLinking((current) => (current && current.accountId === linking.accountId ? { ...current, state } : current));
          if (state.account.status === 'CONNECTED') void load();
        })
        .catch(() => undefined);
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [linking?.accountId, linking?.state?.account.status, Boolean(linking?.state), load]);

  async function add(event: FormEvent) {
    event.preventDefault();
    if (adding) return;
    setAdding(true);
    setActionError(null);
    try {
      await apiRequest<WhatsappAccount>('/whatsapp/accounts', {
        method: 'POST',
        body: { label: label.trim(), dailyLimit: Number(dailyLimit), isAutoSend, branchId: branchId || null },
      });
      setLabel('');
      setIsAutoSend(false);
      setBranchId('');
      await load();
    } catch (error) {
      setActionError(messageFor(error, t.failed));
    } finally {
      setAdding(false);
    }
  }

  async function startLink(accountId: string, method: 'QR' | 'PAIRING_CODE', phone = '') {
    setLinking({ accountId, method, state: null, phone, error: null, busy: true });
    if (method === 'PAIRING_CODE' && phone.trim() === '') {
      setLinking({ accountId, method, state: null, phone, error: null, busy: false });
      return;
    }
    try {
      const state = await apiRequest<WhatsappLinkState>(`/whatsapp/accounts/${accountId}/link`, {
        method: 'POST',
        body: method === 'QR' ? { method } : { method, phoneNumber: phone.trim() },
      });
      setLinking({ accountId, method, state, phone, error: null, busy: false });
      await load();
    } catch (error) {
      setLinking({ accountId, method, state: null, phone, error: messageFor(error, t.failed), busy: false });
    }
  }

  async function changeBranch(account: WhatsappAccount, next: string) {
    setActionError(null);
    try {
      await apiRequest<WhatsappAccount>(`/whatsapp/accounts/${account.id}`, { method: 'PATCH', body: { branchId: next || null } });
      await load();
    } catch (error) {
      setActionError(messageFor(error, t.failed));
    }
  }

  async function runAction(account: WhatsappAccount, action: 'unlink' | 'archive') {
    if (!(await askConfirm(action === 'unlink' ? { title: t.confirmUnlink, message: t.confirmUnlinkText, tone: 'danger', confirmLabel: t.confirmUnlinkButton } : { title: t.confirmArchive, tone: 'danger', confirmLabel: t.confirmArchiveButton }))) return;
    setActionError(null);
    try {
      await apiRequest<WhatsappAccount>(`/whatsapp/accounts/${account.id}/${action}`, { method: 'POST' });
      if (linking?.accountId === account.id) setLinking(null);
      await load();
    } catch (error) {
      setActionError(messageFor(error, t.failed));
    }
  }

  async function sendTest(event: FormEvent) {
    event.preventDefault();
    if (!test || test.busy) return;
    setTest({ ...test, busy: true, error: null, result: null });
    try {
      const result = await apiRequest<{ sentToday: number; dailyLimit: number }>(`/whatsapp/accounts/${test.accountId}/test-message`, {
        method: 'POST',
        body: { to: test.to.trim(), text: test.text.trim() },
      });
      setTest({ ...test, busy: false, error: null, result: `${t.sent} (${result.sentToday}/${result.dailyLimit})` });
    } catch (error) {
      setTest({ ...test, busy: false, error: messageFor(error, t.failed), result: null });
    }
  }

  if (loading) return <LoadingState label={t.loading} />;
  if (loadError || !list) return <InlineAlert message={loadError ?? t.loadFailed} />;

  const summary = [
    { label: t.total, value: list.summary.total },
    { label: t.connected, value: list.summary.connected },
    { label: t.disconnected, value: list.summary.disconnected },
    { label: t.notLinked, value: list.summary.notLinked },
    { label: t.capacity, value: `${list.summary.sentToday} / ${list.summary.capacityToday}` },
    { label: t.held, value: list.summary.heldMessages },
  ];

  return (
    <div className="space-y-6">
      <PageHeader icon="whatsappAccounts" eyebrow={t.eyebrow} title={t.title} description={t.description} />

      <p className="flex items-start gap-2 rounded-2xl bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900" data-testid="whatsapp-risk">
        <CircleAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />{t.risk}
      </p>
      {!list.linkingAvailable && <InlineAlert message={t.unavailable} />}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {summary.map((item) => (
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm" key={item.label}>
            <p className="text-xs font-semibold text-slate-500">{item.label}</p>
            <p className="mt-1 text-2xl font-extrabold text-slate-900">{item.value}</p>
          </div>
        ))}
      </div>

      <form className="flex flex-wrap items-end gap-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm" onSubmit={(event) => void add(event)}>
        <label className="block min-w-[12rem] flex-1 space-y-2 text-sm font-semibold text-slate-700">
          <span>{t.label}</span>
          <input className="form-control" maxLength={60} onChange={(e) => setLabel(e.target.value)} placeholder={t.labelPlaceholder} required value={label} />
        </label>
        <label className="block w-40 space-y-2 text-sm font-semibold text-slate-700">
          <span>{t.limit}</span>
          <Stepper><input className="form-control" dir="ltr" max={1000} min={1} onChange={(e) => setDailyLimit(e.target.value)} required type="number" value={dailyLimit} /></Stepper>
        </label>
        <label className="flex items-center gap-2 pb-2 text-sm font-semibold text-slate-700">
          <input checked={isAutoSend} onChange={(e) => setIsAutoSend(e.target.checked)} role="switch" type="checkbox" />
          {t.autoSend}
        </label>
        {branches.length > 0 && (
          <label className="block w-48 space-y-2 text-sm font-semibold text-slate-700">
            <span>{t.branch}</span>
            <select className="form-control" data-testid="whatsapp-new-account-branch" onChange={(e) => setBranchId(e.target.value)} value={branchId}>
              <option value="">{t.noBranch}</option>
              {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
            </select>
          </label>
        )}
        <button className="primary-button disabled:opacity-50" disabled={adding || label.trim() === ''} type="submit">
          {adding && <LoaderCircle aria-hidden="true" className="me-1 inline h-4 w-4 animate-spin" />}{t.add}
        </button>
      </form>
      {branches.length > 0 && <p className="-mt-3 px-1 text-xs text-slate-500">{t.branchHelp}</p>}

      {actionError && <InlineAlert message={actionError} />}

      {list.items.length === 0 ? (
        <p className="rounded-2xl bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">{t.empty}</p>
      ) : (
        <ul className="space-y-3">
          {list.items.map((account) => {
            const status = ACCOUNT_STATUS_LABELS[account.status];
            const isLinkingThis = linking?.accountId === account.id;
            return (
              <li className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm" data-testid="whatsapp-account" key={account.id}>
                <div className="flex flex-wrap items-center gap-3">
                  <Smartphone aria-hidden="true" className="h-5 w-5 text-emerald-700" />
                  <div className="min-w-0">
                    <p className="font-extrabold text-slate-900">{account.label}</p>
                    <p className="text-sm text-slate-500" dir="ltr">{account.phoneNumber ?? '—'}</p>
                  </div>
                  <StatusBadge tone={status.tone}>{isArabic ? status.ar : status.en}</StatusBadge>
                  {account.isAutoSend && <span className="rounded-full bg-sky-50 px-3 py-1 text-xs font-bold text-sky-800">{t.autoTag}</span>}
                  <span className="text-xs text-slate-500" data-testid="whatsapp-account-usage">{account.sentToday} / {account.dailyLimit} {t.sentToday}<LevelBar kind="used" max={account.dailyLimit} value={account.sentToday} /></span>
                  {branches.length > 0 && (
                    <select
                      aria-label={t.branch}
                      className="form-control w-auto py-1 text-xs"
                      data-testid="whatsapp-account-branch"
                      onChange={(e) => void changeBranch(account, e.target.value)}
                      value={account.branchId ?? ''}
                    >
                      <option value="">{t.noBranch}</option>
                      {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
                    </select>
                  )}
                  <div className="ms-auto flex flex-wrap gap-2">
                    {account.status !== 'CONNECTED' && (
                      <>
                        <button className={SECONDARY} disabled={!list.linkingAvailable} onClick={() => void startLink(account.id, 'QR')} type="button">
                          <QrCode aria-hidden="true" className="me-1 inline h-4 w-4" />{t.linkQr}
                        </button>
                        <button className={SECONDARY} disabled={!list.linkingAvailable} onClick={() => void startLink(account.id, 'PAIRING_CODE')} type="button">
                          {t.linkCode}
                        </button>
                      </>
                    )}
                    {account.status === 'CONNECTED' && (
                      <button className={SECONDARY} onClick={() => setTest({ accountId: account.id, to: '', text: '', result: null, error: null, busy: false })} type="button">
                        <Send aria-hidden="true" className="me-1 inline h-4 w-4" />{t.testMessage}
                      </button>
                    )}
                    {account.status !== 'NOT_LINKED' && (
                      <button className={SECONDARY} onClick={() => void runAction(account, 'unlink')} type="button">
                        <Unlink aria-hidden="true" className="me-1 inline h-4 w-4" />{t.unlink}
                      </button>
                    )}
                    <button className={SECONDARY} onClick={() => void runAction(account, 'archive')} type="button">{t.archive}</button>
                  </div>
                </div>

                {isLinkingThis && linking && (
                  <div className="mt-4 rounded-2xl bg-slate-50 p-4" data-testid="whatsapp-link-panel">
                    {linking.error && <InlineAlert message={linking.error} />}
                    {linking.state?.account.status === 'CONNECTED' ? (
                      <p className="text-sm font-bold text-emerald-800" role="status">{t.linked}</p>
                    ) : linking.method === 'QR' ? (
                      linking.state?.qrSvg ? (
                        <div className="flex flex-wrap items-center gap-4">
                          <img alt="QR" className="h-56 w-56 rounded-xl bg-white p-2" src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(linking.state.qrSvg)}`} />
                          <p className="max-w-sm text-sm text-slate-600">{t.scan}</p>
                        </div>
                      ) : (
                        <p className="text-sm text-slate-500">{linking.busy || linking.state ? t.waiting : ''}</p>
                      )
                    ) : linking.state?.pairingCode ? (
                      <div className="space-y-2">
                        <p className="text-3xl font-extrabold tracking-widest text-slate-900" dir="ltr" data-testid="whatsapp-pairing-code">{linking.state.pairingCode}</p>
                        <p className="text-sm text-slate-600">{t.codeHelp}</p>
                      </div>
                    ) : linking.state ? (
                      <p className="text-sm text-slate-500">{t.waiting}</p>
                    ) : (
                      <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => { event.preventDefault(); void startLink(account.id, 'PAIRING_CODE', linking.phone); }}>
                        <label className="block space-y-2 text-sm font-semibold text-slate-700">
                          <span>{t.phoneToLink}</span>
                          <input className="form-control" dir="ltr" inputMode="tel" onChange={(e) => setLinking({ ...linking, phone: e.target.value })} placeholder="0912 345 678" required value={linking.phone} />
                        </label>
                        <button className="primary-button disabled:opacity-50" disabled={linking.busy} type="submit">{t.getCode}</button>
                      </form>
                    )}
                    <button className="mt-3 text-sm font-semibold text-slate-500 underline" onClick={() => setLinking(null)} type="button">{t.close}</button>
                  </div>
                )}

                {test?.accountId === account.id && (
                  <form className="mt-4 space-y-3 rounded-2xl bg-slate-50 p-4" onSubmit={(event) => void sendTest(event)}>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block space-y-2 text-sm font-semibold text-slate-700">
                        <span>{t.to}</span>
                        <input className="form-control" dir="ltr" inputMode="tel" onChange={(e) => setTest({ ...test, to: e.target.value })} required value={test.to} />
                      </label>
                      <label className="block space-y-2 text-sm font-semibold text-slate-700">
                        <span>{t.text}</span>
                        <input className="form-control" maxLength={1000} onChange={(e) => setTest({ ...test, text: e.target.value })} required value={test.text} />
                      </label>
                    </div>
                    <p className="text-xs text-slate-500">{t.testHelp}</p>
                    {test.error && <InlineAlert message={test.error} />}
                    {test.result && <p className="text-sm font-bold text-emerald-800" role="status">{test.result}</p>}
                    <div className="flex gap-3">
                      <button className="primary-button disabled:opacity-50" disabled={test.busy} type="submit">{t.send}</button>
                      <button className={SECONDARY} onClick={() => setTest(null)} type="button">{t.close}</button>
                    </div>
                  </form>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
