import { useEffect, useRef, useState } from 'react';
import { Steps } from '../../shared/ui/Steps';
import { FileDrop } from '../../shared/ui/FileDrop';
import { PageIcon } from '../../shared/ui/PageIcon';
import { LoaderCircle } from 'lucide-react';
import { AlertCircle, CheckCircle2, ShieldCheck, FileUp } from '../../shared/ui/solidGlyphs';
import { ApiError, apiRequest } from '../../api/client';
import { formatCurrency } from '../../shared/formatters';
import { useAuth } from '../../auth/AuthProvider';
import { DataTable } from '../../shared/ui/DataTable';

type ImportSummary = { rows: number; withSubscription: number; openingBalanceTotal: string };
type ImportRowError = { row: number; field: string; message: string };
type ImportResult = { dryRun: boolean; ok: boolean; imported: number; summary: ImportSummary; errors: ImportRowError[] };
type Props = { isArabic: boolean };
const columns = 'full_name,phone,gender,plan_name,start_date,end_date,remaining_sessions,opening_balance';
const sample = `full_name,phone,gender,plan_name,start_date,end_date,remaining_sessions,opening_balance
أحمد علي,+249912345678,MALE,اشتراك شهري,2026-12-01,2026-12-30,,
سارة محمد,+249911122233,FEMALE,,,,,1500.00`;
const errorText = (error: unknown, fallback: string) => error instanceof ApiError || error instanceof Error ? error.message : fallback;

