import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { LoaderCircle } from 'lucide-react';
import { ShieldCheck, FilePlus, Save } from '../../shared/ui/solidGlyphs';
import { clearLoadError } from '../../shared/liveSync/loadError';
import { useAutoRefresh } from '../../shared/liveSync/useAutoRefresh';
import { ApiError, apiRequest } from '../../api/client';
import { NoPermission } from '../../shared/PermissionNotice';
import { useAuth } from '../../auth/AuthProvider';
import { EmptyState, InlineAlert, LoadingState, PageHeader, Panel } from '../../shared/ui/Primitives';

type PolicyKind = 'TERMS_AND_CONDITIONS' | 'ELIGIBILITY' | 'RESTRICTIONS' | 'COMPLIANCE' | 'EXCEPTIONS' | 'CONFLICT_RESOLUTION';
type PolicyStatus = 'DRAFT' | 'UNDER_REVIEW' | 'APPROVED' | 'SCHEDULED' | 'ACTIVE' | 'SUSPENDED' | 'EXPIRED' | 'ARCHIVED';
type PolicyDefinition = {
  title: string;
  summary?: string;
  localizedContent?: { ar?: string; en?: string };
  clauses?: { key: string; title: string; body: string; requiredAcknowledgement?: boolean }[];
  tags?: string[];
};
type PolicyListItem = {
  id: string; code: string; name: string; kind: PolicyKind; branchId: string | null;
  status: PolicyStatus; currentVersion: number; createdById: string; createdAt: string; updatedAt: string;
};
type PolicyVersion = { id: string; version: number; schemaVersion: number; definition: PolicyDefinition; createdById: string; createdAt: string };
type PolicyResponse = PolicyListItem & {
  current: { id: string; version: number; schemaVersion: number; definition: PolicyDefinition; createdById: string; createdAt: string };
};
type PolicyPage = { items: PolicyListItem[]; total: number; page: number; pageSize: number };
type ClauseDraft = { key: string; title: string; body: string; requiredAcknowledgement?: boolean };
type ContentDraft = { title: string; summary: string; ar: string; en: string; clauses: ClauseDraft[] };
type Draft = ContentDraft & { code: string; name: string; kind: PolicyKind };
const emptyContentDraft = (): ContentDraft => ({ title: '', summary: '', ar: '', en: '', clauses: [] });
const emptyDraft = (): Draft => ({ code: '', name: '', kind: 'TERMS_AND_CONDITIONS', ...emptyContentDraft() });
const kinds: { value: PolicyKind; ar: string; en: string }[] = [
  { value: 'TERMS_AND_CONDITIONS', ar: 'الشروط والأحكام', en: 'Terms & conditions' },
  { value: 'ELIGIBILITY', ar: 'الأهلية', en: 'Eligibility' },
  { value: 'RESTRICTIONS', ar: 'القيود والحدود', en: 'Restrictions' },
  { value: 'COMPLIANCE', ar: 'الامتثال', en: 'Compliance' },
  { value: 'EXCEPTIONS', ar: 'الاستثناءات', en: 'Exceptions' },
  { value: 'CONFLICT_RESOLUTION', ar: 'حل التعارضات', en: 'Conflict resolution' },
];
const errorText = (error: unknown, fallback: string) => error instanceof ApiError || error instanceof Error ? error.message : fallback;

function definitionFromDraft(draft: ContentDraft): PolicyDefinition {
  const localizedContent = {
    ...(draft.ar.trim() ? { ar: draft.ar.trim() } : {}),
    ...(draft.en.trim() ? { en: draft.en.trim() } : {}),
  };
  return {
    title: draft.title.trim(),
    ...(draft.summary.trim() ? { summary: draft.summary.trim() } : {}),
    ...(Object.keys(localizedContent).length ? { localizedContent } : {}),
    ...(draft.clauses.length ? { clauses: draft.clauses.map((clause) => ({
      key: clause.key.trim(), title: clause.title.trim(), body: clause.body.trim(),
      ...(clause.requiredAcknowledgement === undefined ? {} : { requiredAcknowledgement: clause.requiredAcknowledgement }),
    })) } : {}),
  };
}

