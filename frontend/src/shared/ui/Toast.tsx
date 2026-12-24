import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { AlertCircle, CheckCircle2, Info, AlertTriangle } from './solidGlyphs';

export type ToastTone = 'success' | 'error' | 'warning' | 'info';
export type ToastOptions = { tone?: ToastTone; duration?: number };

type ToastItem = { id: number; message: string; tone: ToastTone; duration: number };
type Listener = (items: ToastItem[]) => void;

// Errors stay until closed; the rest close by themselves.
const DEFAULT_DURATION: Record<ToastTone, number> = { success: 5000, info: 5000, warning: 8000, error: 0 };
const MAX_VISIBLE = 3;

let items: ToastItem[] = [];
let nextId = 1;
const listeners = new Set<Listener>();

function publish(next: ToastItem[]) {
  items = next;
  listeners.forEach((listener) => listener(items));
}

export function dismissToast(id: number) {
  publish(items.filter((item) => item.id !== id));
}

// Short saved/failed message that appears at the bottom of the screen. Returns the toast id.
// Needs <ToastHost /> in the app shell; without a host nothing is shown, so screens that also
// render outside the shell (tests, embeds) should keep an inline message for errors.
export function notify(message: string, options: ToastOptions = {}): number {
  const tone = options.tone ?? 'success';
  const item: ToastItem = { id: nextId++, message, tone, duration: options.duration ?? DEFAULT_DURATION[tone] };
  publish([...items.filter((existing) => existing.message !== message), item].slice(-MAX_VISIBLE));
  return item.id;
}

const TONE: Record<ToastTone, { icon: typeof Info; box: string; iconClass: string }> = {
  success: { icon: CheckCircle2, box: 'border-success/30', iconClass: 'text-success' },
  error: { icon: AlertCircle, box: 'border-danger/30', iconClass: 'text-danger' },
  warning: { icon: AlertTriangle, box: 'border-warning/30', iconClass: 'text-warning' },
  info: { icon: Info, box: 'border-info/30', iconClass: 'text-info' },
};

function ToastCard({ item, closeLabel }: { item: ToastItem; closeLabel: string }) {
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (!item.duration || paused) return;
    const timer = window.setTimeout(() => dismissToast(item.id), item.duration);
    return () => window.clearTimeout(timer);
  }, [item.duration, item.id, paused]);
  const tone = TONE[item.tone];
  const Icon = tone.icon;
  return (
    <div
      className={`kit-toast pointer-events-auto flex w-full items-start gap-3 rounded-2xl border bg-white p-3 text-sm text-slate-800 shadow-lg ${tone.box}`}
      data-tone={item.tone}
      onBlur={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      role={item.tone === 'error' ? 'alert' : 'status'}
    >
      <Icon aria-hidden="true" className={`mt-0.5 h-5 w-5 shrink-0 ${tone.iconClass}`} />
      <p className="min-w-0 flex-1 leading-6">{item.message}</p>
      <button aria-label={closeLabel} className="grid h-6 w-6 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700" onClick={() => dismissToast(item.id)} type="button">
        <X aria-hidden="true" className="h-4 w-4" />
      </button>
    </div>
  );
}

// Draws the toasts. Mount once in the app shell.
export function ToastHost({ isArabic }: { isArabic: boolean }) {
  const [shown, setShown] = useState<ToastItem[]>(items);
  useEffect(() => {
    listeners.add(setShown);
    setShown(items);
    return () => { listeners.delete(setShown); };
  }, []);
  if (shown.length === 0) return null;
  return (
    <div aria-live="polite" className="toast-stack pointer-events-none fixed inset-x-0 bottom-4 z-[60] mx-auto flex w-full max-w-sm flex-col gap-2 px-4" dir={isArabic ? 'rtl' : 'ltr'}>
      {shown.map((item) => <ToastCard closeLabel={isArabic ? 'إغلاق' : 'Close'} item={item} key={item.id} />)}
    </div>
  );
}
