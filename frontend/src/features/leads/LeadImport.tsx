import { useRef, useState } from 'react';
import { apiRequest } from '../../api/client';
import { Button } from '../../shared/ui/Controls';
import { DataTable } from '../../shared/ui/DataTable';
import { FileDrop } from '../../shared/ui/FileDrop';
import { InlineAlert } from '../../shared/ui/Primitives';
import { Steps } from '../../shared/ui/Steps';
import { downloadText } from '../hr/attendanceCsv';
import { AssigneeSelect } from './LeadAssign';
import { messageFor, type LeadStaff } from './leadsShared';

type RowError = { row: number; field: string; message: string };
type Answer = { dryRun: boolean; ok: boolean; imported: number; summary: { rows: number; withFollowUp: number }; errors: RowError[] };
type Props = {
  branchId: string;
  isArabic: boolean;
  onImported: (count: number) => void;
  /** LEADS-02: who the file's leads can be given to; null while Settings hides the field. */
  staff: LeadStaff | null;
  me: string | undefined;
  staffRequired: boolean;
};

const SAMPLE = `\uFEFFfull_name,phone,source,next_follow_up,notes
أحمد علي,+249912345678,إنستغرام,2027-01-10,يسأل عن الاشتراك السنوي
سارة محمد,+249911122233,,,`;

/** LEADS-01: leads from a CSV file. The file is checked as soon as it is chosen, and saved only on the second button. */
export default function LeadImport({ branchId, isArabic, onImported, staff, me, staffRequired }: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<{ name: string; csv: string } | null>(null);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [busy, setBusy] = useState(false);
  const [assignedToId, setAssignedToId] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function send(csv: string, dryRun: boolean) {
    setBusy(true);
    setError(null);
    try {
      const result = await apiRequest<Answer>('/leads/import', { method: 'POST', body: { branchId, dryRun, csv, ...(assignedToId ? { assignedToId } : {}) } });
      setAnswer(result);
      if (result.ok && !result.dryRun) onImported(result.imported);
    } catch (reason) {
      setAnswer(null);
      setError(messageFor(reason, dryRun
        ? p('تعذر فحص الملف.', 'Could not check the file.')
        : p('لم يكتمل الطلب. راجع القائمة قبل إعادة المحاولة.', 'The request did not finish. Check the list before you try again.')));
    } finally {
      setBusy(false);
    }
  }

  async function choose(chosen: File | undefined) {
    if (!chosen) return;
    setAnswer(null);
    setFile(null);
    if (!/\.csv$/i.test(chosen.name)) { setError(p('اختر ملفاً بصيغة CSV.', 'Choose a CSV file.')); return; }
    if (chosen.size > 2_000_000) { setError(p('حجم الملف يتجاوز 2 ميغابايت.', 'The file is larger than 2 MB.')); return; }
    const csv = await chosen.text();
    setFile({ name: chosen.name, csv });
    await send(csv, true);
  }

  const saved = answer?.ok === true && !answer.dryRun;
  const ready = answer?.ok === true && answer.dryRun;
  const waiting = staffRequired && !assignedToId;
  return (
    <div className="space-y-4">
      <Steps
        current={saved ? 4 : ready ? 3 : file ? 2 : 1}
        label={p('خطوات الاستيراد', 'Import steps')}
        steps={[p('الملف', 'File'), p('الفحص', 'Check'), p('الحفظ', 'Save')]}
      />
      <p className="text-sm text-slate-600">
        {p('الاسم والهاتف إلزاميان، والهاتف بالصيغة الدولية. لا يُحفظ شيء إن كان في الملف خطأ واحد.', 'Name and phone are required, with the phone in international format. Nothing is saved if the file has one mistake.')}{' '}
        <button className="font-bold underline" onClick={() => downloadText('leads-sample.csv', SAMPLE)} type="button">{p('تنزيل نموذج', 'Download a sample')}</button>
      </p>
      {staff && <div className="max-w-sm"><AssigneeSelect isArabic={isArabic} me={me} onChange={setAssignedToId} required={staffRequired} staff={staff} value={assignedToId} /></div>}
      <FileDrop disabled={busy || waiting} hint={p('أو اسحب الملف إلى هنا', 'or drop the file here')} onFile={(chosen) => void choose(chosen)}>
        <input accept=".csv,text/csv" aria-label={p('ملف العملاء المحتملين', 'Leads file')} className="sr-only" onChange={(event) => { void choose(event.target.files?.[0]); event.currentTarget.value = ''; }} ref={input} type="file" />
        <Button disabled={busy || waiting} onClick={() => input.current?.click()} variant="secondary">{p('اختيار ملف CSV', 'Choose a CSV file')}</Button>
      </FileDrop>
      {file && <p className="text-xs text-slate-500" dir="auto">{file.name}</p>}
      {error && <InlineAlert message={error} />}
      {ready && file && (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm font-semibold text-emerald-700" role="status">
            {p(`الملف سليم: ${answer.summary.rows} استفسار، منها ${answer.summary.withFollowUp} بموعد متابعة.`, `The file is fine: ${answer.summary.rows} enquiries, ${answer.summary.withFollowUp} with a follow-up date.`)}
          </p>
          <Button disabled={waiting} loading={busy} onClick={() => void send(file.csv, false)}>{p('حفظ الاستفسارات', 'Save the enquiries')}</Button>
        </div>
      )}
      {answer && !answer.ok && (
        <DataTable
          columns={[
            { key: 'row', header: p('الصف', 'Row'), cell: (item) => item.row, sortValue: (item) => item.row },
            { key: 'field', header: p('الحقل', 'Field'), cell: (item) => <bdi dir="ltr">{item.field}</bdi>, sortValue: (item) => item.field },
            { key: 'issue', header: p('المشكلة', 'Problem'), cell: (item) => <bdi dir="ltr">{item.message}</bdi> },
          ]}
          isArabic={isArabic}
          label={p('أخطاء الملف', 'Mistakes in the file')}
          rowKey={(item) => `${item.row}-${item.field}-${item.index}`}
          rows={answer.errors.map((item, index) => ({ ...item, index }))}
        />
      )}
    </div>
  );
}
