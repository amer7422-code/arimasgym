import { useCallback, useEffect, useRef, useState } from 'react';
import { apiRequest } from '../../api/client';
import { Button, TextField } from '../../shared/ui/Controls';
import { DataTable } from '../../shared/ui/DataTable';
import { InlineAlert } from '../../shared/ui/Primitives';
import { LevelBar } from '../../shared/ui/Shapes';
import { leadStatusLabels, messageFor, percent, type LeadStatus } from './leadsShared';

type SourceRow = { source: string | null; total: number; converted: number; lost: number };
type Funnel = { from: string; to: string; total: number; contacted: number; stages: { status: LeadStatus; count: number }[]; sources: SourceRow[] };
type Props = { branchId: string; isArabic: boolean; version: number };

const today = () => new Date().toLocaleDateString('en-CA');

/** LEADS-01: how many leads of a period were followed up and became members, and which source brought them. */
export default function LeadFunnel({ branchId, isArabic, version }: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const labels = leadStatusLabels(isArabic);
  const [from, setFrom] = useState(() => `${today().slice(0, 7)}-01`);
  const [to, setTo] = useState(today);
  const [data, setData] = useState<Funnel | null>(null);
  const [error, setError] = useState<string | null>(null);
  const asked = useRef(0);

  const load = useCallback(async () => {
    if (!from || !to || from > to) return;
    const mine = ++asked.current;
    try {
      const answer = await apiRequest<Funnel>(`/leads/funnel?branchId=${encodeURIComponent(branchId)}&from=${from}&to=${to}`);
      if (mine !== asked.current) return;
      setData(answer);
      setError(null);
    } catch (reason) {
      if (mine !== asked.current) return;
      setData(null);
      setError(messageFor(reason, isArabic ? 'تعذر تحميل التقرير.' : 'Could not load the report.'));
    }
  }, [branchId, from, to, isArabic]);
  useEffect(() => { void load(); }, [load, version]);

  const count = (status: LeadStatus) => data?.stages.find((stage) => stage.status === status)?.count ?? 0;
  const steps = data ? [
    { key: 'total', label: p('استفسارات مسجلة', 'Enquiries recorded'), value: data.total },
    { key: 'contacted', label: p('تمت متابعتها', 'Followed up'), value: data.contacted },
    { key: 'converted', label: labels.CONVERTED, value: count('CONVERTED') },
  ] : [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3">
        <TextField label={p('من تاريخ', 'From')} max={to || undefined} onChange={(event) => setFrom(event.target.value)} type="date" value={from} />
        <TextField label={p('إلى تاريخ', 'To')} min={from || undefined} onChange={(event) => setTo(event.target.value)} type="date" value={to} />
      </div>
      {error && <InlineAlert action={<Button onClick={() => void load()} size="sm" variant="secondary">{p('إعادة المحاولة', 'Retry')}</Button>} message={error} />}
      {data && (
        <>
          <dl className="grid gap-4 sm:grid-cols-3">
            {steps.map((step) => (
              <div key={step.key}>
                <dt className="text-xs text-slate-500">{step.label}</dt>
                <dd className="mt-1 text-xl font-black tabular-nums">{step.value} <span className="text-sm font-semibold text-slate-500">{percent(step.value, data.total)}%</span></dd>
                <LevelBar kind="compare" max={Math.max(1, data.total)} value={step.value} />
              </div>
            ))}
          </dl>
          <p className="text-sm text-slate-600">
            {p('حالتها الآن:', 'Where they stand now:')} {data.stages.map((stage) => `${labels[stage.status]} ${stage.count}`).join(' · ')}
          </p>
          <DataTable
            columns={[
              { key: 'source', header: p('المصدر', 'Source'), cell: (row: SourceRow) => row.source ?? <span className="text-slate-400">{p('غير محدد', 'Not set')}</span>, sortValue: (row: SourceRow) => row.source },
              { key: 'total', header: p('استفسارات', 'Enquiries'), cell: (row: SourceRow) => row.total, sortValue: (row: SourceRow) => row.total },
              { key: 'converted', header: labels.CONVERTED, cell: (row: SourceRow) => row.converted, sortValue: (row: SourceRow) => row.converted },
              { key: 'lost', header: labels.LOST, cell: (row: SourceRow) => row.lost, sortValue: (row: SourceRow) => row.lost },
              { key: 'rate', header: p('نسبة التحويل', 'Conversion'), cell: (row: SourceRow) => `${percent(row.converted, row.total)}%`, sortValue: (row: SourceRow) => percent(row.converted, row.total) },
            ]}
            empty={<p className="py-8 text-center text-sm text-slate-500">{p('لا استفسارات في هذه الفترة.', 'No enquiries in this period.')}</p>}
            isArabic={isArabic}
            label={p('الاستفسارات حسب المصدر', 'Enquiries by source')}
            rowKey={(row) => row.source ?? ''}
            rows={data.sources}
          />
        </>
      )}
    </div>
  );
}
