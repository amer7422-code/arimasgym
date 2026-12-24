import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';

// APPLE-02: "back" points to where reading starts and "forward" to where it goes on, so in Arabic back points right.
// Screens use these in place of a left or right arrow, so no screen can point the wrong way in one of the two languages.
type DirectionIconProps = { className?: string };

export function BackChevron({ className = 'h-4 w-4' }: DirectionIconProps) {
  return (
    <ChevronRight
      aria-hidden="true"
      className={`${className} ltr:rotate-180`}
      data-direction="back"
    />
  );
}

export function ForwardChevron({ className = 'h-4 w-4' }: DirectionIconProps) {
  return (
    <ChevronLeft
      aria-hidden="true"
      className={`${className} ltr:rotate-180`}
      data-direction="forward"
    />
  );
}

export function BackArrow({ className = 'h-4 w-4' }: DirectionIconProps) {
  return (
    <ArrowRight
      aria-hidden="true"
      className={`${className} ltr:rotate-180`}
      data-direction="back"
    />
  );
}

export function ForwardArrow({ className = 'h-4 w-4' }: DirectionIconProps) {
  return (
    <ArrowLeft
      aria-hidden="true"
      className={`${className} ltr:rotate-180`}
      data-direction="forward"
    />
  );
}
