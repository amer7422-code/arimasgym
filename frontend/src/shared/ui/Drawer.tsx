import { useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { useDialogFocus } from './dialogFocus';
import { isArabicLabel, useUnsavedGuard } from './unsavedGuard';

export type DrawerProps = {
  title: string;
  closeLabel: string;
  onClose: () => void;
  children: ReactNode;
  // Buttons pinned under the scrolling content, such as Save and Cancel.
  footer?: ReactNode;
  description?: string;
  size?: 'md' | 'lg';
  /** Asks before closing takes what the person typed with it. */
  asksBeforeLosing?: boolean;
};

// Side panel for details and edit forms that keep the screen behind them in view. It opens at the
// reading-end side (left in Arabic, right in English) and takes the full width on phones. Same focus,
// Escape and focus-return rules as Modal.
export default function Drawer({ title, closeLabel, onClose, children, footer, description, size = 'md', asksBeforeLosing = true }: DrawerProps) {
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const close = useUnsavedGuard(panel, onClose, isArabicLabel(closeLabel), asksBeforeLosing);
  useDialogFocus(panel, close);

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/40" data-kit-drawer="">
      <button aria-hidden="true" className="absolute inset-0 cursor-default" onClick={close} tabIndex={-1} type="button" />
      <div
        aria-describedby={description ? descriptionId : undefined}
        aria-labelledby={titleId}
        aria-modal="true"
        className={`kit-drawer relative flex h-full w-full flex-col bg-white shadow-2xl outline-none ${size === 'lg' ? 'sm:max-w-2xl' : 'sm:max-w-md'}`}
        ref={panel}
        role="dialog"
        tabIndex={-1}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="min-w-0">
            <h2 className="truncate text-lg font-extrabold text-slate-950" id={titleId}>{title}</h2>
            {description && <p className="mt-1 text-sm text-slate-500" id={descriptionId}>{description}</p>}
          </div>
          <button aria-label={closeLabel} className="icon-button" onClick={close} type="button"><X aria-hidden="true" className="h-5 w-5" /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}
