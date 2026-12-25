import { useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw, X, GripVertical, ChevronUp, ChevronDown } from 'lucide-react';
import { Settings2, Save } from '../../shared/ui/solidGlyphs';
import { counterCustomizationApi, type CounterCardSetting, type CounterPage } from './counterCustomizationApi';
import { AnimatedValue } from '../../shared/liveSync/AnimatedValue';
import { useFlip } from '../../shared/liveSync/layoutMotion';

type CounterValue = { key: string; label: string; value: string; help?: string; supportsPeriod?: boolean };
type Props = { page: CounterPage; counters: CounterValue[]; isArabic: boolean; onOptionsChange?: (options: { period: string; dataScope: string; periodFrom?: string; periodTo?: string }) => void; onSettingsChange?: (settings: CounterCardSetting[]) => void };

const colors: Record<string, string> = {
  slate: 'border-slate-200 bg-slate-50 text-slate-900',
  blue: 'border-blue-200 bg-blue-50 text-blue-900',
  cyan: 'border-cyan-200 bg-cyan-50 text-cyan-900',
  teal: 'border-teal-200 bg-teal-50 text-teal-900',
  green: 'border-green-200 bg-green-50 text-green-900',
  amber: 'border-amber-200 bg-amber-50 text-amber-900',
  orange: 'border-orange-200 bg-orange-50 text-orange-900',
  rose: 'border-rose-200 bg-rose-50 text-rose-900',
  violet: 'border-violet-200 bg-violet-50 text-violet-900',
};
const shapes: Record<string, string> = { 'rounded-xl': 'rounded-xl', 'rounded-2xl': 'rounded-2xl', 'rounded-3xl': 'rounded-3xl', 'rounded-full': 'rounded-full' };
const defaults = (counters: CounterValue[]): CounterCardSetting[] => counters.map((item, sortOrder) => ({
  key: item.key, visible: true, color: 'slate', size: 'md', shape: 'rounded-2xl', sortOrder,
}));

