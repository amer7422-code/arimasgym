import { useEffect, useRef, useState } from 'react';
import { LoaderCircle, Search, SlidersHorizontal, UserRound, X } from 'lucide-react';
import { apiRequest } from '../../api/client';

type MemberSearchResult = {
  id: string;
  memberNo: number;
  fullName: string;
  phone: string | null;
  status: 'ACTIVE' | 'INACTIVE' | 'BLOCKED';
};
type MemberSearchResponse = { items: MemberSearchResult[]; total: number };

type Props = { isArabic: boolean; branchId: string | null };

export default function DashboardGlobalSearch({ isArabic, branchId }: Props) {
  const [enabled, setEnabled] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<MemberSearchResult[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [open, setOpen] = useState(false);
  const requestVersion = useRef(0);
  const blurTimer = useRef<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLElement>(null);

  useEffect(() => () => {
    if (blurTimer.current !== null) window.clearTimeout(blurTimer.current);
  }, []);

  useEffect(() => {
    if (!settingsOpen) return;
    function handlePointerDown(event: PointerEvent) {
      if (event.target instanceof Node && !containerRef.current?.contains(event.target)) setSettingsOpen(false);
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setSettingsOpen(false);
    }
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [settingsOpen]);

  useEffect(() => {
    const normalized = query.trim();
    const version = ++requestVersion.current;
    if (!enabled || !branchId || !normalized) {
      setResults([]);
      setTotal(0);
      setLoading(false);
      setError(false);
      return;
    }

    setLoading(true);
    setError(false);
    const timeout = window.setTimeout(() => {
      const params = new URLSearchParams({ branchId, page: '1', pageSize: '6', q: normalized });
      void apiRequest<MemberSearchResponse>(`/members?${params.toString()}`)
        .then((response) => {
          if (requestVersion.current !== version) return;
          setResults(response.items ?? []);
          setTotal(response.total ?? 0);
        })
        .catch(() => {
          if (requestVersion.current !== version) return;
          setResults([]);
          setTotal(0);
          setError(true);
        })
        .finally(() => {
          if (requestVersion.current === version) setLoading(false);
        });
    }, 180);

    return () => {
      window.clearTimeout(timeout);
      if (requestVersion.current === version) requestVersion.current += 1;
    };
  }, [branchId, enabled, query]);

  function clearSearch() {
    setQuery('');
    setResults([]);
    setTotal(0);
    setError(false);
    setOpen(false);
    inputRef.current?.focus();
  }

  function toggleSearch() {
    setEnabled((current) => !current);
    setQuery('');
    setResults([]);
    setTotal(0);
    setError(false);
    setOpen(false);
    setSettingsOpen(false);
  }

  function openMember(memberId: string) {
    setOpen(false);
    window.location.hash = `#/members/${encodeURIComponent(memberId)}`;
  }

  const labels = {
    placeholder: isArabic ? 'ابحث عن عضو بالاسم أو الهاتف أو رقم العضوية…' : 'Search members by name, phone or member number…',
    title: isArabic ? 'بحث سريع' : 'Quick search',
    settings: isArabic ? 'إعدادات البحث' : 'Search settings',
    allMethods: isArabic ? 'تفعيل جميع طرق البحث' : 'Enable all search methods',
    methodsDescription: isArabic ? 'الاسم، رقم الهاتف، ورقم العضوية' : 'Name, phone number and member number',
    enabled: isArabic ? 'مفعّل' : 'Enabled',
    disabled: isArabic ? 'متوقف' : 'Off',
    loading: isArabic ? 'جارٍ البحث…' : 'Searching…',
    noResults: isArabic ? 'لا توجد نتائج مطابقة.' : 'No matching members.',
    failed: isArabic ? 'تعذر تنفيذ البحث. حاول مرة أخرى.' : 'Search failed. Try again.',
    count: isArabic ? 'نتيجة' : 'results',
    memberNo: isArabic ? 'عضوية' : 'Member',
    inactive: isArabic ? 'غير نشط' : 'Inactive',
    blocked: isArabic ? 'محظور' : 'Blocked',
    active: isArabic ? 'نشط' : 'Active',
  };

  return (
    <section ref={containerRef} aria-label={labels.title} className="relative z-20 mx-auto w-full max-w-3xl">
      <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm transition focus-within:border-indigo-300 focus-within:shadow-md">
        <Search aria-hidden="true" className="ms-2 h-5 w-5 shrink-0 text-slate-400" />
        <input
          ref={inputRef}
          aria-label={labels.placeholder}
          autoComplete="off"
          className="min-w-0 flex-1 bg-transparent px-1 py-2.5 text-base font-medium text-slate-900 outline-none placeholder:text-slate-400"
          disabled={!enabled || !branchId}
          onBlur={() => {
            if (blurTimer.current !== null) window.clearTimeout(blurTimer.current);
            blurTimer.current = window.setTimeout(() => { setOpen(false); blurTimer.current = null; }, 120);
          }}
          onChange={(event) => { setQuery(event.target.value); setOpen(true); }}
          onFocus={() => {
            if (blurTimer.current !== null) { window.clearTimeout(blurTimer.current); blurTimer.current = null; }
            if (query.trim()) setOpen(true);
          }}
          onKeyDown={(event) => { if (event.key === 'Escape') { setOpen(false); inputRef.current?.blur(); } }}
          placeholder={labels.placeholder}
          value={query}
        />
        {loading && <LoaderCircle aria-label={labels.loading} className="h-4 w-4 shrink-0 animate-spin text-indigo-500" />}
        {query && <button aria-label={isArabic ? 'مسح البحث' : 'Clear search'} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100" onClick={clearSearch} type="button"><X className="h-4 w-4" /></button>}
        <span className="mx-1 h-7 w-px bg-slate-200" />
        <button
          aria-controls="dashboard-search-settings"
          aria-expanded={settingsOpen}
          aria-label={labels.settings}
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition ${settingsOpen ? 'bg-indigo-100 text-indigo-700' : 'bg-slate-50 text-slate-500 hover:bg-indigo-50 hover:text-indigo-700'}`}
          onClick={() => { setSettingsOpen((current) => !current); setOpen(false); }}
          type="button"
        >
          <SlidersHorizontal className="h-5 w-5" />
        </button>
      </div>

      {settingsOpen && (
        <div id="dashboard-search-settings" className="absolute end-0 top-full z-30 mt-2 w-[min(20rem,calc(100vw-2rem))] rounded-2xl border border-slate-200 bg-white p-4 shadow-xl" role="dialog" aria-label={labels.settings}>
          <div className="mb-3 flex items-center justify-between gap-3">
            <h3 className="text-sm font-bold text-slate-900">{labels.settings}</h3>
            <button aria-label={isArabic ? 'إغلاق إعدادات البحث' : 'Close search settings'} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100" onClick={() => setSettingsOpen(false)} type="button"><X className="h-4 w-4" /></button>
          </div>
          <button
            aria-checked={enabled}
            className="flex w-full items-center justify-between gap-4 rounded-xl bg-slate-50 p-3 text-start transition hover:bg-slate-100"
            onClick={toggleSearch}
            role="switch"
            type="button"
          >
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-slate-800">{labels.allMethods}</span>
              <span className="mt-1 block text-xs text-slate-500">{labels.methodsDescription}</span>
            </span>
            <span className={`relative h-6 w-11 shrink-0 rounded-full transition ${enabled ? 'bg-indigo-600' : 'bg-slate-300'}`} aria-hidden="true">
              <span className={`absolute top-1 h-4 w-4 rounded-full bg-white shadow transition-all ${enabled ? 'start-6' : 'start-1'}`} />
            </span>
          </button>
          <p className="mt-2 text-[11px] text-slate-500">{enabled ? labels.enabled : labels.disabled}</p>
        </div>
      )}

      {open && enabled && query.trim() && (
        <div className="absolute inset-x-0 top-full mt-2 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl" role="region" aria-label={labels.title}>
          {loading ? <p className="flex items-center gap-2 px-4 py-3 text-sm text-slate-500" role="status"><LoaderCircle className="h-4 w-4 animate-spin" />{labels.loading}</p>
            : error ? <p className="px-4 py-3 text-sm text-rose-600" role="alert">{labels.failed}</p>
            : results.length ? <>
              <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2 text-xs text-slate-500">
                <span>{labels.title}</span><span>{total} {labels.count}</span>
              </div>
              <ul className="divide-y divide-slate-100">
                {results.map((member) => (
                  <li key={member.id}>
                    <button className="flex w-full items-center gap-3 px-4 py-3 text-start transition hover:bg-slate-50 focus:bg-slate-50 focus:outline-none" onMouseDown={(event) => event.preventDefault()} onClick={() => openMember(member.id)} type="button">
                      <span className="app-icon-tile flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600"><UserRound className="h-4 w-4" /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-bold text-slate-900">{member.fullName}</span>
                        <span className="mt-0.5 block truncate text-xs text-slate-500">{labels.memberNo} #{member.memberNo}{member.phone ? ` · ${member.phone}` : ''}</span>
                      </span>
                      <span className="text-[11px] font-semibold text-slate-400">{member.status === 'ACTIVE' ? labels.active : member.status === 'BLOCKED' ? labels.blocked : labels.inactive}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </> : <p className="px-4 py-3 text-sm text-slate-500">{labels.noResults}</p>}
        </div>
      )}
    </section>
  );
}
