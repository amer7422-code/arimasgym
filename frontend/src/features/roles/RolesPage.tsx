import { askConfirm, askText } from '../../shared/ui/ConfirmDialog';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Plus, RotateCcw } from 'lucide-react';
import { Info, ShieldCheck, Copy, Save, Trash2 } from '../../shared/ui/solidGlyphs';
import { clearLoadError } from '../../shared/liveSync/loadError';
import { useAutoRefresh } from '../../shared/liveSync/useAutoRefresh';
import { ApiError, apiRequest } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { InlineAlert, LoadingState, PageHeader, Panel } from '../../shared/ui/Primitives';
import { SYSTEM_ROLE_NAMES } from './roleNames';
import { NoPermission } from '../../shared/PermissionNotice';

// SEC-RBAC-01 step 2: the roles and permissions screen. Every permission is shown in its group with its
// Arabic name and explanation, as the server returns them, so a permission added later appears here without
// a screen change.

type Source = 'OWNER' | 'BRANCH' | 'ORGANIZATION' | 'DEFAULT' | 'NOT_GRANTED' | 'NOT_ALLOWED';
type MatrixEntry = { permission: string; granted: boolean; source: Source };
export type RoleRow = {
  key: string;
  kind: 'SYSTEM' | 'CUSTOM';
  name: string;
  description: string | null;
  baseRole: string;
  editable: boolean;
  grantedCount: number;
  holdersCount: number;
  permissions: MatrixEntry[];
};
type CatalogEntry = { code: string; level: 'BRANCH' | 'ORG' | 'MIXED'; kioskAllowed: boolean; group: string; label: string; description: string };
type GroupEntry = { key: string; name: string; description: string };
export type RolePermissions = { branchId: string | null; groups: GroupEntry[]; catalog: CatalogEntry[]; roles: RoleRow[] };
type Props = { isArabic: boolean };

const CUSTOM_BASES = ['BRANCH_MANAGER', 'RECEPTIONIST', 'ACCOUNTANT', 'TRAINER'];

// Design §8: granting one of these needs a typed confirmation, because each hands over control of staff,
// branches or the permission system itself.
export const HIGH_IMPACT = ['role.manage', 'staff.manage', 'staff.assign.manager', 'staff.assign.accountant', 'branch.manage', 'branding.manage'];
export const CONFIRM_WORD = { ar: 'أوافق', en: 'CONFIRM' };

const errorText = (error: unknown, fallback: string) => (error instanceof ApiError || error instanceof Error ? error.message : fallback);
const newKey = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);