export default function CounterPanel({ page, counters, isArabic, onOptionsChange, onSettingsChange }: Props) {
  const countersRef = useRef(counters);
  countersRef.current = counters;
  const counterKeys = counters.map((item) => item.key).join('|');
  const onOptionsChangeRef = useRef(onOptionsChange);
  onOptionsChangeRef.current = onOptionsChange;
  const onSettingsChangeRef = useRef(onSettingsChange);
  onSettingsChangeRef.current = onSettingsChange;
  const [settings, setSettings] = useState<CounterCardSetting[]>([]);
  const [canCustomize, setCanCustomize] = useState(false);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [period, setPeriod] = useState('all');
  const [dataScope, setDataScope] = useState('currentBranch');
  const [periodFrom, setPeriodFrom] = useState('');
  const [periodTo, setPeriodTo] = useState('');

  useEffect(() => {
    let alive = true;
    void Promise.resolve().then(() => counterCustomizationApi.get(page)).then((result) => {
      if (!alive) return;
      setCanCustomize(result.canCustomize);
      const savedPeriod = result.settings.period ?? 'all';
      const savedScope = result.settings.dataScope ?? 'currentBranch';
      const savedFrom = result.settings.periodFrom ?? '';
      const savedTo = result.settings.periodTo ?? '';
      setPeriod(savedPeriod); setDataScope(savedScope); setPeriodFrom(savedFrom); setPeriodTo(savedTo);
      onOptionsChangeRef.current?.({ period: savedPeriod, dataScope: savedScope, periodFrom: savedFrom || undefined, periodTo: savedTo || undefined });
      const saved = new Map(result.settings.cards.map((item) => [item.key, item]));
      const fallbackByKey = new Map(defaults(countersRef.current).map((item) => [item.key, item]));
      const nextSettings = countersRef.current.map((item) => saved.get(item.key) ?? fallbackByKey.get(item.key)!);
      setSettings(nextSettings);
      onSettingsChangeRef.current?.(nextSettings);
    }).catch(() => {
      if (alive) { const nextSettings = defaults(countersRef.current); setSettings(nextSettings); onSettingsChangeRef.current?.(nextSettings); }
    });
    return () => { alive = false; };
  }, [page, counterKeys]);

  const ordered = useMemo(() => [...settings].sort((a, b) => a.sortOrder - b.sortOrder), [settings]);
  const visible = ordered.filter((setting) => setting.visible).map((setting) => ({
    setting,
    counter: counters.find((item) => item.key === setting.key),
  })).filter((item): item is { setting: CounterCardSetting; counter: CounterValue } => Boolean(item.counter));
  // UI-MOTION-02: cards that move or change size (new order, new size, a value that changes their width)
  // glide to their new place.
  const cardsRef = useRef<HTMLDivElement>(null);
  useFlip(cardsRef, visible.map(({ setting, counter }) => `${setting.key}:${setting.size}:${counter.value}`).join('|'));

  function update(key: string, patch: Partial<CounterCardSetting>) {
    setSettings((current) => current.map((item) => item.key === key ? { ...item, ...patch } : item));
  }
  function move(key: string, delta: number) {
    const sorted = [...ordered];
    const index = sorted.findIndex((item) => item.key === key);
    const target = index + delta;
    if (index < 0 || target < 0 || target >= sorted.length) return;
    const current = sorted[index];
    const next = sorted[target];
    if (!current || !next) return;
    sorted[index] = next;
    sorted[target] = current;
    setSettings(sorted.map((item, sortOrder) => ({ ...item, sortOrder })));
  }
  function drop(source: string, target: string) {
    if (source === target) return;
    const sorted = [...ordered];
    const from = sorted.findIndex((item) => item.key === source);
    const to = sorted.findIndex((item) => item.key === target);
    if (from < 0 || to < 0) return;
    const [moved] = sorted.splice(from, 1);
    if (!moved) return;
    sorted.splice(to, 0, moved);
    setSettings(sorted.map((item, sortOrder) => ({ ...item, sortOrder })));
  }
  async function save() {
    if (period === 'custom' && (!periodFrom || !periodTo || periodFrom > periodTo)) {
      setError(isArabic ? 'حدد فترة صحيحة من تاريخ وإلى تاريخ.' : 'Choose a valid custom date range.');
      return;
    }
    setBusy(true); setError(null);
    try {
      const result = await counterCustomizationApi.save(page, { cards: settings, period, dataScope, periodFrom: periodFrom || undefined, periodTo: periodTo || undefined });
      setSettings(result.settings.cards);
      onSettingsChange?.(result.settings.cards);
      onOptionsChange?.({ period, dataScope, periodFrom: periodFrom || undefined, periodTo: periodTo || undefined });
      setEditing(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : (isArabic ? 'تعذر حفظ التخصيص.' : 'Could not save customization.'));
    } finally { setBusy(false); }
  }
  function reset() { const nextSettings = defaults(counters); setSettings(nextSettings); onSettingsChange?.(nextSettings); setPeriod('all'); setDataScope('currentBranch'); setPeriodFrom(''); setPeriodTo(''); }

  return (
    <section className="space-y-3" aria-label={page === 'packages' ? (isArabic ? 'إحصاءات الباقات' : 'Package statistics') : (isArabic ? 'عدادات سجل الاشتراكات' : 'Subscription register counters')}>
      <p className="text-[11px] font-medium text-slate-400">
        {isArabic
          ? `النطاق: ${dataScope === 'accessibleBranches' ? 'كل الفروع المسموح بها' : 'الفرع المحدد'} · الفترة: ${period === 'all' ? 'كل الفترات' : period === 'today' ? 'اليوم' : period === 'custom' ? `${periodFrom} — ${periodTo}` : period}`
          : `Scope: ${dataScope === 'accessibleBranches' ? 'all accessible branches' : 'selected branch'} · Period: ${period === 'all' ? 'all time' : period === 'today' ? 'today' : period === 'custom' ? `${periodFrom} — ${periodTo}` : period}`}
      </p>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="cascade-list grid min-w-0 flex-1 grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6" ref={cardsRef}>
          {visible.map(({ setting, counter }) => (
            <article key={setting.key} className={`${shapes[setting.shape ?? 'rounded-2xl'] ?? shapes['rounded-2xl']} min-w-0 border p-4 ${colors[setting.color] ?? colors.slate} ${setting.size === 'lg' ? 'min-h-32' : setting.size === 'sm' ? 'min-h-20' : 'min-h-24'}`}>
              <p className="text-xs font-bold opacity-70">{setting.label || counter.label}</p>
              <p className="mt-2 text-xl font-black tabular-nums wrap-anywhere sm:text-2xl"><AnimatedValue value={counter.value} /></p>
              {counter.help && <p className="mt-1 text-[11px] opacity-70">{counter.help}</p>}
            </article>
          ))}
        </div>
        {canCustomize && <button type="button" onClick={() => setEditing((value) => !value)} className="inline-flex shrink-0 items-center gap-2 self-start rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs sm:self-auto font-bold text-slate-700 hover:bg-slate-50">
          {editing ? <X className="h-4 w-4" /> : <Settings2 className="h-4 w-4" />}{isArabic ? (editing ? 'إغلاق' : 'تخصيص العدادات') : (editing ? 'Close' : 'Customize counters')}
        </button>}
      </div>
      {editing && <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-bold text-slate-800">{isArabic ? 'ترتيب ومظهر العدادات' : 'Counter order and appearance'}</p>
          <button type="button" onClick={reset} className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500"><RotateCcw className="h-3.5 w-3.5" />{isArabic ? 'استعادة الافتراضي' : 'Restore defaults'}</button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="grid gap-1 text-xs font-semibold text-slate-600">{isArabic ? 'الفترة الزمنية' : 'Time period'}
            <select className="form-control" value={period} onChange={(event) => setPeriod(event.target.value)}>
              <option value="all">{isArabic ? 'كل الفترات' : 'All time'}</option><option value="today">{isArabic ? 'اليوم' : 'Today'}</option><option value="7d">{isArabic ? 'آخر 7 أيام' : 'Last 7 days'}</option><option value="30d">{isArabic ? 'آخر 30 يوماً' : 'Last 30 days'}</option><option value="90d">{isArabic ? 'آخر 90 يوماً' : 'Last 90 days'}</option><option value="custom">{isArabic ? 'فترة مخصصة' : 'Custom range'}</option>
            </select>
          </label>
          <label className="grid gap-1 text-xs font-semibold text-slate-600">{isArabic ? 'نطاق البيانات' : 'Data scope'}
            <select className="form-control" value={dataScope} onChange={(event) => setDataScope(event.target.value)}>
              <option value="currentBranch">{isArabic ? 'الفرع المحدد' : 'Selected branch'}</option><option value="accessibleBranches">{isArabic ? 'كل الفروع المسموح بها' : 'All accessible branches'}</option>
            </select>
          </label>
          {period === 'custom' && <>
            <label className="grid gap-1 text-xs font-semibold text-slate-600">{isArabic ? 'من تاريخ' : 'From'}<input type="date" className="form-control" value={periodFrom} onChange={(event) => setPeriodFrom(event.target.value)} /></label>
            <label className="grid gap-1 text-xs font-semibold text-slate-600">{isArabic ? 'إلى تاريخ' : 'To'}<input type="date" className="form-control" value={periodTo} onChange={(event) => setPeriodTo(event.target.value)} /></label>
          </>}
        </div>
        {ordered.map((item, index) => {
          const counter = counters.find((value) => value.key === item.key);
          if (!counter) return null;
          return <div key={item.key} draggable onDragStart={(event) => event.dataTransfer.setData('text/plain', item.key)} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); drop(event.dataTransfer.getData('text/plain'), item.key); }} className="grid gap-2 rounded-xl border border-slate-100 p-3 md:grid-cols-[auto_auto_minmax(8rem,1fr)_auto_auto_auto_auto] md:items-center">
            <GripVertical className="h-4 w-4 cursor-grab text-slate-400" />
            <input aria-label={isArabic ? 'إظهار العداد' : 'Show counter'} role="switch" type="checkbox" checked={item.visible} onChange={(event) => update(item.key, { visible: event.target.checked })} />
            <input aria-label={isArabic ? 'مسمى العداد' : 'Counter label'} className="form-control" maxLength={40} placeholder={counter.label} value={item.label ?? ''} onChange={(event) => update(item.key, { label: event.target.value })} />
            <select aria-label={isArabic ? 'اللون' : 'Color'} className="form-control" value={item.color} onChange={(event) => update(item.key, { color: event.target.value })}>
              {Object.keys(colors).map((color) => <option key={color} value={color}>{color}</option>)}
            </select>
            <select aria-label={isArabic ? 'الحجم' : 'Size'} className="form-control" value={item.size} onChange={(event) => update(item.key, { size: event.target.value })}>
              <option value="sm">{isArabic ? 'صغير' : 'Small'}</option><option value="md">{isArabic ? 'متوسط' : 'Medium'}</option><option value="lg">{isArabic ? 'كبير' : 'Large'}</option>
            </select>
            <select aria-label={isArabic ? 'الشكل' : 'Shape'} className="form-control" value={item.shape ?? 'rounded-2xl'} onChange={(event) => update(item.key, { shape: event.target.value })}>
              <option value="rounded-xl">{isArabic ? 'زوايا خفيفة' : 'Soft corners'}</option><option value="rounded-2xl">{isArabic ? 'مستدير' : 'Rounded'}</option><option value="rounded-3xl">{isArabic ? 'مستدير جداً' : 'Extra rounded'}</option><option value="rounded-full">{isArabic ? 'كبسولة' : 'Pill'}</option>
            </select>
            <div className="flex gap-1">
              <button type="button" aria-label={isArabic ? 'للأعلى' : 'Move up'} disabled={index === 0} onClick={() => move(item.key, -1)} className="rounded-lg border p-2 disabled:opacity-30"><ChevronUp className="h-4 w-4" /></button>
              <button type="button" aria-label={isArabic ? 'للأسفل' : 'Move down'} disabled={index === ordered.length - 1} onClick={() => move(item.key, 1)} className="rounded-lg border p-2 disabled:opacity-30"><ChevronDown className="h-4 w-4" /></button>
            </div>
          </div>;
        })}
        {error && <p className="text-sm text-rose-600" role="alert">{error}</p>}
        <div className="flex justify-end"><button type="button" disabled={busy} onClick={() => void save()} className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"><Save className="h-4 w-4" />{isArabic ? 'حفظ التخصيص' : 'Save customization'}</button></div>
      </div>}
    </section>
  );
}
