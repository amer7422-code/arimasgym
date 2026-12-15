import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Archive, CheckCheck, Copy, Library, LoaderCircle, Pencil, Plus, RotateCcw, Search, X } from 'lucide-react';
import { ApiError, apiRequest } from '../../api/client';
import { EmptyState, InlineAlert, LoadingState, PageHeader } from '../../shared/ui/Primitives';
import { formatDate, formatNumber } from '../../shared/formatters';
import {
  CATEGORY_LABELS,
  draftProblems,
  MEDIA_LABELS,
  placeholdersIn,
  renderPreview,
  type MediaType,
  type Placeholder,
  type TemplateCategory,
  type WhatsappTemplate,
} from './whatsappTypes';

type Props = { isArabic: boolean };

type Draft = {
  id: string | null;
  name: string;
  category: TemplateCategory;
  body: string;
  providerTemplateName: string;
  language: string;
  mediaType: MediaType;
  headerVariable: string;
  bodyVariables: string;
};

const MAX_BODY = 1024;
const emptyDraft: Draft = { id: null, name: '', category: 'GENERAL', body: '', providerTemplateName: '', language: 'ar', mediaType: 'NONE', headerVariable: '', bodyVariables: '' };
const CATEGORIES = Object.keys(CATEGORY_LABELS) as TemplateCategory[];
const MEDIA_TYPES = Object.keys(MEDIA_LABELS) as MediaType[];

function messageFor(error: unknown, fallback: string): string {
  if (error instanceof ApiError) return error.message;
  return error instanceof Error ? error.message : fallback;
}

function splitList(value: string): string[] {
  return value.split(',').map((item) => item.trim()).filter((item) => item.length > 0);
}

function draftFrom(template: WhatsappTemplate): Draft {
  return {
    id: template.id,
    name: template.name,
    category: template.category,
    body: template.body,
    providerTemplateName: template.providerTemplateName ?? '',
    language: template.language,
    mediaType: template.mediaType,
    headerVariable: template.headerVariables[0] ?? '',
    bodyVariables: template.bodyVariables.join(', '),
  };
}