export default function ImportPage({ isArabic }: Props) {
  const auth = useAuth();
  const branchId = auth.branchId;
  const activeBranch = useRef(branchId);
  activeBranch.current = branchId;
  const requestVersion = useRef(0);
  const branch = auth.branches.find((item) => item.id === branchId);
  const [csv, setCsv] = useState('');
  const [result, setResult] = useState<ImportResult | null>(null);
  const [validatedCsv, setValidatedCsv] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const t = {
    title: isArabic ? 'استيراد الأعضاء' : 'Import members',
    description: isArabic ? 'استيراد أعضاء من ملف CSV مع فحص جميع الصفوف قبل أي كتابة.' : 'Import members from CSV after validating every row before writing.',
    format: isArabic ? 'الأعمدة المسموحة' : 'Allowed columns',
    upload: isArabic ? 'اختيار ملف CSV' : 'Choose CSV file',
    paste: isArabic ? 'محتوى CSV' : 'CSV content',
    dryRun: isArabic ? 'فحص تجريبي' : 'Validate CSV',
    commit: isArabic ? 'تأكيد الاستيراد' : 'Commit import',
    clear: isArabic ? 'مسح المحتوى والنتيجة' : 'Clear content and result',
    summary: isArabic ? 'ملخص الفحص' : 'Validation summary',
    rows: isArabic ? 'عدد الصفوف' : 'Rows',
    subscriptions: isArabic ? 'صفوف باشتراك' : 'Rows with subscription',
    openingBalance: isArabic ? 'إجمالي الأرصدة الافتتاحية' : 'Opening balance total',
    row: isArabic ? 'الصف' : 'Row',
    field: isArabic ? 'الحقل' : 'Field',
    issue: isArabic ? 'المشكلة' : 'Issue',
    errors: isArabic ? 'أخطاء يجب إصلاحها' : 'Errors to fix',
    ready: isArabic ? 'الفحص ناجح. يمكنك تأكيد الاستيراد.' : 'Validation passed. You can commit the import.',
    imported: isArabic ? 'تم استيراد الأعضاء بنجاح.' : 'Members imported successfully.',
    required: isArabic ? 'أدخل محتوى CSV أولاً.' : 'Enter CSV content first.',
    changed: isArabic ? 'تغير محتوى CSV بعد الفحص. أعد الفحص قبل الاستيراد.' : 'CSV changed after validation. Validate it again before importing.',
    retry: isArabic ? 'لم يكتمل الطلب. افحص قائمة الأعضاء قبل إعادة المحاولة لتجنب تكرار العملية.' : 'The request did not complete. Check the member list before retrying to avoid repeating the operation.',
  };

  useEffect(() => {
    requestVersion.current += 1;
    setResult(null); setValidatedCsv(null); setError(null); setNotice(null); setBusy(false);
  }, [branchId]);

  async function execute(dryRun: boolean) {
    if (!csv.trim()) { setError(t.required); return; }
    if (!dryRun && validatedCsv !== csv) { setError(t.changed); return; }
    const submittedBranch = branchId;
    const version = ++requestVersion.current;
    setBusy(true); setError(null); setNotice(null);
    try {
      const response = await apiRequest<ImportResult>('/imports/members', {
        method: 'POST',
        body: { branchId, dryRun, csv },
      });
      if (version !== requestVersion.current || activeBranch.current !== submittedBranch) return;
      setResult(response);
      if (dryRun) {
        setValidatedCsv(response.ok ? csv : null);
        setNotice(response.ok ? t.ready : null);
      } else if (response.ok) {
        setValidatedCsv(null);
        setNotice(`${t.imported} ${response.imported}`);
      } else {
        setValidatedCsv(null);
      }
    } catch (e) {
      if (version !== requestVersion.current || activeBranch.current !== submittedBranch) return;
      setError(errorText(e, t.retry));
      if (!dryRun) setValidatedCsv(null);
    } finally { if (version === requestVersion.current && activeBranch.current === submittedBranch) setBusy(false); }
  }

  function updateCsv(value: string) {
    setCsv(value);
    setResult(null);
    setValidatedCsv(null);
    setError(null);
    setNotice(null);
  }

  async function loadFile(file: File | undefined) {
    if (!file) return;
    if (!/\.csv$/i.test(file.name) && file.type !== 'text/csv') { setError(isArabic ? 'هذا الملف ليس CSV. احفظه بصيغة CSV ثم اختره من جديد.' : 'This file is not a CSV. Save it as CSV, then choose it again.'); return; }
    if (file.size > 5_000_000) { setError(isArabic ? 'حجم الملف يتجاوز 5 ميغابايت.' : 'File exceeds 5 MB.'); return; }
    try { updateCsv(await file.text()); }
    catch { setError(isArabic ? 'تعذر قراءة الملف. تأكد من أنه CSV بترميز UTF-8.' : 'Could not read the file. Use a UTF-8 CSV file.'); }
  }

  // APPLE-08: which of the three steps is open. A change to the file after the dry run goes back to it.
  const saved = Boolean(result?.ok && !result.dryRun);
  const currentStep = saved ? 4 : !csv.trim() ? 1 : validatedCsv !== csv ? 2 : 3;

  return (
    <div className="space-y-6">
      <header><p className="text-xs font-bold uppercase tracking-wider text-slate-400">{isArabic ? 'إدارة النادي' : 'CLUB MANAGEMENT'}</p><h1 className="mt-2 text-2xl font-black"><PageIcon name="import" />{t.title}</h1><p className="mt-1 text-sm text-slate-500">{branch?.name} · {t.description}</p></header>
      <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" /><span>{isArabic ? 'لا يُحفظ أي صف إذا احتوى الملف على خطأ واحد. يجب نجاح الفحص التجريبي أولاً، ثم يعيد الخادم التحقق الكامل عند الاستيراد.' : 'No rows are written if any row is invalid. A successful dry run is required first, and the server validates the complete file again during commit.'}</span></div>
      <Steps current={currentStep} label={isArabic ? 'خطوات الاستيراد' : 'Import steps'} steps={isArabic ? ['ملف الأعضاء', 'الفحص التجريبي', 'الحفظ'] : ['Member file', 'Dry run', 'Save']} />
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div><h2 className="font-extrabold">{t.format}</h2><p className="mt-2 break-all rounded-lg bg-slate-50 p-3 font-mono text-xs" dir="ltr">{columns}</p><button className="mt-2 text-sm font-bold text-slate-700 underline" onClick={() => updateCsv(sample)} type="button">{isArabic ? 'استخدام نموذج CSV' : 'Load sample CSV'}</button></div>
        <FileDrop disabled={busy} hint={isArabic ? 'أو اسحب الملف إلى هنا' : 'or drop the file here'} onFile={(file) => void loadFile(file)}><input accept=".csv,text/csv" className="sr-only" onChange={(event) => { void loadFile(event.target.files?.[0]); event.currentTarget.value = ''; }} ref={fileInput} type="file" /><button className="secondary-button" disabled={busy} onClick={() => fileInput.current?.click()} type="button"><FileUp className="h-4 w-4" />{t.upload}</button></FileDrop>
        <label className="block space-y-2 text-sm"><span>{t.paste}</span><textarea className="form-control min-h-64 font-mono text-xs" dir="ltr" maxLength={5_000_000} placeholder={columns} value={csv} onChange={(event) => updateCsv(event.target.value)} /></label>
        <p className="text-xs text-slate-500">{isArabic ? 'الحد الأقصى 5000 صف و5 ميغابايت. الهاتف يجب أن يكون بالصيغة الدولية. النوع MALE أو FEMALE.' : 'Maximum 5,000 rows and 5 MB. Phones must use international format. Gender must be MALE or FEMALE.'}</p>
        {error && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800" role="alert">{error}</p>}
        {notice && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800" role="status">{notice}</p>}
        <div className="flex flex-wrap gap-2"><button className="secondary-button" disabled={busy || !csv.trim()} onClick={() => void execute(true)} type="button">{busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : null}{t.dryRun}</button><button className="primary-button" disabled={busy || !csv.trim() || validatedCsv !== csv} onClick={() => void execute(false)} type="button">{busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}{t.commit}</button><button className="secondary-button" disabled={busy || (!csv && !result)} onClick={() => { updateCsv(''); setResult(null); }} type="button">{t.clear}</button></div>
      </section>
      {result && <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-2"><h2 className="font-extrabold">{t.summary}</h2>{result.ok ? <CheckCircle2 className="h-5 w-5 text-emerald-600" /> : <AlertCircle className="h-5 w-5 text-rose-600" />}</div>
        <div className="grid gap-3 sm:grid-cols-3"><div className="rounded-xl bg-slate-50 p-4"><p className="text-xs text-slate-500">{t.rows}</p><p className="mt-1 text-xl font-black">{result.summary.rows}</p></div><div className="rounded-xl bg-slate-50 p-4"><p className="text-xs text-slate-500">{t.subscriptions}</p><p className="mt-1 text-xl font-black">{result.summary.withSubscription}</p></div><div className="rounded-xl bg-slate-50 p-4"><p className="text-xs text-slate-500">{t.openingBalance}</p><p className="mt-1 text-xl font-black" dir="ltr">{formatCurrency(result.summary.openingBalanceTotal, branch?.currency ?? '')}</p></div></div>
        {result.ok && !result.dryRun && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800" role="status">{t.imported} {result.imported}</p>}
        {!result.ok && <div className="space-y-2"><h3 className="font-bold text-rose-700">{t.errors} ({result.errors.length})</h3><DataTable
          columns={[
            { key: 'row', header: t.row, cell: (item) => item.row, sortValue: (item) => item.row },
            { key: 'field', header: t.field, cell: (item) => item.field, sortValue: (item) => item.field },
            { key: 'issue', header: t.issue, cell: (item) => item.message },
          ]}
          isArabic={isArabic}
          label={t.errors}
          minWidth="480px"
          rowKey={(item) => `${item.row}-${item.field}-${item.index}`}
          rows={result.errors.map((item, index) => ({ ...item, index }))}
        /></div>}
      </section>}
    </div>
  );
}
