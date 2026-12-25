import { BackChevron } from './DirectionIcons';

// SET-PHONE-01: a list and the page it opens stand side by side on a wide screen. Where they don't fit, the screen
// shows one of them at a time, and this button leads back to the list.
type Props = { label: string; onClick: () => void; wideFrom: 'lg' | 'xl' };

export function PhoneBackButton({ label, onClick, wideFrom }: Props) {
  return (
    <button className={`secondary-button ${wideFrom === 'lg' ? 'lg:hidden' : 'xl:hidden'}`} onClick={onClick} type="button">
      <BackChevron />{label}
    </button>
  );
}

// The page just opened starts at its top, not where the list was scrolled to.
export function showFromTop(element: HTMLElement | null, wideFrom: 'lg' | 'xl') {
  const narrow = window.matchMedia?.(`(max-width: ${wideFrom === 'lg' ? 1023 : 1279}px)`)?.matches;
  if (narrow) requestAnimationFrame(() => element?.scrollIntoView?.({ block: 'start' }));
}