// WA-001 phase 1: the WhatsApp template library. Building and previewing templates only; nothing is sent.
export default function WhatsappTemplatesPage({ isArabic }: Props) {
  const locale = isArabic ? 'ar-EG' : 'en-GB';
  const [templates, setTemplates] = useState<WhatsappTemplate[]>([]);
  const [total, setTotal] = useState(0);
  const [placeholders, setPlaceholders] = useState<Placeholder[]>([]);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [includeArchived, setIncludeArchived] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const requestVersion = useRef(0);

  const t = {
    eyebrow: isArabic ? 'التسويق' : 'Marketing',
    title: isArabic ? 'قوالب واتساب' : 'WhatsApp templates',
    description: isArabic
      ? 'أنشئ نصوص الرسائل وأدرج المتغيرات واربطها بالقالب المعتمد لدى المزوّد. لا يُرسل أي شيء من هذه الشاشة بعد.'
      : 'Write message texts, insert placeholders and map them to the provider-approved template. Nothing is sent from here yet.',
    newTemplate: isArabic ? 'قالب جديد' : 'New template',
    loadDefaults: isArabic ? 'تحميل القوالب الافتراضية' : 'Load default templates',
    search: isArabic ? 'بحث في القوالب' : 'Search templates',
    showArchived: isArabic ? 'إظهار المؤرشفة' : 'Show archived',
    count: (n: number) => (isArabic ? `${formatNumber(n, locale)} قالب في المكتبة` : `${formatNumber(n, locale)} templates in the library`),
    empty: isArabic ? 'لا توجد قوالب بعد. ابدأ بقالب جديد أو حمّل القوالب الافتراضية.' : 'No templates yet. Start a new one or load the defaults.',
    loading: isArabic ? 'جارٍ تحميل القوالب…' : 'Loading templates…',
    name: isArabic ? 'اسم القالب' : 'Template name',
    namePlaceholder: isArabic ? 'مثال: رسالة ترحيبية' : 'e.g. Welcome message',
    category: isArabic ? 'نوع القالب' : 'Category',
    insert: isArabic ? 'إدراج متغير' : 'Insert placeholder',
    content: isArabic ? 'محتوى الرسالة' : 'Message',
    contentPlaceholder: isArabic ? 'اكتب رسالتك هنا' : 'Type your message here',
    chars: (n: number) => (isArabic ? `${formatNumber(n, locale)} / ${formatNumber(MAX_BODY, locale)} حرف` : `${formatNumber(n, locale)} / ${formatNumber(MAX_BODY, locale)} characters`),
    mapping: isArabic ? 'ربط القالب المعتمد لدى المزوّد (اختياري)' : 'Provider-approved template mapping (optional)',
    mappingHelp: isArabic
      ? 'املأ هذه الحقول بعد اعتماد القالب في واتساب. يجب أن تطابق متغيرات النص بالترتيب ما سُجّل لدى المزوّد.'
      : 'Fill these after the template is approved on WhatsApp. Body variables must match the provider order.',
    providerName: isArabic ? 'اسم القالب المعتمد' : 'Approved template name',
    language: isArabic ? 'اللغة' : 'Language',
    media: isArabic ? 'نوع الوسائط' : 'Media type',
    header: isArabic ? 'متغير الرأس' : 'Header variable',
    none: isArabic ? 'بدون' : 'None',
    bodyVars: isArabic ? 'متغيرات النص بترتيب المزوّد' : 'Body variables in provider order',
    preview: isArabic ? 'معاينة' : 'Preview',
    previewEmpty: isArabic ? 'ستظهر رسالتك هنا أثناء الكتابة.' : 'Your message appears here as you type.',
    save: isArabic ? 'حفظ القالب' : 'Save template',
    cancel: isArabic ? 'إلغاء' : 'Cancel',
    edit: isArabic ? 'تعديل' : 'Edit',
    duplicate: isArabic ? 'نسخ' : 'Duplicate',
    archive: isArabic ? 'أرشفة' : 'Archive',
    restore: isArabic ? 'استعادة' : 'Restore',
    archived: isArabic ? 'مؤرشف' : 'Archived',
    builtIn: isArabic ? 'افتراضي' : 'Built-in',
    updated: isArabic ? 'آخر تحديث' : 'Updated',
    saved: isArabic ? 'تم حفظ القالب.' : 'Template saved.',
    defaultsLoaded: (n: number) => (isArabic ? (n > 0 ? `أُضيف ${formatNumber(n, locale)} قالب افتراضي.` : 'القوالب الافتراضية موجودة بالفعل.') : (n > 0 ? `Added ${n} default templates.` : 'The default templates are already loaded.')),
    loadError: isArabic ? 'تعذر تحميل القوالب.' : 'Could not load templates.',
    saveError: isArabic ? 'تعذر حفظ القالب.' : 'Could not save the template.',
  };

  const load = useCallback(async () => {
    const version = ++requestVersion.current;
    setLoading(true);
    setListError(null);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (includeArchived) params.set('includeArchived', 'true');
      const query = params.toString();
      const [list, keys] = await Promise.all([
        apiRequest<{ items: WhatsappTemplate[]; total: number }>(`/whatsapp/templates${query ? `?${query}` : ''}`),
        placeholders.length > 0 ? Promise.resolve(placeholders) : apiRequest<Placeholder[]>('/whatsapp/templates/placeholders'),
      ]);
      if (version !== requestVersion.current) return;
      setTemplates(list.items);
      setTotal(list.total);
      setPlaceholders(keys);
    } catch (error) {
      if (version === requestVersion.current) setListError(messageFor(error, t.loadError));
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
    // Placeholders are fetched once and only read here; the texts depend on the language alone.
  }, [search, includeArchived]);

  useEffect(() => {
    void load();
  }, [load]);

  const allowed = useMemo(() => (draft ? placeholders.filter((p) => p.categories.includes(draft.category)) : []), [draft, placeholders]);
  const problems = useMemo(
    () => (draft ? draftProblems({ category: draft.category, body: draft.body, providerTemplateName: draft.providerTemplateName, bodyVariables: splitList(draft.bodyVariables) }, placeholders, isArabic) : []),
    [draft, placeholders, isArabic],
  );

  function insertPlaceholder(key: string) {
    if (!draft) return;
    const token = `{${key}}`;
    const area = bodyRef.current;
    const start = area?.selectionStart ?? draft.body.length;
    const end = area?.selectionEnd ?? draft.body.length;
    const body = `${draft.body.slice(0, start)}${token}${draft.body.slice(end)}`.slice(0, MAX_BODY);
    setDraft({ ...draft, body });
    requestAnimationFrame(() => {
      area?.focus();
      area?.setSelectionRange(start + token.length, start + token.length);
    });
  }

  function fillBodyVariablesFromText() {
    if (!draft) return;
    setDraft({ ...draft, bodyVariables: placeholdersIn(draft.body).join(', ') });
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!draft || saving) return;
    setSaving(true);
    setFormError(null);
    const payload = {
      name: draft.name,
      category: draft.category,
      body: draft.body,
      providerTemplateName: draft.providerTemplateName.trim() || null,
      language: draft.language,
      mediaType: draft.mediaType,
      headerVariables: draft.headerVariable ? [draft.headerVariable] : [],
      bodyVariables: splitList(draft.bodyVariables),
    };
    try {
      if (draft.id) await apiRequest(`/whatsapp/templates/${draft.id}`, { method: 'PATCH', body: payload });
      else await apiRequest('/whatsapp/templates', { method: 'POST', body: payload });
      setDraft(null);
      setNotice(t.saved);
      await load();
    } catch (error) {
      setFormError(messageFor(error, t.saveError));
    } finally {
      setSaving(false);
    }
  }

  async function act(id: string, action: 'duplicate' | 'archive' | 'restore') {
    setBusyId(id);
    setListError(null);
    try {
      await apiRequest(`/whatsapp/templates/${id}/${action}`, { method: 'POST' });
      await load();
    } catch (error) {
      setListError(messageFor(error, t.saveError));
    } finally {
      setBusyId(null);
    }
  }

  async function loadDefaults() {
    setBusyId('defaults');
    setListError(null);
    try {
      const result = await apiRequest<{ created: number; total: number }>('/whatsapp/templates/defaults', { method: 'POST' });
      setNotice(t.defaultsLoaded(result.created));
      await load();
    } catch (error) {
      setListError(messageFor(error, t.loadError));
    } finally {
      setBusyId(null);
    }
  }

  const previewText = draft ? renderPreview(draft.body, placeholders) : '';
  const previewTime = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' }).format(new Date());

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t.eyebrow}
        title={t.title}
        description={t.description}
        actions={
          <>
            <button className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50" disabled={busyId === 'defaults'} onClick={() => void loadDefaults()} type="button">
              {busyId === 'defaults' ? <LoaderCircle aria-hidden="true" className="me-1 inline h-4 w-4 animate-spin" /> : <Library aria-hidden="true" className="me-1 inline h-4 w-4" />}
              {t.loadDefaults}
            </button>
            <button className="primary-button" onClick={() => { setDraft({ ...emptyDraft }); setFormError(null); setNotice(null); }} type="button">
              <Plus aria-hidden="true" className="me-1 inline h-4 w-4" />{t.newTemplate}
            </button>
          </>
        }
      />

      {notice && <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800" role="status">{notice}</p>}

      {draft && (
        <form className="grid gap-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]" onSubmit={(event) => void save(event)}>
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block space-y-2 text-sm font-semibold text-slate-700">
                <span>{t.name}</span>
                <input className="form-control" maxLength={80} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder={t.namePlaceholder} required value={draft.name} />
              </label>
              <label className="block space-y-2 text-sm font-semibold text-slate-700">
                <span>{t.category}</span>
                <select className="form-control" onChange={(e) => setDraft({ ...draft, category: e.target.value as TemplateCategory })} value={draft.category}>
                  {CATEGORIES.map((c) => <option key={c} value={c}>{isArabic ? CATEGORY_LABELS[c].ar : CATEGORY_LABELS[c].en}</option>)}
                </select>
              </label>
            </div>

            <div className="space-y-2">
              <p className="text-sm font-semibold text-slate-700">{t.insert}</p>
              <div className="flex flex-wrap gap-2">
                {allowed.map((p) => (
                  <button className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800" key={p.key} onClick={() => insertPlaceholder(p.key)} title={`{${p.key}}`} type="button">
                    {isArabic ? p.labelAr : p.labelEn}
                  </button>
                ))}
              </div>
            </div>

            <label className="block space-y-2 text-sm font-semibold text-slate-700">
              <span>{t.content}</span>
              <textarea className="form-control min-h-40" maxLength={MAX_BODY} onChange={(e) => setDraft({ ...draft, body: e.target.value })} placeholder={t.contentPlaceholder} ref={bodyRef} required value={draft.body} />
              <span className="block text-end text-xs font-normal text-slate-500" aria-live="polite">{t.chars([...draft.body].length)}</span>
            </label>

            <fieldset className="space-y-3 rounded-2xl border border-slate-200 p-4">
              <legend className="px-1 text-sm font-bold text-slate-800">{t.mapping}</legend>
              <p className="text-xs text-slate-500">{t.mappingHelp}</p>
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="block space-y-1 text-xs font-semibold text-slate-700 sm:col-span-2">
                  <span>{t.providerName}</span>
                  <input className="form-control" dir="ltr" onChange={(e) => setDraft({ ...draft, providerTemplateName: e.target.value })} placeholder="membership_welcome" value={draft.providerTemplateName} />
                </label>
                <label className="block space-y-1 text-xs font-semibold text-slate-700">
                  <span>{t.language}</span>
                  <input className="form-control" dir="ltr" onChange={(e) => setDraft({ ...draft, language: e.target.value })} placeholder="ar" value={draft.language} />
                </label>
                <label className="block space-y-1 text-xs font-semibold text-slate-700">
                  <span>{t.media}</span>
                  <select className="form-control" onChange={(e) => setDraft({ ...draft, mediaType: e.target.value as MediaType })} value={draft.mediaType}>
                    {MEDIA_TYPES.map((m) => <option key={m} value={m}>{isArabic ? MEDIA_LABELS[m].ar : MEDIA_LABELS[m].en}</option>)}
                  </select>
                </label>
                <label className="block space-y-1 text-xs font-semibold text-slate-700">
                  <span>{t.header}</span>
                  <select className="form-control" onChange={(e) => setDraft({ ...draft, headerVariable: e.target.value })} value={draft.headerVariable}>
                    <option value="">{t.none}</option>
                    {allowed.map((p) => <option key={p.key} value={p.key}>{p.key}</option>)}
                  </select>
                </label>
                <label className="block space-y-1 text-xs font-semibold text-slate-700">
                  <span>{t.bodyVars}</span>
                  <input className="form-control" dir="ltr" onChange={(e) => setDraft({ ...draft, bodyVariables: e.target.value })} onFocus={() => { if (!draft.bodyVariables.trim()) fillBodyVariablesFromText(); }} placeholder="name, package, end_date" value={draft.bodyVariables} />
                </label>
              </div>
            </fieldset>

            {problems.length > 0 && (
              <ul className="space-y-1 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900" aria-live="polite">
                {problems.map((p) => <li key={p}>{p}</li>)}
              </ul>
            )}
            {formError && <InlineAlert message={formError} />}

            <div className="flex flex-wrap gap-2">
              <button className="primary-button disabled:opacity-50" disabled={saving || problems.length > 0} type="submit">
                {saving && <LoaderCircle aria-hidden="true" className="me-1 inline h-4 w-4 animate-spin" />}{t.save}
              </button>
              <button className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700" onClick={() => setDraft(null)} type="button">
                <X aria-hidden="true" className="me-1 inline h-4 w-4" />{t.cancel}
              </button>
            </div>
          </div>

          <aside aria-label={t.preview} className="rounded-2xl bg-[#e5ddd5] p-4">
            <p className="mb-3 text-xs font-bold text-slate-600">{t.preview}</p>
            <div className="ms-auto max-w-[85%] rounded-2xl rounded-se-sm bg-[#d9fdd3] p-3 text-sm text-slate-900 shadow-sm">
              <p className="whitespace-pre-wrap break-words" data-testid="whatsapp-preview">{previewText || <span className="text-slate-500">{t.previewEmpty}</span>}</p>
              <p className="mt-1 flex items-center justify-end gap-1 text-[11px] text-slate-500">
                <span dir="ltr">{previewTime}</span>
                <CheckCheck aria-hidden="true" className="h-3.5 w-3.5 text-sky-500" />
              </p>
            </div>
          </aside>
        </form>
      )}

      <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm font-bold text-slate-700">{t.count(total)}</p>
          <div className="flex flex-wrap items-center gap-3">
            <label className="relative block">
              <span className="sr-only">{t.search}</span>
              <Search aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input className="form-control ps-9" onChange={(e) => setSearch(e.target.value)} placeholder={t.search} type="search" value={search} />
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-600">
              <input checked={includeArchived} onChange={(e) => setIncludeArchived(e.target.checked)} type="checkbox" />
              {t.showArchived}
            </label>
          </div>
        </div>

        {listError && <InlineAlert message={listError} />}
        {loading ? (
          <LoadingState label={t.loading} />
        ) : templates.length === 0 ? (
          <EmptyState>{t.empty}</EmptyState>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {templates.map((template, index) => (
              <li className={`flex flex-col gap-3 rounded-2xl border p-4 ${template.archivedAt ? 'border-slate-200 bg-slate-50 opacity-75' : 'border-slate-200 bg-white'}`} key={template.id}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-extrabold text-slate-900">{template.name}</p>
                    <p className="mt-1 flex flex-wrap gap-1 text-xs">
                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-800">{isArabic ? CATEGORY_LABELS[template.category].ar : CATEGORY_LABELS[template.category].en}</span>
                      {template.defaultKey && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">{t.builtIn}</span>}
                      {template.archivedAt && <span className="rounded-full bg-slate-200 px-2 py-0.5 text-slate-700">{t.archived}</span>}
                      {template.providerTemplateName && <span className="rounded-full bg-sky-50 px-2 py-0.5 text-sky-800" dir="ltr">{template.providerTemplateName}</span>}
                    </p>
                  </div>
                  <span className="shrink-0 text-xs font-bold text-slate-400">#{formatNumber(index + 1, locale)}</span>
                </div>
                <p className="line-clamp-3 whitespace-pre-wrap text-sm text-slate-600">{template.body}</p>
                <div className="mt-auto flex items-center justify-between gap-2 text-xs text-slate-500">
                  <span>{t.updated}: {formatDate(template.updatedAt, locale)}</span>
                  <span className="flex gap-1">
                    {!template.archivedAt && (
                      <button aria-label={`${t.edit} ${template.name}`} className="icon-button" onClick={() => { setDraft(draftFrom(template)); setFormError(null); setNotice(null); window.scrollTo({ top: 0, behavior: 'smooth' }); }} title={t.edit} type="button"><Pencil className="h-4 w-4" /></button>
                    )}
                    <button aria-label={`${t.duplicate} ${template.name}`} className="icon-button" disabled={busyId === template.id} onClick={() => void act(template.id, 'duplicate')} title={t.duplicate} type="button"><Copy className="h-4 w-4" /></button>
                    {template.archivedAt ? (
                      <button aria-label={`${t.restore} ${template.name}`} className="icon-button" disabled={busyId === template.id} onClick={() => void act(template.id, 'restore')} title={t.restore} type="button"><RotateCcw className="h-4 w-4" /></button>
                    ) : (
                      <button aria-label={`${t.archive} ${template.name}`} className="icon-button text-rose-600" disabled={busyId === template.id} onClick={() => void act(template.id, 'archive')} title={t.archive} type="button"><Archive className="h-4 w-4" /></button>
                    )}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
