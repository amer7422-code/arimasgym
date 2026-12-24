import { useEffect, useId, useRef, useState } from 'react';
import { AlertTriangle, HelpCircle } from './solidGlyphs';
import { Button } from './Controls';

// UI-KIT-01: the app's own "are you sure?" window, in place of the browser's grey confirm box. Any screen asks
// with `await askConfirm(message, tone)` and gets true or false back. One <ConfirmHost /> in the app shell draws
// the window; where no host is mounted (a screen tested alone), the browser's confirm box answers instead, so
// a screen never hangs waiting for a window nobody draws. Buttons are the shared Button (UI-DS-02).
//
// APPLE-02: the window says what will happen in its title, and its button names the step ("حذف") in place of a
// bare "تأكيد". `askText` asks for one line of text in the same window, in place of the browser's prompt box.

export type ConfirmTone = 'danger' | 'default';

export type ConfirmOptions = {
  /** The question itself, short enough for one or two lines. Without it, the message is the title. */
  title?: string;
  /** What the step leads to, when the title does not say it all. */
  message?: string;
  /** danger: the step removes, ends or cannot be undone, so the confirm button is red and Cancel takes focus. */
  tone?: ConfirmTone;
  /** The step itself, in a word or two. */
  confirmLabel?: string;
  cancelLabel?: string;
};

export type TextQuestion = {
  title: string;
  message?: string;
  /** The name of the field. */
  label: string;
  initial?: string;
  /** When set, the step waits until something is typed. */
  required?: boolean;
  maxLength?: number;
  tone?: ConfirmTone;
  confirmLabel: string;
  cancelLabel?: string;
};

type TextFieldOptions = Pick<
  TextQuestion,
  'label' | 'initial' | 'required' | 'maxLength'
>;
type Pending = ConfirmOptions & {
  field?: TextFieldOptions;
  resolve: (answer: string | null) => void;
};
type Listener = (request: Pending) => void;

let listener: Listener | null = null;

/** Ask with a plain sentence (`askConfirm(text, 'danger')`) or with every option spelled out. */
export function askConfirm(
  request: string | ConfirmOptions,
  tone: ConfirmTone = 'default',
): Promise<boolean> {
  const options: ConfirmOptions =
    typeof request === 'string' ? { message: request, tone } : request;
  if (!listener)
    return Promise.resolve(
      window.confirm(
        [options.title, options.message].filter(Boolean).join('\n'),
      ),
    );
  const show = listener;
  return new Promise<boolean>((resolve) =>
    show({ ...options, resolve: (answer) => resolve(answer !== null) }),
  );
}

/** Ask for one line of text. Gives null when the person cancels. */
export function askText({
  label,
  initial,
  required,
  maxLength,
  ...options
}: TextQuestion): Promise<string | null> {
  if (!listener)
    return Promise.resolve(window.prompt(options.title, initial ?? ''));
  const show = listener;
  return new Promise<string | null>((resolve) =>
    show({
      ...options,
      field: { label, initial, required, maxLength },
      resolve,
    }),
  );
}

export function ConfirmHost({ isArabic }: { isArabic: boolean }) {
  const [queue, setQueue] = useState<Pending[]>([]);
  const current = queue[0] ?? null;
  const [text, setText] = useState('');
  const dialogRef = useRef<HTMLDivElement>(null);
  const fieldId = useId();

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
  useEffect(
    () => () => queueRef.current.forEach((item) => item.resolve(null)),
    [],
  );

  const answer = (value: string | null) => {
    if (!current) return;
    current.resolve(value);
    setQueue((items) => items.slice(1));
  };
  const answerRef = useRef(answer);
  answerRef.current = answer;

  useEffect(() => {
    if (!current) return undefined;
    const previous =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    setText(current.field?.initial ?? '');
    const role = current.field
      ? 'field'
      : current.tone === 'danger'
        ? 'cancel'
        : 'confirm';
    dialogRef.current
      ?.querySelector<HTMLElement>(`[data-confirm-role="${role}"]`)
      ?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        answerRef.current(null);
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
  const title = current.title ?? current.message;
  const message = current.title ? current.message : undefined;
  const Icon = danger ? AlertTriangle : HelpCircle;
  const missing = Boolean(current.field?.required) && !text.trim();
  const confirm = () => {
    if (!missing) answer(current.field ? text.trim() : '');
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-950/40 p-0 sm:items-center sm:p-6">
      <div
        aria-describedby={message ? 'confirm-dialog-message' : undefined}
        aria-labelledby="confirm-dialog-title"
        aria-modal="true"
        className="confirm-dialog w-full rounded-t-3xl bg-white p-5 shadow-2xl sm:max-w-md sm:rounded-3xl"
        ref={dialogRef}
        role="alertdialog"
      >
        <div className="flex items-start gap-3">
          {/* UI-ICONS-04: the header icon stands on its own: white tile in the liquid glass style, the drawing red for a
              danger step and blue for a question. Other styles keep the soft tile. */}
          <span
            className={`app-icon-tile grid h-10 w-10 shrink-0 place-items-center rounded-xl ${danger ? 'bg-danger-subtle text-danger' : 'bg-info-subtle text-info'}`}
          >
            <Icon aria-hidden="true" className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h2
              className="whitespace-pre-line text-lg font-extrabold text-slate-950"
              id="confirm-dialog-title"
            >
              {title}
            </h2>
            {message && (
              <p
                className="mt-1 whitespace-pre-line text-sm leading-6 text-slate-600"
                id="confirm-dialog-message"
              >
                {message}
              </p>
            )}
            {current.field && (
              <div className="mt-3 grid gap-1">
                <label
                  className="text-sm font-semibold text-slate-700"
                  htmlFor={fieldId}
                >
                  {current.field.label}
                </label>
                <input
                  autoComplete="off"
                  className="form-control"
                  data-confirm-role="field"
                  enterKeyHint="done"
                  id={fieldId}
                  maxLength={current.field.maxLength}
                  onChange={(event) => setText(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key !== 'Enter') return;
                    event.preventDefault();
                    confirm();
                  }}
                  value={text}
                />
              </div>
            )}
          </div>
        </div>
        <div className="confirm-actions mt-5 flex flex-wrap justify-end gap-2">
          <Button
            data-confirm-role="cancel"
            onClick={() => answer(null)}
            variant="secondary"
          >
            {current.cancelLabel ?? (isArabic ? 'إلغاء' : 'Cancel')}
          </Button>
          <Button
            data-confirm-role="confirm"
            disabled={missing}
            onClick={confirm}
            variant={danger ? 'danger' : 'primary'}
          >
            {current.confirmLabel ?? (isArabic ? 'تأكيد' : 'Confirm')}
          </Button>
        </div>
      </div>
    </div>
  );
}
