import { useEffect, useRef, useState } from 'react';
import { HelpCircle } from 'lucide-react';
import { AlertTriangle } from './solidGlyphs';
import { Button } from './Controls';

// UI-KIT-01: the app's own "are you sure?" window, in place of the browser's grey confirm box. Any screen asks
// with `await askConfirm(message, tone)` and gets true or false back. One <ConfirmHost /> in the app shell draws
// the window; where no host is mounted (a screen tested alone), the browser's confirm box answers instead, so
// a screen never hangs waiting for a window nobody draws. Buttons are the shared Button (UI-DS-02).

export type ConfirmTone = 'danger' | 'default';

export type ConfirmOptions = {
  message: string;
  title?: string;
  /** danger: the step removes, ends or cannot be undone, so the confirm button is red and Cancel takes focus. */
  tone?: ConfirmTone;
  confirmLabel?: string;
  cancelLabel?: string;
};

type Pending = ConfirmOptions & { resolve: (ok: boolean) => void };
type Listener = (request: Pending) => void;

let listener: Listener | null = null;

/** Ask with a plain sentence (`askConfirm(text, 'danger')`) or with every option spelled out. */
export function askConfirm(request: string | ConfirmOptions, tone: ConfirmTone = 'default'): Promise<boolean> {
  const options: ConfirmOptions = typeof request === 'string' ? { message: request, tone } : request;
  if (!listener) return Promise.resolve(window.confirm(options.message));
  const show = listener;
  return new Promise<boolean>((resolve) => show({ ...options, resolve }));
}

export function ConfirmHost({ isArabic }: { isArabic: boolean }) {
  const [queue, setQueue] = useState<Pending[]>([]);
  const current = queue[0] ?? null;
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const own: Listener = (request) => setQueue((items) => [...items, request]);
    listener = own;
    return () => {
      if (listener === own) listener = null;
    };
  }, []);

  // A window left open when the host goes away answers "no", so the waiting step never runs by itself.
  const queueRef = useRef(queue);
  queueRef.current = queue;
  useEffect(() => () => queueRef.current.forEach((item) => item.resolve(false)), []);

  const answer = (ok: boolean) => {
    if (!current) return;
    current.resolve(ok);
    setQueue((items) => items.slice(1));
  };
  const answerRef = useRef(answer);
  answerRef.current = answer;

  useEffect(() => {
    if (!current) return undefined;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const role = current.tone === 'danger' ? 'cancel' : 'confirm';
    dialogRef.current?.querySelector<HTMLButtonElement>(`[data-confirm-role="${role}"]`)?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        answerRef.current(false);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      previous?.focus();
    };
  }, [current]);

  if (!current) return null;
  const danger = current.tone === 'danger';
  const title = current.title ?? (isArabic ? 'تأكيد' : 'Please confirm');
  const Icon = danger ? AlertTriangle : HelpCircle;

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-950/40 p-0 sm:items-center sm:p-6">
      <div
        aria-describedby="confirm-dialog-message"
        aria-labelledby="confirm-dialog-title"
        aria-modal="true"
        className="w-full rounded-t-3xl bg-white p-5 shadow-2xl sm:max-w-md sm:rounded-3xl"
        ref={dialogRef}
        role="alertdialog"
      >
        <div className="flex items-start gap-3">
          {/* UI-ICONS-04: the header icon stands on its own: white tile in the liquid glass style, the drawing red for a
              danger step and blue for a question. Other styles keep the soft tile. */}
          <span className={`app-icon-tile grid h-10 w-10 shrink-0 place-items-center rounded-xl ${danger ? 'bg-danger-subtle text-danger' : 'bg-info-subtle text-info'}`}>
            <Icon aria-hidden="true" className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h2 className="text-lg font-extrabold text-slate-950" id="confirm-dialog-title">{title}</h2>
            <p className="mt-1 whitespace-pre-line text-sm leading-6 text-slate-600" id="confirm-dialog-message">{current.message}</p>
          </div>
        </div>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button data-confirm-role="cancel" onClick={() => answer(false)} variant="secondary">
            {current.cancelLabel ?? (isArabic ? 'إلغاء' : 'Cancel')}
          </Button>
          <Button data-confirm-role="confirm" onClick={() => answer(true)} variant={danger ? 'danger' : 'primary'}>
            {current.confirmLabel ?? (isArabic ? 'تأكيد' : 'Confirm')}
          </Button>
        </div>
      </div>
    </div>
  );
}
