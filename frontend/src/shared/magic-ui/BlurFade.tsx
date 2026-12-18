import { useRef, type CSSProperties, type ReactNode } from 'react';
import { useSeenOnce } from './useSeenOnce';
import './magic-ui.css';

// Adapted from Magic UI's BlurFade (MIT, see LICENSE.md in this folder), as a CSS transition.

type BlurFadeProps = {
  children: ReactNode;
  /** False renders the content still, with no fade. */
  active: boolean;
  className?: string;
  /** Seconds. */
  duration?: number;
  /** Seconds. */
  delay?: number;
  /** Pixels the content moves down while it fades in. */
  offset?: number;
  blur?: string;
};

/** Content that fades in from a light blur the first time it comes into view. */
export function BlurFade({ children, active, className, duration = 0.4, delay = 0, offset = 6, blur = '6px' }: BlurFadeProps) {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useSeenOnce(ref, active);

  if (!active) return <div className={className}>{children}</div>;

  const style = {
    '--blur-fade-duration': `${Math.round(duration * 1000)}ms`,
    '--blur-fade-delay': `${Math.round((0.04 + delay) * 1000)}ms`,
    '--blur-fade-offset': `${offset}px`,
    '--blur-fade-blur': blur,
  } as CSSProperties;

  return (
    <div className={['magic-blur-fade', className].filter(Boolean).join(' ')} data-visible={seen} ref={ref} style={style}>
      {children}
    </div>
  );
}
