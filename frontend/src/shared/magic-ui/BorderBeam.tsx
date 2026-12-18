import type { CSSProperties } from 'react';
import './magic-ui.css';

// Adapted from Magic UI's BorderBeam (MIT, see LICENSE.md in this folder), as a CSS animation.

type BorderBeamProps = {
  /** False draws nothing. */
  active: boolean;
  /** Pixels. */
  size?: number;
  /** Seconds for one lap. */
  duration?: number;
  /** Seconds; spreads several beams along the lap. */
  delay?: number;
  /** Defaults follow the club's own colours when the club style is on, otherwise the section colour. */
  colorFrom?: string;
  colorTo?: string;
  borderWidth?: number;
};

const DEFAULT_FROM = 'var(--club-primary, var(--section-accent, #2c888b))';
const DEFAULT_TO = 'var(--club-secondary, color-mix(in srgb, var(--section-accent, #2c888b) 40%, #ffffff))';

/** A short light that travels around the border of its parent. The parent needs `relative` and rounded corners. */
export function BorderBeam({ active, size = 60, duration = 8, delay = 0, colorFrom = DEFAULT_FROM, colorTo = DEFAULT_TO, borderWidth = 1.5 }: BorderBeamProps) {
  if (!active) return null;
  const style = {
    '--border-beam-width': `${borderWidth}px`,
    '--border-beam-size': `${size}px`,
    '--border-beam-duration': `${duration}s`,
    '--border-beam-delay': `${delay}s`,
    '--border-beam-from': colorFrom,
    '--border-beam-to': colorTo,
  } as CSSProperties;
  return (
    <div aria-hidden="true" className="magic-border-beam" data-testid="border-beam" style={style}>
      <div className="magic-border-beam__light" />
    </div>
  );
}