function contentDraftFromDefinition(definition: PolicyDefinition): ContentDraft {
  return {
    title: definition.title,
    summary: definition.summary ?? '',
    ar: definition.localizedContent?.ar ?? '',
    en: definition.localizedContent?.en ?? '',
    clauses: (definition.clauses ?? []).map((clause) => ({ ...clause })),
  };
}

function ClauseEditor({ value, onChange, isArabic }: {
  value: ClauseDraft[];
  onChange: (next: ClauseDraft[]) => void;
  isArabic: boolean;
}) {
  const labels = isArabic
    ? { heading: 'بنود الشروط والأحكام', add: 'إضافة بند', key: 'المعرّف الفريد', title: 'عنوان البند', body: 'نص البند', ack: 'اشتراط الإقرار', unset: 'غير محدد', yes: 'إقرار مطلوب', no: 'الإقرار غير مطلوب', remove: 'حذف البند' }
    : { heading: 'Terms & conditions clauses', add: 'Add clause', key: 'Unique key', title: 'Clause title', body: 'Clause text', ack: 'Acknowledgement requirement', unset: 'Not set', yes: 'Acknowledgement required', no: 'Acknowledgement not required', remove: 'Remove clause' };
  return (
    <section className="space-y-3 rounded-xl border border-slate-200 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-bold">{labels.heading}</h3>
        <button className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold" onClick={() => onChange([...value, { key: '', title: '', body: '' }])} type="button">{labels.add}</button>
      </div>
      {value.length === 0 && <p className="text-xs text-slate-500">{isArabic ? 'لا توجد بنود منظمة. يمكنك إضافة البنود عند الحاجة.' : 'No structured clauses yet. Add clauses when needed.'}</p>}
      {value.map((clause, index) => (
        <div className="space-y-3 rounded-lg bg-slate-50 p-3" key={index}>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-xs"><span>{labels.key}</span><input className="form-control" maxLength={64} onChange={(event) => onChange(value.map((item, i) => i === index ? { ...item, key: event.target.value } : item))} pattern="[A-Za-z0-9._-]+" required value={clause.key} /></label>
            <label className="space-y-1 text-xs"><span>{labels.title}</span><input className="form-control" maxLength={160} minLength={2} onChange={(event) => onChange(value.map((item, i) => i === index ? { ...item, title: event.target.value } : item))} required value={clause.title} /></label>
          </div>
          <label className="block space-y-1 text-xs"><span>{labels.body}</span><textarea className="form-control min-h-20" maxLength={5000} minLength={1} onChange={(event) => onChange(value.map((item, i) => i === index ? { ...item, body: event.target.value } : item))} required value={clause.body} /></label>
          <div className="flex flex-wrap items-end justify-between gap-2">
            <label className="min-w-0 flex-1 space-y-1 text-xs"><span>{labels.ack}</span><select className="form-control" onChange={(event) => onChange(value.map((item, i) => i === index ? { ...item, requiredAcknowledgement: event.target.value === '' ? undefined : event.target.value === 'true' } : item))} value={clause.requiredAcknowledgement === undefined ? '' : String(clause.requiredAcknowledgement)}><option value="">{labels.unset}</option><option value="true">{labels.yes}</option><option value="false">{labels.no}</option></select></label>
            <button className="rounded-lg border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700" onClick={() => onChange(value.filter((_, i) => i !== index))} type="button">{labels.remove}</button>
          </div>
        </div>
      ))}
    </section>
  );
}

function kindName(kind: PolicyKind, isArabic: boolean): string {
  return kinds.find((item) => item.value === kind)?.[isArabic ? 'ar' : 'en'] ?? kind;
}

