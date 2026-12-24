import { EmptyState } from '../../shared/ui/Primitives';
import { askConfirm } from '../../shared/ui/ConfirmDialog';
import { useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import { Users, Archive } from '../../shared/ui/solidGlyphs';
import { ApiError, apiRequest } from '../../api/client';
import type { Classification } from './staffMeta';

// HR-STAFF-02: teams inside one branch. Members must work at the team's branch; only staff classified as team lead
// can lead a team (the server checks both).

export type TeamRow = { id: string; branchId: string; name: string; archived: boolean; members: { userId: string; fullName: string | null; isLead: boolean }[] };
type StaffOption = { id: string; name: string; branchIds: (string | null)[]; classifications: Classification[] };
type Props = {
  isArabic: boolean;
  teams: TeamRow[];
  staff: StaffOption[];
  branches: { id: string; name: string }[];
  defaultBranchId: string | null;
  canManage: boolean;
  onChanged: () => Promise<void>;
};

const errorText = (error: unknown, fallback: string) => error instanceof ApiError || error instanceof Error ? error.message : fallback;

export default function StaffTeamsPanel({ isArabic, teams, staff, branches, defaultBranchId, canManage, onChanged }: Props) {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const [newName, setNewName] = useState('');
  const [newBranch, setNewBranch] = useState(defaultBranchId ?? branches[0]?.id ?? '');
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<Map<string, boolean>>(new Map());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const branchName = (id: string) => branches.find((b) => b.id === id)?.name ?? '';

  async function run(work: () => Promise<void>) {
    setBusy(true); setError(null);
    try { await work(); await onChanged(); }
    catch (e) { setError(errorText(e, pick('تعذر حفظ الفريق.', 'Could not save the team.'))); }
    finally { setBusy(false); }
  }

  async function createTeam(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await run(async () => {
      await apiRequest('/hr/teams', { method: 'POST', body: { branchId: newBranch, name: newName.trim() } });
      setNewName('');
    });
  }

  function startEditing(team: TeamRow) {
    setEditing(team.id);
    setDraft(new Map(team.members.map((m) => [m.userId, m.isLead])));
  }

  function toggleMember(userId: string) {
    setDraft((current) => {
      const next = new Map(current);
      if (next.has(userId)) next.delete(userId); else next.set(userId, false);
      return next;
    });
  }

  function toggleLead(userId: string) {
    setDraft((current) => new Map(current).set(userId, !current.get(userId)));
  }

  async function saveMembers(team: TeamRow) {
    await run(async () => {
      await apiRequest(`/hr/teams/${team.id}/members`, { method: 'PUT', body: { members: [...draft.entries()].map(([userId, isLead]) => ({ userId, isLead })) } });
      setEditing(null);
    });
  }

  async function archive(team: TeamRow) {
    if (!(await askConfirm({ title: pick(`أرشفة فريق «${team.name}»؟`, `Archive the team "${team.name}"?`), message: pick('يختفي من القوائم والفلاتر.', 'It leaves every list and filter.'), tone: 'danger', confirmLabel: pick('أرشفة', 'Archive') }))) return;
    await run(async () => { await apiRequest(`/hr/teams/${team.id}`, { method: 'PATCH', body: { archived: true } }); });
  }

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="flex items-center gap-2 text-lg font-extrabold"><Users className="h-5 w-5 text-indigo-500" />{pick('الفرق', 'Teams')}</h2>
      {error && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800" role="alert">{error}</p>}
      {teams.length === 0 && <EmptyState icon={<Users className="h-6 w-6" />}>{pick('لا توجد فرق بعد.', 'No teams yet.')}</EmptyState>}
      <div className="grid gap-3 lg:grid-cols-2">
        {teams.map((team) => {
          const eligible = staff.filter((s) => s.branchIds.some((b) => b === null || b === team.branchId));
          return (
            <article className="space-y-2 rounded-xl border border-slate-100 p-4" key={team.id}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div><h3 className="font-bold">{team.name}</h3><p className="text-xs text-slate-500">{branchName(team.branchId)} · {pick(`${team.members.length} عضو`, `${team.members.length} members`)}</p></div>
                {canManage && <div className="flex gap-2">
                  <button className="secondary-button" disabled={busy} onClick={() => (editing === team.id ? setEditing(null) : startEditing(team))} type="button">{editing === team.id ? pick('إغلاق', 'Close') : pick('الأعضاء', 'Members')}</button>
                  <button aria-label={pick(`أرشفة ${team.name}`, `Archive ${team.name}`)} className="secondary-button" disabled={busy} onClick={() => void archive(team)} type="button"><Archive className="h-4 w-4" /></button>
                </div>}
              </div>
              {editing !== team.id && <ul className="flex flex-wrap gap-2 text-xs">{team.members.map((m) => <li className={`rounded-full px-3 py-1 ${m.isLead ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-700'}`} key={m.userId}>{m.fullName}{m.isLead ? pick(' · قائد', ' · lead') : ''}</li>)}</ul>}
              {editing === team.id && <div className="space-y-2">
                <ul className="max-h-64 space-y-1 overflow-y-auto">{eligible.map((s) => {
                  const inTeam = draft.has(s.id);
                  const canLead = s.classifications.includes('TEAM_LEAD');
                  return (
                    <li className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm" key={s.id}>
                      <label className="flex items-center gap-2"><input checked={inTeam} onChange={() => toggleMember(s.id)} type="checkbox" />{s.name}</label>
                      {inTeam && canLead && <label className="flex items-center gap-1 text-xs"><input checked={draft.get(s.id) ?? false} onChange={() => toggleLead(s.id)} type="checkbox" />{pick('قائد الفريق', 'Team lead')}</label>}
                    </li>
                  );
                })}</ul>
                <p className="text-xs text-slate-500">{pick('يظهر خيار القائد لمن صُنّف «قائد الفريق» فقط.', 'The lead option shows only for staff classified as team lead.')}</p>
                <button className="primary-button" disabled={busy} onClick={() => void saveMembers(team)} type="button">{pick('حفظ الأعضاء', 'Save members')}</button>
              </div>}
            </article>
          );
        })}
      </div>
      {canManage && <form className="grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-[1fr_1fr_auto]" onSubmit={(event) => void createTeam(event)}>
        <label className="space-y-1 text-sm"><span>{pick('اسم الفريق', 'Team name')}</span><input className="form-control" maxLength={80} minLength={2} onChange={(e) => setNewName(e.target.value)} required value={newName} /></label>
        <label className="space-y-1 text-sm"><span>{pick('فرع الفريق', 'Team branch')}</span>
          <select className="form-control" onChange={(e) => setNewBranch(e.target.value)} value={newBranch}>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
        </label>
        <button className="primary-button self-end" disabled={busy || !newBranch} type="submit"><Plus className="h-4 w-4" />{pick('إنشاء فريق', 'Create team')}</button>
      </form>}
    </section>
  );
}
