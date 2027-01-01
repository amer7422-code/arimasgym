import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { apiRequest } from '../../api/client';
import { formatDate } from '../../shared/formatters';
import { useAutoRefresh } from '../../shared/liveSync/useAutoRefresh';
import { Button, SelectField } from '../../shared/ui/Controls';
import { InlineAlert } from '../../shared/ui/Primitives';
import { Monogram } from '../../shared/ui/Shapes';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { LEAD_TONES, OPEN_STAGES, leadStatusLabels, messageFor, type Lead, type LeadStatus } from './leadsShared';

type Stage = { status: LeadStatus; count: number; items: Lead[] };
type Props = {
  branchId: string;
  isArabic: boolean;
  /** Goes up when a lead changed elsewhere on the page. */
  version: number;
  /** False while a note is being written, so a reload does not take the card away. */
  refresh: boolean;
  /** The source follows the list's own column in Settings. */
  showSource: boolean;
  /** LEADS-02: a staff member, "none", or empty for everyone; and whether the cards name who has the lead. */
  assignee: string;
  showAssignee: boolean;
  actions: (lead: Lead) => ReactNode;
  onMoved: () => void;
};

/** LEADS-01: the leads as columns, one for each stage. A card moves with its own stage list, by touch or keyboard. */
export default function LeadBoard({ branchId, isArabic, version, refresh, showSource, assignee, showAssignee, actions, onMoved }: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const locale = isArabic ? 'ar-EG' : 'en-GB';
  const labels = leadStatusLabels(isArabic);
  const [stages, setStages] = useState<Stage[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [moving, setMoving] = useState<string | null>(null);
  const asked = useRef(0);

  const load = useCallback(async (quiet = false) => {
    const mine = quiet ? asked.current : ++asked.current;
    try {
      const answer = await apiRequest<{ stages: Stage[] }>(`/leads/board?branchId=${encodeURIComponent(branchId)}${assignee ? `&assignedTo=${encodeURIComponent(assignee)}` : ''}`);
      if (mine !== asked.current) return;
      setStages(answer.stages);
      setError(null);
    } catch (reason) {
      if (quiet) throw reason;
      if (mine === asked.current) setError(messageFor(reason, isArabic ? 'تعذر تحميل المراحل.' : 'Could not load the stages.'));
    }
  }, [branchId, assignee, isArabic]);

  useEffect(() => { void load(); }, [load, version]);
  useAutoRefresh(() => load(true), { enabled: refresh && stages !== null && !moving });

  async function move(lead: Lead, status: LeadStatus) {
    setMoving(lead.id);
    setError(null);
    try {
      await apiRequest(`/leads/${lead.id}`, { method: 'PATCH', body: { status } });
      onMoved();
    } catch (reason) {
      setError(messageFor(reason, p('تعذر نقل العميل.', 'Could not move the lead.')));
    } finally {
      setMoving(null);
    }
  }

  return (
    <div className="space-y-3">
      {error && <InlineAlert action={<Button onClick={() => void load()} size="sm" variant="secondary">{p('إعادة المحاولة', 'Retry')}</Button>} message={error} />}
      {!stages && !error && <p className="py-10 text-center text-sm text-slate-500" role="status">{p('جارٍ تحميل المراحل…', 'Loading the stages…')}</p>}
      {stages && (
        <div className="flex snap-x gap-3 overflow-x-auto pb-2">
          {stages.map((stage) => (
            <section aria-label={labels[stage.status]} className="w-72 shrink-0 snap-start rounded-2xl border border-slate-200 bg-slate-50 p-3" key={stage.status}>
              <h3 className="mb-3 flex items-center justify-between gap-2">
                <StatusBadge status={stage.status} tone={LEAD_TONES[stage.status]}>{labels[stage.status]}</StatusBadge>
                <span className="text-sm font-bold tabular-nums text-slate-600">{stage.count}</span>
              </h3>
              <ul className="space-y-2">
                {stage.items.map((lead) => (
                  <li className="space-y-2 rounded-xl border border-slate-200 bg-white p-3 text-sm" key={lead.id}>
                    <p className="person-name font-bold text-slate-900"><Monogram name={lead.fullName} />{lead.fullName}</p>
                    <p className="text-xs text-slate-500"><bdi dir="ltr">{lead.phone}</bdi>{showSource && lead.source ? ` · ${lead.source}` : ''}</p>
                    {showAssignee && <p className="text-xs text-slate-600">{lead.assignedTo ? p(`يتابعه ${lead.assignedTo.name}`, `Looked after by ${lead.assignedTo.name}`) : p('بلا موظف متابعة', 'Nobody looks after it')}</p>}
                    {lead.nextFollowUpAt && (
                      <p className={`text-xs font-semibold ${new Date(lead.nextFollowUpAt) < new Date() ? 'text-rose-700' : 'text-slate-600'}`}>
                        {p('المتابعة:', 'Follow-up:')} {formatDate(lead.nextFollowUpAt, locale, { dateStyle: 'medium', timeStyle: 'short' })}
                      </p>
                    )}
                    {lead.status !== 'CONVERTED' && (
                      <SelectField
                        disabled={moving === lead.id}
                        label={p('المرحلة', 'Stage')}
                        onChange={(event) => void move(lead, event.target.value as LeadStatus)}
                        value={lead.status}
                      >
                        {[...OPEN_STAGES, ...(lead.status === 'LOST' ? (['LOST'] as const) : [])].map((status) => <option key={status} value={status}>{labels[status]}</option>)}
                      </SelectField>
                    )}
                    {lead.convertedMemberId && <a className="text-xs font-bold underline" href={`#/members/${encodeURIComponent(lead.convertedMemberId)}`}>{p('ملف العضو', 'Member file')}</a>}
                    {actions(lead)}
                  </li>
                ))}
              </ul>
              {stage.items.length === 0 && <p className="py-4 text-center text-xs text-slate-500">{p('لا أحد في هذه المرحلة', 'Nobody in this stage')}</p>}
              {stage.count > stage.items.length && <p className="pt-3 text-center text-xs text-slate-500">{p(`يظهر ${stage.items.length} من ${stage.count}. البقية في القائمة.`, `${stage.items.length} of ${stage.count} show. The rest are in the list.`)}</p>}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