function comparisonValue(value: unknown): string {
  if (value === undefined || value === null || value === '') return '—';
  return typeof value === 'string' ? value : JSON.stringify(value, null, 2);
}

function statusName(status: PolicyStatus, isArabic: boolean): string {
  if (status === 'DRAFT') return isArabic ? 'مسودة' : 'Draft';
  if (status === 'UNDER_REVIEW') return isArabic ? 'قيد المراجعة' : 'Under review';
  if (status === 'APPROVED') return isArabic ? 'معتمدة' : 'Approved';
  if (status === 'SCHEDULED') return isArabic ? 'مجدولة' : 'Scheduled';
  if (status === 'ACTIVE') return isArabic ? 'نشطة' : 'Active';
  if (status === 'SUSPENDED') return isArabic ? 'موقوفة' : 'Suspended';
  if (status === 'EXPIRED') return isArabic ? 'منتهية' : 'Expired';
  return isArabic ? 'مؤرشفة' : 'Archived';
}

export default function MembershipPoliciesPage({ isArabic }: { isArabic: boolean }) {
  const auth = useAuth();
  const [items, setItems] = useState<PolicyListItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selected, setSelected] = useState<PolicyResponse | null>(null);
  const [versions, setVersions] = useState<PolicyVersion[]>([]);
  const [compareVersionId, setCompareVersionId] = useState<string | null>(null);
  const [filterBranchId, setFilterBranchId] = useState('');
  const [scope, setScope] = useState<'organization' | 'branch'>('organization');
  const [createBranchId, setCreateBranchId] = useState(auth.branchId ?? auth.branches[0]?.id ?? '');
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [versionDraft, setVersionDraft] = useState<ContentDraft>(emptyContentDraft);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const listRequest = useRef(0);
  const loadError = useRef<string | null>(null);
  const detailRequest = useRef(0);

  const t = {
    title: isArabic ? 'سياسات العضوية' : 'Membership policies',
    description: isArabic ? 'إنشاء مسودات السياسات ومراجعة إصداراتها. لا تُطبّق هذه المسودات على البيع أو الحضور.' : 'Create policy drafts and review their versions. Drafts do not affect sales or check-in.',
    list: isArabic ? 'سجل السياسات' : 'Policy registry',
    create: isArabic ? 'إنشاء مسودة سياسة' : 'Create policy draft',
    detail: isArabic ? 'تفاصيل السياسة' : 'Policy details',
    version: isArabic ? 'إصدار جديد للمسودة' : 'New draft version',
    code: isArabic ? 'رمز السياسة' : 'Policy code',
    name: isArabic ? 'اسم السياسة' : 'Policy name',
    kind: isArabic ? 'نوع السياسة' : 'Policy type',
    titleField: isArabic ? 'عنوان محتوى الإصدار' : 'Version content title',
    summary: isArabic ? 'ملخص (اختياري)' : 'Summary (optional)',
    arabic: isArabic ? 'المحتوى العربي (اختياري)' : 'Arabic content (optional)',
    english: isArabic ? 'المحتوى الإنجليزي (اختياري)' : 'English content (optional)',
    scope: isArabic ? 'نطاق السياسة' : 'Policy scope',
    org: isArabic ? 'على مستوى المؤسسة' : 'Organization-wide',
    branch: isArabic ? 'فرع محدد' : 'Specific branch',
    branchFilter: isArabic ? 'تصفية حسب الفرع' : 'Filter by branch',
    allBranches: isArabic ? 'كل الفروع' : 'All branches',
    save: isArabic ? 'حفظ المسودة' : 'Save draft',
    saveVersion: isArabic ? 'حفظ الإصدار الجديد' : 'Save new version',
    currentVersion: isArabic ? 'الإصدار الحالي' : 'Current version',
    status: isArabic ? 'الحالة' : 'Status',
    scopeLabel: isArabic ? 'النطاق' : 'Scope',
    created: isArabic ? 'أنشئت في' : 'Created',
    empty: isArabic ? 'لا توجد سياسات في هذا النطاق.' : 'No policies in this scope.',
    select: isArabic ? 'اختر سياسة لعرض تفاصيلها.' : 'Select a policy to view its details.',
    draftOnly: isArabic ? 'هذه المرحلة تدير المسودات والإصدارات فقط.' : 'This slice manages drafts and versions only.',
    noBranch: isArabic ? 'لا يوجد فرع متاح لاختيار نطاق فرعي.' : 'No branch is available for branch-scoped policies.',
    noPermission: isArabic ? 'لا تملك صلاحية إدارة سياسات العضوية.' : 'You do not have permission to manage membership policies.',
  };

  // A quiet reload (LIVE-SYNC-01) refreshes the list only: the open policy's draft version is never replaced.
  const loadList = useCallback(async (quiet = false) => {
    if (!auth.hasPermission('membership.policy.manage')) { setLoading(false); return; }
    const request = quiet ? listRequest.current : ++listRequest.current;
    if (!quiet) {
      setLoading(true);
      setError(null);
    }
    try {
      const query = filterBranchId ? `?branchId=${encodeURIComponent(filterBranchId)}` : '';
      const result = await apiRequest<PolicyPage>(`/membership-policies${query}`);
      if (request !== listRequest.current) return;
      setItems(result.items);
      setSelectedId((current) => current && result.items.some((item) => item.id === current) ? current : result.items[0]?.id ?? null);
      if (quiet) clearLoadError(setError, loadError);
    } catch (e) {
      if (quiet) throw e;
      if (request === listRequest.current) setError(loadError.current = errorText(e, isArabic ? 'تعذر تحميل السياسات.' : 'Could not load policies.'));
    } finally {
      if (!quiet && request === listRequest.current) setLoading(false);
    }
  }, [auth.hasPermission, filterBranchId, isArabic]);

  useEffect(() => {
    void loadList();
    return () => { listRequest.current += 1; };
  }, [loadList]);

  useAutoRefresh(() => loadList(true), { enabled: !loading && !saving });

  useEffect(() => {
    const request = ++detailRequest.current;
    if (!selectedId) {
      setSelected(null);
      setVersions([]);
      setCompareVersionId(null);
      setDetailLoading(false);
      return () => { detailRequest.current += 1; };
    }
    setDetailLoading(true);
    setError(null);
    setSelected(null);
    Promise.all([
      apiRequest<PolicyResponse>(`/membership-policies/${selectedId}`),
      apiRequest<PolicyVersion[]>(`/membership-policies/${selectedId}/versions`),
    ])
      .then(([result, history]) => { if (request === detailRequest.current) { setSelected(result); setVersions(history); setCompareVersionId(history[1]?.id ?? null); setVersionDraft(contentDraftFromDefinition(result.current.definition)); } })
      .catch((e: unknown) => { if (request === detailRequest.current) setError(errorText(e, isArabic ? 'تعذر تحميل تفاصيل السياسة.' : 'Could not load policy details.')); })
      .finally(() => { if (request === detailRequest.current) setDetailLoading(false); });
    return () => { detailRequest.current += 1; };
  }, [selectedId, isArabic]);

  async function createPolicy(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (scope === 'branch' && !createBranchId) return;
    setSaving(true); setError(null); setNotice(null);
    try {
      const created = await apiRequest<PolicyResponse>('/membership-policies', {
        method: 'POST',
        body: {
          code: draft.code.trim().toUpperCase(),
          name: draft.name.trim(),
          kind: draft.kind,
          branchId: scope === 'branch' ? createBranchId : null,
          definition: definitionFromDraft(draft),
        },
      });
      setSelectedId(created.id);
      setDraft(emptyDraft());
      setNotice(isArabic ? 'تم إنشاء المسودة والإصدار الأول.' : 'Draft policy and version 1 created.');
      await loadList();
    } catch (e) {
      setError(errorText(e, isArabic ? 'تعذر إنشاء المسودة.' : 'Could not create the draft.'));
    } finally { setSaving(false); }
  }

  async function createVersion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || selected.status !== 'DRAFT') return;
    setSaving(true); setError(null); setNotice(null);
    try {
      const result = await apiRequest<PolicyResponse>(`/membership-policies/${selected.id}/versions`, {
        method: 'POST',
        body: {
          expectedCurrentVersion: selected.currentVersion,
          definition: definitionFromDraft({
            ...emptyDraft(),
            title: versionDraft.title,
            summary: versionDraft.summary,
            ar: versionDraft.ar,
            en: versionDraft.en,
            clauses: versionDraft.clauses,
          }),
        },
      });
      setSelected(result);
      setVersionDraft(contentDraftFromDefinition(result.current.definition));
      setNotice(isArabic ? 'تم إنشاء إصدار جديد دون تعديل الإصدار السابق.' : 'A new version was created; the previous version was preserved.');
      try { const history = await apiRequest<PolicyVersion[]>(`/membership-policies/${selected.id}/versions`); setVersions(history); setCompareVersionId(history[1]?.id ?? null); }
      catch (historyError) { setError(errorText(historyError, isArabic ? 'تم إنشاء الإصدار لكن تعذر تحديث سجل الإصدارات.' : 'Version created, but history could not be refreshed.')); }
      await loadList();
    } catch (e) {
      setError(errorText(e, isArabic ? 'تعذر إنشاء الإصدار.' : 'Could not create the version.'));
    } finally { setSaving(false); }
  }

  if (!auth.hasPermission('membership.policy.manage')) {
    return <NoPermission isArabic={isArabic} />;
  }

  return (
    <div className="space-y-6">
      <PageHeader icon="policies"
        eyebrow={isArabic ? 'العضويات' : 'MEMBERSHIPS'}
        title={t.title}
        description={t.description}
      />

      {error && <InlineAlert message={error} />}
      {notice && <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800" role="status">{notice}</p>}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
        <Panel>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-extrabold text-slate-900">{t.list}</h2>
            <label className="flex items-center gap-2 text-xs text-slate-500">
              <span>{t.branchFilter}</span>
              <select className="form-control min-h-10 w-auto py-2" onChange={(event) => setFilterBranchId(event.target.value)} value={filterBranchId}>
                <option value="">{t.allBranches}</option>
                {auth.branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
              </select>
            </label>
          </div>
          <div className="mt-4 space-y-2">
            {loading ? <LoadingState label={isArabic ? 'جارٍ تحميل السياسات…' : 'Loading policies…'} /> : items.length === 0 ? <EmptyState>{t.empty}</EmptyState> : items.map((item) => (
              <button
                aria-pressed={selectedId === item.id}
                className={`w-full rounded-xl border p-4 text-start transition ${selectedId === item.id ? 'border-slate-400 bg-slate-50' : 'border-slate-200 hover:bg-slate-50'}`}
                key={item.id}
                onClick={() => setSelectedId(item.id)}
                type="button"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-slate-900">{item.name}</span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">{statusName(item.status, isArabic)}</span>
                </div>
                <p className="mt-1 text-xs text-slate-500">{item.code} · {kindName(item.kind, isArabic)} · v{item.currentVersion}</p>
                <p className="mt-1 text-xs text-slate-400">{item.branchId ? auth.branches.find((branch) => branch.id === item.branchId)?.name ?? item.branchId : t.org}</p>
              </button>
            ))}
          </div>
        </Panel>

        <Panel>
          <h2 className="text-base font-extrabold text-slate-900">{t.detail}</h2>
          {detailLoading ? <div className="mt-4"><LoadingState label={isArabic ? 'جارٍ تحميل التفاصيل…' : 'Loading details…'} /></div> : selected ? (
            <div className="mt-4 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><p className="text-lg font-extrabold">{selected.name}</p><p className="mt-1 text-xs text-slate-500">{selected.code} · {kindName(selected.kind, isArabic)}</p></div>
                <span className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-700">{statusName(selected.status, isArabic)}</span>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">{t.currentVersion}</p><p className="mt-1 font-bold">v{selected.currentVersion}</p></div>
                <div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">{t.scopeLabel}</p><p className="mt-1 font-bold">{selected.branchId ? auth.branches.find((branch) => branch.id === selected.branchId)?.name ?? selected.branchId : t.org}</p></div>
                <div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">{t.created}</p><p className="mt-1 text-sm font-semibold">{new Date(selected.createdAt).toLocaleDateString(isArabic ? 'ar-EG' : 'en-US')}</p></div>
              </div>
              <div className="rounded-xl border border-slate-200 p-4">
                <p className="font-bold">{selected.current.definition.title}</p>
                {selected.current.definition.summary && <p className="mt-2 text-sm leading-6 text-slate-600">{selected.current.definition.summary}</p>}
                {selected.current.definition.localizedContent?.ar && <p className="mt-3 whitespace-pre-wrap text-sm leading-7" dir="rtl">{selected.current.definition.localizedContent.ar}</p>}
                {selected.current.definition.localizedContent?.en && <p className="mt-3 whitespace-pre-wrap text-sm leading-7" dir="ltr">{selected.current.definition.localizedContent.en}</p>}
                {selected.current.definition.clauses?.map((clause) => <div className="mt-3 rounded-lg bg-slate-50 p-3" key={clause.key}><div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">{clause.title}</p>{clause.requiredAcknowledgement !== undefined && <span className="rounded-full bg-white px-2 py-1 text-xs text-slate-600">{isArabic ? (clause.requiredAcknowledgement ? 'الإقرار مطلوب' : 'الإقرار غير مطلوب') : (clause.requiredAcknowledgement ? 'Acknowledgement required' : 'Acknowledgement not required')}</span>}</div><p className="mt-1 whitespace-pre-wrap text-sm leading-6">{clause.body}</p></div>)}
              </div>
              <section className="rounded-xl border border-slate-200 p-4">
                <h3 className="font-bold">{isArabic ? 'سجل الإصدارات' : 'Version history'}</h3>
                <ol className="mt-3 space-y-2">
                  {versions.map((version) => (
                    <li className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm" key={version.id}>
                      <span className="font-semibold">v{version.version} · {version.definition.title}</span>
                      <span className="text-xs text-slate-500">{new Date(version.createdAt).toLocaleDateString(isArabic ? 'ar-EG' : 'en-US')}{version.version === selected.currentVersion ? (isArabic ? ' · الحالي' : ' · Current') : ''}</span>
                    </li>
                  ))}
                </ol>
              </section>
              {versions.length > 1 && (
                <section className="rounded-xl border border-slate-200 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h3 className="font-bold">{isArabic ? 'مقارنة الإصدارات' : 'Compare versions'}</h3>
                    <label className="flex items-center gap-2 text-xs text-slate-500">
                      <span>{isArabic ? 'قارن الإصدار الحالي مع' : 'Compare current with'}</span>
                      <select className="form-control min-h-10 w-auto py-2" onChange={(event) => setCompareVersionId(event.target.value)} value={compareVersionId ?? ''}>
                        {versions.filter((version) => version.version !== selected.currentVersion).map((version) => <option key={version.id} value={version.id}>v{version.version}</option>)}
                      </select>
                    </label>
                  </div>
                  {(() => {
                    const previous = versions.find((version) => version.id === compareVersionId);
                    if (!previous) return <p className="mt-3 text-sm text-slate-500">{isArabic ? 'اختر إصداراً سابقاً للمقارنة.' : 'Choose a previous version to compare.'}</p>;
                    const rows = [
                      { key: 'title', label: isArabic ? 'العنوان' : 'Title', before: previous.definition.title, after: selected.current.definition.title },
                      { key: 'summary', label: isArabic ? 'الملخص' : 'Summary', before: previous.definition.summary, after: selected.current.definition.summary },
                      { key: 'ar', label: isArabic ? 'المحتوى العربي' : 'Arabic content', before: previous.definition.localizedContent?.ar, after: selected.current.definition.localizedContent?.ar },
                      { key: 'en', label: isArabic ? 'المحتوى الإنجليزي' : 'English content', before: previous.definition.localizedContent?.en, after: selected.current.definition.localizedContent?.en },
                      { key: 'clauses', label: isArabic ? 'البنود' : 'Clauses', before: previous.definition.clauses, after: selected.current.definition.clauses },
                      { key: 'tags', label: isArabic ? 'الوسوم' : 'Tags', before: previous.definition.tags, after: selected.current.definition.tags },
                    ].filter((item) => JSON.stringify(item.before ?? null) !== JSON.stringify(item.after ?? null));
                    return rows.length ? (
                      <div className="mt-4 space-y-3">
                        <p className="text-xs text-slate-500">{isArabic ? 'التغييرات بين الإصدارين' : 'Changes between the selected and current versions'}</p>
                        {rows.map((item) => (
                          <div className="grid gap-2 rounded-lg bg-slate-50 p-3 md:grid-cols-2" key={item.key}>
                            <p className="text-sm font-bold md:col-span-2">{item.label}</p>
                            <div><p className="text-xs font-semibold text-slate-500">{isArabic ? 'السابق' : 'Previous'}</p><pre className="mt-1 whitespace-pre-wrap break-words text-xs leading-5 text-slate-600">{comparisonValue(item.before)}</pre></div>
                            <div><p className="text-xs font-semibold text-slate-500">{isArabic ? 'الحالي' : 'Current'}</p><pre className="mt-1 whitespace-pre-wrap break-words text-xs leading-5 text-slate-800">{comparisonValue(item.after)}</pre></div>
                          </div>
                        ))}
                      </div>
                    ) : <p className="mt-3 text-sm text-slate-500">{isArabic ? 'لا توجد اختلافات في محتوى الإصدارين.' : 'No content differences between these versions.'}</p>;
                  })()}
                </section>
              )}
              {selected.status === 'DRAFT' && (
                <form className="space-y-3 border-t border-slate-100 pt-4" onSubmit={(event) => void createVersion(event)}>
                  <div className="flex items-center gap-2"><FilePlus className="h-4 w-4 text-slate-500" /><h3 className="font-bold">{t.version}</h3></div>
                  <label className="block space-y-1 text-sm"><span>{t.titleField}</span><input className="form-control" maxLength={160} minLength={2} onChange={(event) => setVersionDraft((current) => ({ ...current, title: event.target.value }))} required value={versionDraft.title} /></label>
                  <label className="block space-y-1 text-sm"><span>{t.summary}</span><textarea className="form-control min-h-20" maxLength={1000} onChange={(event) => setVersionDraft((current) => ({ ...current, summary: event.target.value }))} value={versionDraft.summary} /></label>
                  <label className="block space-y-1 text-sm"><span>{t.arabic}</span><textarea className="form-control min-h-24" dir="rtl" maxLength={10000} onChange={(event) => setVersionDraft((current) => ({ ...current, ar: event.target.value }))} value={versionDraft.ar} /></label>
                  <label className="block space-y-1 text-sm"><span>{t.english}</span><textarea className="form-control min-h-24" dir="ltr" maxLength={10000} onChange={(event) => setVersionDraft((current) => ({ ...current, en: event.target.value }))} value={versionDraft.en} /></label>
                  {selected.kind === 'TERMS_AND_CONDITIONS' && <div className="md:col-span-2"><ClauseEditor isArabic={isArabic} onChange={(clauses) => setVersionDraft((current) => ({ ...current, clauses }))} value={versionDraft.clauses} /></div>}
                  <button className="primary-button" disabled={saving}><Save className="h-4 w-4" />{saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : t.saveVersion}</button>
                </form>
              )}
            </div>
          ) : <div className="mt-4"><EmptyState icon={<ShieldCheck className="h-6 w-6" />}>{t.select}</EmptyState></div>}
        </Panel>
      </div>

      <Panel>
        <div className="flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-slate-500" /><h2 className="text-base font-extrabold">{t.create}</h2></div>
        <p className="mt-2 text-xs leading-6 text-slate-500">{t.draftOnly}</p>
        <form className="mt-4 grid gap-4 md:grid-cols-2" onSubmit={(event) => void createPolicy(event)}>
          <label className="space-y-1 text-sm"><span>{t.code}</span><input className="form-control" maxLength={64} minLength={2} onChange={(event) => setDraft((current) => ({ ...current, code: event.target.value.toUpperCase() }))} pattern="[A-Z0-9][A-Z0-9._-]{1,63}" required value={draft.code} /></label>
          <label className="space-y-1 text-sm"><span>{t.name}</span><input className="form-control" maxLength={120} minLength={2} onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))} required value={draft.name} /></label>
          <label className="space-y-1 text-sm"><span>{t.kind}</span><select className="form-control" onChange={(event) => { const kind = event.target.value as PolicyKind; setDraft((current) => ({ ...current, kind, clauses: kind === 'TERMS_AND_CONDITIONS' ? current.clauses : [] })); }} value={draft.kind}>{kinds.map((kind) => <option key={kind.value} value={kind.value}>{isArabic ? kind.ar : kind.en}</option>)}</select></label>
          <label className="space-y-1 text-sm"><span>{t.scope}</span><select className="form-control" onChange={(event) => setScope(event.target.value as 'organization' | 'branch')} value={scope}><option value="organization">{t.org}</option><option value="branch">{t.branch}</option></select></label>
          {scope === 'branch' && (
            <label className="space-y-1 text-sm md:col-span-2"><span>{isArabic ? 'الفرع' : 'Branch'}</span><select className="form-control" onChange={(event) => setCreateBranchId(event.target.value)} value={createBranchId}>{auth.branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.code} — {branch.name}</option>)}</select></label>
          )}
          <label className="space-y-1 text-sm md:col-span-2"><span>{t.titleField}</span><input className="form-control" maxLength={160} minLength={2} onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value }))} required value={draft.title} /></label>
          <label className="space-y-1 text-sm md:col-span-2"><span>{t.summary}</span><textarea className="form-control min-h-20" maxLength={1000} onChange={(event) => setDraft((current) => ({ ...current, summary: event.target.value }))} value={draft.summary} /></label>
          <label className="space-y-1 text-sm"><span>{t.arabic}</span><textarea className="form-control min-h-24" dir="rtl" maxLength={10000} onChange={(event) => setDraft((current) => ({ ...current, ar: event.target.value }))} value={draft.ar} /></label>
          <label className="space-y-1 text-sm"><span>{t.english}</span><textarea className="form-control min-h-24" dir="ltr" maxLength={10000} onChange={(event) => setDraft((current) => ({ ...current, en: event.target.value }))} value={draft.en} /></label>
          {draft.kind === 'TERMS_AND_CONDITIONS' && <div className="md:col-span-2"><ClauseEditor isArabic={isArabic} onChange={(clauses) => setDraft((current) => ({ ...current, clauses }))} value={draft.clauses} /></div>}
          <div className="md:col-span-2"><button className="primary-button" disabled={saving || (scope === 'branch' && (!createBranchId || auth.branches.length === 0))} type="submit"><FilePlus className="h-4 w-4" />{saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : t.save}</button>{scope === 'branch' && auth.branches.length === 0 && <p className="mt-2 text-xs text-amber-700">{t.noBranch}</p>}</div>
        </form>
      </Panel>
    </div>
  );
}
