import { useEffect, useRef, type RefObject } from 'react';
import { askConfirm } from './ConfirmDialog';

// APPLE-03: Apple's guidance on windows: before one closes and takes what the person typed with it, ask. A window
// that nobody typed in closes at once, and so does one whose form was sent and accepted.

const IGNORED =
  '[type="search"], [type="file"], .kit-search, [data-unsaved="ignore"], [data-unsaved="ignore"] *';

/** Returns the close function for the window's own X, for Escape and for a press beside it. */
export function useUnsavedGuard(
  panel: RefObject<HTMLElement | null>,
  onClose: () => void,
  isArabic: boolean,
  enabled = true,
): () => void {
  // One window can hold several forms (a product and its stock), so each is followed on its own.
  const typed = useRef(new Set<Element>());
  const sent = useRef(new Set<Element>());
  const asking = useRef(false);

  useEffect(() => {
    const element = panel.current;
    if (!element || !enabled) return undefined;
    const onType = (event: Event) => {
      if (!(event.target instanceof Element) || event.target.matches(IGNORED))
        return;
      const form = event.target.closest('form') ?? element;
      typed.current.add(form);
      sent.current.delete(form);
    };
    const onSend = (event: Event) => {
      if (event.target instanceof Element) sent.current.add(event.target);
    };
    element.addEventListener('input', onType);
    element.addEventListener('change', onType);
    element.addEventListener('submit', onSend);
    return () => {
      element.removeEventListener('input', onType);
      element.removeEventListener('change', onType);
      element.removeEventListener('submit', onSend);
    };
  }, [enabled, panel]);

  const wouldLoseWords = () => {
    const element = panel.current;
    if (!enabled || !element) return false;
    // Sent but refused: the window still shows the error, and what was typed is still not saved.
    const refused = Boolean(element.querySelector('[role="alert"]'));
    return [...typed.current].some(
      (form) => element.contains(form) && (refused || !sent.current.has(form)),
    );
  };

  return () => {
    if (!wouldLoseWords()) {
      onClose();
      return;
    }
    if (asking.current) return;
    asking.current = true;
    void askConfirm({
      title: isArabic ? 'إغلاق دون حفظ؟' : 'Close without saving?',
      message: isArabic
        ? 'ما كتبته في هذه النافذة لم يُحفظ.'
        : 'What you typed in this window is not saved.',
      tone: 'danger',
      confirmLabel: isArabic ? 'إغلاق دون حفظ' : 'Close without saving',
      cancelLabel: isArabic ? 'متابعة التعديل' : 'Keep editing',
    }).then((leave) => {
      asking.current = false;
      if (leave) onClose();
    });
  };
}

/** The question speaks the language of the window's own close label, so no screen has to pass it again. */
export function isArabicLabel(label: string): boolean {
  return /[\u0600-\u06ff]/.test(label);
}