export default function RolesPage({ isArabic }: Props) {
  const auth = useAuth();
  const ar = isArabic;
  const t = {
    title: ar ? 'الأدوار والصلاحيات' : 'Roles & permissions',
    description: ar
      ? 'اختر دورا لترى ما يسمح به، ثم شغّل الصلاحيات أو أوقفها للمؤسسة كلها أو لفرع واحد. كل صلاحية مشروحة تحتها.'
      : 'Pick a role to see what it allows, then switch permissions on or off for the whole organization or one branch.',
    loading: ar ? 'جار التحميل…' : 'Loading…',
    allBranches: ar ? 'كل الفروع (المؤسسة)' : 'All branches (organization)',
    scope: ar ? 'نطاق التعديل' : 'Scope',
    branchOnly: ar ? 'هذه الصلاحية تُضبط للمؤسسة كلها فقط.' : 'Set for the whole organization only.',
    orgOnlyNote: ar ? 'تعمل فقط لمن عُيّن في هذا الدور لكل الفروع، لا لمن عُيّن لفرع واحد.' : 'Works only for staff assigned to this role for all branches, not for one branch.',
    mixedNote: ar ? 'داخل الفرع تعمل لأي تعيين؛ أما على مستوى المؤسسة كلها فتحتاج تعيينا لكل الفروع.' : 'Works in a branch for any assignment; organization-wide use needs an all-branch assignment.',
    reason: ar ? 'سبب التغيير (يُحفظ في السجل)' : 'Reason (kept in the history)',
    save: ar ? 'حفظ التغييرات' : 'Save changes',
    reset: ar ? 'إرجاع للافتراضي' : 'Reset to defaults',
    changes: (n: number) => (ar ? `${n} تغيير لم يُحفظ` : `${n} unsaved change(s)`),
    saved: ar ? 'تم حفظ الصلاحيات.' : 'Permissions saved.',
    needReason: ar ? 'اكتب سببا من 3 أحرف على الأقل.' : 'Write a reason of at least 3 characters.',
    confirmTitle: ar ? 'تأكيد صلاحيات عالية الأثر' : 'Confirm high-impact permissions',
    confirmBody: ar
      ? 'أنت على وشك منح صلاحيات تتحكم في الموظفين أو الفروع أو نظام الصلاحيات نفسه:'
      : 'You are about to grant permissions that control staff, branches or the permission system itself:',
    confirmHint: ar ? `اكتب «${CONFIRM_WORD.ar}» ثم اضغط حفظ.` : `Type ${CONFIRM_WORD.en}, then press Save.`,
    confirmLabel: ar ? 'كلمة التأكيد' : 'Confirmation word',
    readOnly: ar ? 'هذا الدور للعرض فقط.' : 'This role is read-only.',
    ownerNote: ar ? 'المالك يملك كل الصلاحيات دائما ولا يمكن تقليلها.' : 'The owner always holds every permission.',
    kioskNote: ar ? 'جهاز الكشك متاح للجمهور، لذلك لا يملك إلا تسجيل حضور الأعضاء ومسح رمز حضور الموظف.' : 'The kiosk is public, so it can only record member check-ins and scan staff attendance codes.',
    holders: (n: number) => (ar ? `${n} موظف` : `${n} staff`),
    granted: (n: number, total: number) => (ar ? `${n} من ${total} صلاحية` : `${n} of ${total} permissions`),
    custom: ar ? 'دور مخصص' : 'Custom role',
    basedOn: ar ? 'مبني على' : 'Based on',
    newRole: ar ? 'دور جديد' : 'New role',
    roleName: ar ? 'اسم الدور' : 'Role name',
    baseRole: ar ? 'الدور الأساسي' : 'Base role',
    startFrom: ar ? 'ابدأ من صلاحيات' : 'Start from',
    empty: ar ? 'بدون صلاحيات' : 'No permissions',
    create: ar ? 'إنشاء الدور' : 'Create role',
    clone: ar ? 'نسخ' : 'Clone',
    remove: ar ? 'حذف' : 'Delete',
    confirmDelete: ar ? 'حذف هذا الدور؟' : 'Delete this role?', confirmDeleteText: ar ? 'لا يمكن حذفه وهو معيّن لموظف.' : 'It cannot be deleted while assigned.', confirmDeleteButton: ar ? 'حذف' : 'Delete',
    cloneName: ar ? 'اسم النسخة' : 'Name of the copy', cloneTitle: ar ? 'نسخ الدور' : 'Copy the role', cloneButton: ar ? 'إنشاء النسخة' : 'Create copy',
    noPermission: ar ? 'لا تملك صلاحية تخصيص الأدوار.' : 'You cannot manage roles.',
    sources: {
      OWNER: ar ? 'المالك' : 'Owner',
      BRANCH: ar ? 'مخصص لهذا الفرع' : 'Set for this branch',
      ORGANIZATION: ar ? 'مخصص للمؤسسة' : 'Set for the organization',
      DEFAULT: ar ? 'افتراضي' : 'Default',
      NOT_GRANTED: ar ? 'غير ممنوح' : 'Not granted',
      NOT_ALLOWED: ar ? 'غير مسموح' : 'Not allowed',
    } satisfies Record<Source, string>,
  };

  const roleName = useCallback(
    (role: Pick<RoleRow, 'kind' | 'name' | 'key'>) => (role.kind === 'SYSTEM' ? SYSTEM_ROLE_NAMES[role.key]?.[ar ? 0 : 1] ?? role.name : role.name),
    [ar],
  );

  const canManage = auth.hasPermission('role.manage');
  const [branchId, setBranchId] = useState<string>('');
  const [data, setData] = useState<RolePermissions | null>(null);
  const [selected, setSelected] = useState<string>('RECEPTIONIST');
  const [draft, setDraft] = useState<Record<string, boolean>>({});
  const [reason, setReason] = useState('');
  const [confirmText, setConfirmText] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [createName, setCreateName] = useState('');
  const [createBase, setCreateBase] = useState('RECEPTIONIST');
  const [createFrom, setCreateFrom] = useState('');
  const loadError = useRef<string | null>(null);

  // A quiet reload (LIVE-SYNC-01) runs only when nothing is being edited, keeps the matrix on screen and
  // leaves a change's message alone.
  const load = useCallback(async (quiet = false) => {
    if (!quiet) {
      setLoading(true);
      setError(null);
    }
    try {
      const query = branchId ? `?branchId=${encodeURIComponent(branchId)}` : '';
      setData(await apiRequest<RolePermissions>(`/roles/permissions${query}`));
      if (!quiet) { setDraft({}); setConfirmText(''); }
      if (quiet) clearLoadError(setError, loadError);
    } catch (e) {
      if (quiet) throw e;
      setError(loadError.current = errorText(e, ar ? 'تعذر تحميل الأدوار' : 'Could not load roles'));
    } finally {
      if (!quiet) setLoading(false);
    }
  }, [branchId, ar]);

  useEffect(() => {
    if (canManage) void load();
  }, [canManage, load]);

  const role = data?.roles.find((r) => r.key === selected) ?? data?.roles[0];
  const values = useMemo(() => new Map(role?.permissions.map((p) => [p.permission, p]) ?? []), [role]);
  const changeCount = Object.keys(draft).length;
  const highImpactGrants = Object.entries(draft).filter(([code, granted]) => granted && HIGH_IMPACT.includes(code)).map(([code]) => code);
  // Refreshes itself only while nothing is being edited: no ticked change, reason, confirmation or new role.
  const editing = changeCount > 0 || reason.trim() !== '' || confirmText !== '' || createName.trim() !== '';
  useAutoRefresh(() => load(true), { enabled: canManage && !loading && !busy && !editing });

  if (!canManage) return <NoPermission isArabic={isArabic} />;

  const settable = (entry: CatalogEntry): boolean => {
    if (!role || !role.editable) return false;
    if (branchId && entry.level !== 'BRANCH') return false;
    return true;
  };

  const toggle = (code: string, next: boolean) => {
    const current = values.get(code)?.granted ?? false;
    setDraft((d) => {
      const copy = { ...d };
      if (next === current) delete copy[code];
      else copy[code] = next;
      return copy;
    });
  };

  const run = async (action: () => Promise<unknown>, done: string) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await action();
      setNotice(done);
      setReason(''); setConfirmText('');
      await load();
    } catch (e) {
      setError(errorText(e, ar ? 'تعذر تنفيذ الطلب' : 'Request failed'));
    } finally {
      setBusy(false);
    }
  };

  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!role || changeCount === 0) return;
    if (reason.trim().length < 3) {
      setError(t.needReason);
      return;
    }
    if (highImpactGrants.length > 0 && confirmText.trim() !== (ar ? CONFIRM_WORD.ar : CONFIRM_WORD.en)) {
      setError(t.confirmHint);
      return;
    }
    void run(
      () => apiRequest(`/roles/${encodeURIComponent(role.key)}/permissions`, {
        method: 'PUT',
        headers: { 'Idempotency-Key': newKey() },
        body: {
          branchId: branchId || null,
          changes: Object.entries(draft).map(([permission, granted]) => ({ permission, granted })),
          reason: reason.trim(),
        },
      }),
      t.saved,
    );
  };

  const reset = () => {
    if (!role) return;
    if (reason.trim().length < 3) {
      setError(t.needReason);
      return;
    }
    void run(() => apiRequest(`/roles/${encodeURIComponent(role.key)}/permissions/reset`, { method: 'POST', body: { branchId: branchId || null, reason: reason.trim() } }), t.saved);
  };

  const createRole = (event: FormEvent) => {
    event.preventDefault();
    if (createName.trim().length < 2) return;
    void run(async () => {
      const created = await apiRequest<{ key: string }>('/roles', {
        method: 'POST',
        body: { name: createName.trim(), baseRole: createBase, ...(createFrom ? { startFrom: createFrom } : {}) },
      });
      setSelected(created.key);
      setCreateName('');
    }, t.saved);
  };

  const cloneRole = async () => {
    if (!role || role.kind !== 'CUSTOM') return;
    const name = await askText({ title: t.cloneTitle, label: t.cloneName, initial: `${role.name} 2`, required: true, confirmLabel: t.cloneButton });
    if (!name) return;
    void run(async () => {
      const created = await apiRequest<{ key: string }>(`/roles/${role.key}/clone`, { method: 'POST', body: { name } });
      setSelected(created.key);
    }, t.saved);
  };

  const deleteRole = async () => {
    if (!role || role.kind !== 'CUSTOM' || !(await askConfirm({ title: t.confirmDelete, message: t.confirmDeleteText, tone: 'danger', confirmLabel: t.confirmDeleteButton }))) return;
    void run(async () => {
      await apiRequest(`/roles/${role.key}`, { method: 'DELETE' });
      setSelected('RECEPTIONIST');
    }, t.saved);
  };

  const total = data?.catalog.length ?? 0;

  return (
    <div className="space-y-5" dir={ar ? 'rtl' : 'ltr'}>
      <PageHeader icon="roles"
        title={t.title}
        description={t.description}
      />
      {error && <InlineAlert message={error} />}
      {notice && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800" role="status">{notice}</p>}
      {loading && !data && <LoadingState label={t.loading} />}

      {data && (
        <div className="grid gap-5 lg:grid-cols-[18rem_1fr]">
          <div className="space-y-3">
            <Panel className="space-y-2 p-3">
              {data.roles.map((r) => (
                <button
                  key={r.key}
                  type="button"
                  aria-pressed={r.key === role?.key}
                  onClick={() => { setSelected(r.key); setDraft({}); }}
                  className={`w-full rounded-xl p-3 text-start ${r.key === role?.key ? 'bg-slate-900 text-white' : 'hover:bg-slate-50'}`}
                >
                  <span className="block font-bold">{roleName(r)}</span>
                  <span className="block text-xs opacity-75">
                    {r.kind === 'CUSTOM' ? `${t.custom} · ${t.basedOn} ${SYSTEM_ROLE_NAMES[r.baseRole]?.[ar ? 0 : 1] ?? r.baseRole} · ` : ''}
                    {t.granted(r.grantedCount, total)} · {t.holders(r.holdersCount)}
                  </span>
                </button>
              ))}
            </Panel>
            <Panel className="p-3">
              <form className="space-y-2" onSubmit={createRole}>
                <p className="flex items-center gap-2 font-bold"><Plus aria-hidden="true" className="h-4 w-4" />{t.newRole}</p>
                <label className="block text-xs font-bold text-slate-500">{t.roleName}
                  <input className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-sm" value={createName} onChange={(e) => setCreateName(e.target.value)} maxLength={60} />
                </label>
                <label className="block text-xs font-bold text-slate-500">{t.baseRole}
                  <select className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-sm" value={createBase} onChange={(e) => setCreateBase(e.target.value)}>
                    {CUSTOM_BASES.map((b) => <option key={b} value={b}>{SYSTEM_ROLE_NAMES[b]?.[ar ? 0 : 1] ?? b}</option>)}
                  </select>
                </label>
                <label className="block text-xs font-bold text-slate-500">{t.startFrom}
                  <select className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-sm" value={createFrom} onChange={(e) => setCreateFrom(e.target.value)}>
                    <option value="">{t.empty}</option>
                    {data.roles.filter((r) => r.key !== 'OWNER' && r.key !== 'KIOSK').map((r) => <option key={r.key} value={r.key}>{roleName(r)}</option>)}
                  </select>
                </label>
                <button type="submit" disabled={busy || createName.trim().length < 2} className="w-full rounded-lg bg-slate-900 p-2 text-sm font-bold text-white disabled:opacity-50">{t.create}</button>
              </form>
            </Panel>
          </div>

          {role && (
            <form onSubmit={save} className="space-y-4">
              <Panel className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="flex items-center gap-2 text-lg font-black"><ShieldCheck aria-hidden="true" className="h-5 w-5" />{roleName(role)}</h2>
                    {role.description && <p className="text-sm text-slate-500">{role.description}</p>}
                  </div>
                  <div className="flex items-center gap-2">
                    {role.kind === 'CUSTOM' && (
                      <>
                        <button type="button" onClick={() => void cloneRole()} disabled={busy} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-sm"><Copy aria-hidden="true" className="h-4 w-4" />{t.clone}</button>
                        <button type="button" onClick={deleteRole} disabled={busy} className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2 py-1 text-sm text-rose-700"><Trash2 aria-hidden="true" className="h-4 w-4" />{t.remove}</button>
                      </>
                    )}
                  </div>
                </div>
                <label className="block text-xs font-bold text-slate-500">{t.scope}
                  <select aria-label={t.scope} className="mt-1 w-full max-w-sm rounded-lg border border-slate-200 p-2 text-sm" value={branchId} onChange={(e) => setBranchId(e.target.value)}>
                    <option value="">{t.allBranches}</option>
                    {auth.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </select>
                </label>
                {role.key === 'OWNER' && <p className="flex items-center gap-2 text-sm text-slate-600"><Info aria-hidden="true" className="h-4 w-4" />{t.ownerNote}</p>}
                {role.key === 'KIOSK' && <p className="flex items-center gap-2 text-sm text-slate-600"><Info aria-hidden="true" className="h-4 w-4" />{t.kioskNote}</p>}
                {!role.editable && <p className="text-sm text-slate-500">{t.readOnly}</p>}
              </Panel>

              {data.groups.map((group) => {
                const entries = data.catalog.filter((c) => c.group === group.key);
                if (entries.length === 0) return null;
                return (
                  <Panel key={group.key} className="space-y-3">
                    <div>
                      <h3 className="font-black">{group.name}</h3>
                      <p className="text-sm text-slate-500">{group.description}</p>
                    </div>
                    <ul className="divide-y divide-slate-100">
                      {entries.map((entry) => {
                        const value = values.get(entry.code);
                        const checked = entry.code in draft ? draft[entry.code] : value?.granted ?? false;
                        const canSet = settable(entry);
                        const id = `perm-${entry.code}`;
                        return (
                          <li key={entry.code} className="flex items-start gap-3 py-3">
                            <input id={id} type="checkbox" className="mt-1 h-4 w-4" checked={checked} disabled={!canSet || busy} onChange={(e) => toggle(entry.code, e.target.checked)} />
                            <label htmlFor={id} className="min-w-0 flex-1">
                              <span className="block font-bold">{entry.label}</span>
                              <span className="block text-sm text-slate-600">{entry.description}</span>
                              <span className="mt-1 block text-xs text-slate-400">
                                <code dir="ltr">{entry.code}</code>
                                {value && ` · ${t.sources[value.source]}`}
                                {entry.code in draft && ` · ${ar ? 'تغيير لم يُحفظ' : 'unsaved'}`}
                                {branchId && entry.level !== 'BRANCH' && ` · ${t.branchOnly}`}
                              </span>
                              {entry.level !== 'BRANCH' && (
                                <span className="mt-1 block text-xs text-amber-700">{entry.level === 'ORG' ? t.orgOnlyNote : t.mixedNote}</span>
                              )}
                            </label>
                          </li>
                        );
                      })}
                    </ul>
                  </Panel>
                );
              })}

              {role.editable && (
                <Panel className="sticky bottom-3 space-y-3">
                  <label className="block text-xs font-bold text-slate-500">{t.reason}
                    <input className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-sm" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
                  </label>
                  {highImpactGrants.length > 0 && (
                    <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" role="alert">
                      <p className="font-bold">{t.confirmTitle}</p>
                      <p>{t.confirmBody}</p>
                      <ul className="list-disc ps-5">
                        {highImpactGrants.map((code) => <li key={code}>{data?.catalog.find((c) => c.code === code)?.label ?? code}</li>)}
                      </ul>
                      <label className="block text-xs font-bold">{t.confirmHint}
                        <input aria-label={t.confirmLabel} className="mt-1 w-full max-w-xs rounded-lg border border-amber-300 p-2 text-sm" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} />
                      </label>
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="submit" disabled={busy || changeCount === 0} className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-sm font-bold text-white disabled:opacity-50"><Save aria-hidden="true" className="h-4 w-4" />{t.save}</button>
                    <button type="button" onClick={reset} disabled={busy} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm"><RotateCcw aria-hidden="true" className="h-4 w-4" />{t.reset}</button>
                    {changeCount > 0 && <span className="text-sm text-amber-700">{t.changes(changeCount)}</span>}
                  </div>
                </Panel>
              )}
            </form>
          )}
        </div>
      )}
    </div>
  );
}
