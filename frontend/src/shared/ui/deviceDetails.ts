// APPLE-02: two things Apple's guidance asks of every screen, done once for the whole app.
//
// 1. Text follows the text size the person chose on their iPhone or iPad (Settings > Display > Text Size).
//    The app measures everything in rem, so changing the root size grows words, fields and buttons together.
//    Only Apple's touch devices answer to this font keyword; everywhere else the browser's own setting already works.
// 2. A name cut off with "…" shows in full when the pointer rests on it.

const DEFAULT_SIZE = 16;
const DEVICE_BODY_SIZE = 17;
// Beyond this the phone layout has no room for its own columns; the person can still pinch to zoom.
const LARGEST_SIZE = 21;

/** The root font size for the device's own body size (17 points unless the person changed it): never smaller than designed, and
 * never too large for the layout. */
export function rootFontSize(bodySize: number): number {
  if (!Number.isFinite(bodySize)) return DEFAULT_SIZE;
  return Math.min(LARGEST_SIZE, Math.max(DEFAULT_SIZE, (bodySize * DEFAULT_SIZE) / DEVICE_BODY_SIZE));
}

function supportsDeviceTextSize(): boolean {
  return (
    typeof CSS !== 'undefined' &&
    typeof CSS.supports === 'function' &&
    CSS.supports('font', '-apple-system-body') &&
    CSS.supports('-webkit-touch-callout', 'none')
  );
}

function applyDeviceTextSize(): void {
  const probe = document.createElement('span');
  probe.style.cssText =
    'position:absolute;visibility:hidden;font:-apple-system-body';
  probe.textContent = 'ا';
  document.body.append(probe);
  const size = rootFontSize(
    Number.parseFloat(getComputedStyle(probe).fontSize),
  );
  probe.remove();
  document.documentElement.style.fontSize =
    size === DEFAULT_SIZE ? '' : `${size}px`;
}

function showFullTextOfCutLabel(event: Event): void {
  const target =
    event.target instanceof Element
      ? event.target.closest<HTMLElement>('.truncate')
      : null;
  if (!target) return;
  const isCut = target.scrollWidth > target.clientWidth;
  if (isCut && !target.title) {
    target.title = target.textContent?.trim() ?? '';
    target.dataset.fullText = '';
  } else if (!isCut && target.dataset.fullText !== undefined) {
    target.removeAttribute('title');
    delete target.dataset.fullText;
  }
}

/** Start both; returns a function that stops them. */
export function startDeviceDetails(): () => void {
  const onVisible = () => {
    if (!document.hidden) applyDeviceTextSize();
  };
  const followsDevice = supportsDeviceTextSize();
  if (followsDevice) {
    applyDeviceTextSize();
    // The person changes the size in the device's settings and comes back.
    document.addEventListener('visibilitychange', onVisible);
  }
  document.addEventListener('pointerover', showFullTextOfCutLabel);
  return () => {
    document.removeEventListener('visibilitychange', onVisible);
    document.removeEventListener('pointerover', showFullTextOfCutLabel);
  };
}
