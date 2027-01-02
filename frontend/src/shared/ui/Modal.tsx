import { useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { useDialogFocus } from './dialogFocus';
import { isArabicLabel, useUnsavedGuard } from './unsavedGuard';

type ModalProps = {
  title: string;
  closeLabel: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  /** Asks before closing takes what the person typed with it. Off for a window whose rows save themselves one by one. */
  asksBeforeLosing?: boolean;
};

// A long form can hold its refused box above what is on the screen, so the press of save looks as if nothing happened.
function showFirstError(form: EventTarget) {
  requestAnimationFrame(() => {
    if (form instanceof HTMLElement) form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  });
}

// Accessible modal: labelled dialog, contained keyboard focus, Escape close and focus restoration.
export default function Modal({ title, closeLabel, onClose, children, wide = false, asksBeforeLosing = true }: ModalProps) {
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const close = useUnsavedGuard(panel, onClose, isArabicLabel(closeLabel), asksBeforeLosing);
  useDialogFocus(panel, close);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/40 p-0 sm:items-center sm:p-6">
      <div
        aria-label={title}
        aria-labelledby={titleId}
        aria-modal="true"
        className={`flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl outline-none sm:rounded-3xl ${wide ? 'sm:max-w-3xl' : 'sm:max-w-lg'}`}
        ref={panel}
        role="dialog"
        tabIndex={-1}
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <h2 className="truncate text-lg font-extrabold text-slate-950" id={titleId}>{title}</h2>
          <button aria-label={closeLabel} className="icon-button" onClick={close} type="button"><X aria-hidden="true" className="h-5 w-5" /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-5" onSubmit={(event) => showFirstError(event.target)}>{children}</div>
      </div>
    </div>
  );
}
