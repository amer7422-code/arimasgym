import { forwardRef } from 'react';
import type { LucideIcon, LucideProps } from 'lucide-react';

// UI-ICONS-03 (owner, 18 Dec): the eight reference drawings of the icon system, drawn solid with soft rounded
// corners, the way the owner's reference image shows them: a notes clipboard, a notification bell, a warning
// triangle, an ideas bulb, a ratings star, a growth arrow, a check-in person and a subscription ticket.
// lucide-react (the app's icon library) has no solid versions, so these are drawn here as plain SVG with no new
// package. Each one behaves like a lucide icon (same props, same "lucide" class), so any place that takes a lucide
// icon can take one of these. The drawing is in the text colour (currentColor); the holes (the lines on the
// clipboard, the "!" in the triangle, the tick in the bulb) are real cut-outs, so the tile colour shows through
// on any background with no extra colour to keep in step.

type GlyphPart = {
  /** evenodd: a solid shape whose inner shapes are cut out. fill: a plain solid shape. round: a solid shape with
   * rounded corners. line: a thick rounded line. */
  kind: 'evenodd' | 'fill' | 'round' | 'line';
  d: string;
};

const CLIPBOARD_PARTS: readonly GlyphPart[] = [
  { kind: 'evenodd', d: 'M7 4.5h10a3 3 0 0 1 3 3v11.5a3 3 0 0 1 -3 3h-10a3 3 0 0 1 -3 -3v-11.5a3 3 0 0 1 3 -3zM8.4 10h7.2a0.9 0.9 0 0 1 0.9 0.9v0a0.9 0.9 0 0 1 -0.9 0.9h-7.2a0.9 0.9 0 0 1 -0.9 -0.9v-0a0.9 0.9 0 0 1 0.9 -0.9zM8.4 13.6h7.2a0.9 0.9 0 0 1 0.9 0.9v0a0.9 0.9 0 0 1 -0.9 0.9h-7.2a0.9 0.9 0 0 1 -0.9 -0.9v-0a0.9 0.9 0 0 1 0.9 -0.9zM8.4 17.2h4.2a0.9 0.9 0 0 1 0.9 0.9v0a0.9 0.9 0 0 1 -0.9 0.9h-4.2a0.9 0.9 0 0 1 -0.9 -0.9v-0a0.9 0.9 0 0 1 0.9 -0.9z' },
  { kind: 'evenodd', d: 'M10.1 2h3.8a1.6 1.6 0 0 1 1.6 1.6v1.4a1.6 1.6 0 0 1 -1.6 1.6h-3.8a1.6 1.6 0 0 1 -1.6 -1.6v-1.4a1.6 1.6 0 0 1 1.6 -1.6zM11.05 4.1a0.95 0.95 0 1 0 1.9 0a0.95 0.95 0 1 0 -1.9 0z' },
];
const BELL_PARTS: readonly GlyphPart[] = [
  { kind: 'fill', d: 'M12 2.2a1.6 1.6 0 0 1 1.6 1.6v.35A6.4 6.4 0 0 1 18.4 10.4v3.5l1.75 2.55c.55.8 0 1.9-1 1.9H4.85c-1 0-1.55-1.1-1-1.9L5.6 13.9v-3.5a6.4 6.4 0 0 1 4.8-6.25V3.8A1.6 1.6 0 0 1 12 2.2z' },
  { kind: 'fill', d: 'M9.5 19.4h5a2.5 2.5 0 0 1-5 0z' },
];
const ALERT_PARTS: readonly GlyphPart[] = [
  { kind: 'evenodd', d: 'M10.27 3.5a2 2 0 0 1 3.46 0l8.1 14a2 2 0 0 1-1.73 3H3.9a2 2 0 0 1-1.73-3zM12 8.3h0a1.05 1.05 0 0 1 1.05 1.05v4.5a1.05 1.05 0 0 1 -1.05 1.05h-0a1.05 1.05 0 0 1 -1.05 -1.05v-4.5a1.05 1.05 0 0 1 1.05 -1.05zM10.75 17.4a1.25 1.25 0 1 0 2.5 0a1.25 1.25 0 1 0 -2.5 0z' },
];
const BULB_PARTS: readonly GlyphPart[] = [
  { kind: 'evenodd', d: 'M12 2.2a7.2 7.2 0 0 0-4.3 13c.75.55 1.3 1.4 1.3 2.35v.25h6v-.25c0-.95.55-1.8 1.3-2.35A7.2 7.2 0 0 0 12 2.2zM8.9 9.1l1.25-1.25L12 9.7l1.85-1.85 1.25 1.25L12 12.2z' },
  { kind: 'fill', d: 'M9.8 18.6h4.4a0.8 0.8 0 0 1 0.8 0.8v0a0.8 0.8 0 0 1 -0.8 0.8h-4.4a0.8 0.8 0 0 1 -0.8 -0.8v-0a0.8 0.8 0 0 1 0.8 -0.8zM10.75 20.8h2.5a0.75 0.75 0 0 1 0.75 0.75v0a0.75 0.75 0 0 1 -0.75 0.75h-2.5a0.75 0.75 0 0 1 -0.75 -0.75v-0a0.75 0.75 0 0 1 0.75 -0.75z' },
];
const STAR_PARTS: readonly GlyphPart[] = [
  { kind: 'round', d: 'M12 3L14.53 9.12L21.13 9.63L16.09 13.93L17.64 20.37L12 16.9L6.36 20.37L7.91 13.93L2.87 9.63L9.47 9.12Z' },
];
const TREND_PARTS: readonly GlyphPart[] = [
  { kind: 'line', d: 'M3.2 17.2l5.6-5.6 3.9 3.9 6.4-6.4' },
  { kind: 'round', d: 'M14.6 6.4h5.4a.6.6 0 0 1 .6.6v5.4z' },
];
const USERCHECK_PARTS: readonly GlyphPart[] = [
  { kind: 'fill', d: 'M3.8 7.6a4.2 4.2 0 1 0 8.4 0a4.2 4.2 0 1 0 -8.4 0z' },
  { kind: 'fill', d: 'M2 20.8c0-3.7 2.7-6.2 6-6.2s6 2.5 6 6.2c0 .45-.35.8-.8.8H2.8c-.45 0-.8-.35-.8-.8z' },
  { kind: 'evenodd', d: 'M14.3 17.8a4.3 4.3 0 1 0 8.6 0a4.3 4.3 0 1 0 -8.6 0zM16.1 17.9l.95-.95 1.15 1.15 2.3-2.3.95.95-3.25 3.25z' },
];
const TICKET_PARTS: readonly GlyphPart[] = [
  { kind: 'evenodd', d: 'M4 5h16a2 2 0 0 1 2 2v2.8a2.2 2.2 0 0 0 0 4.4V17a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-2.8a2.2 2.2 0 0 0 0-4.4V7a2 2 0 0 1 2-2zM15 6.8h0a0.75 0.75 0 0 1 0.75 0.75v0.8a0.75 0.75 0 0 1 -0.75 0.75h-0a0.75 0.75 0 0 1 -0.75 -0.75v-0.8a0.75 0.75 0 0 1 0.75 -0.75zM15 10.85h0a0.75 0.75 0 0 1 0.75 0.75v0.8a0.75 0.75 0 0 1 -0.75 0.75h-0a0.75 0.75 0 0 1 -0.75 -0.75v-0.8a0.75 0.75 0 0 1 0.75 -0.75zM15 14.9h0a0.75 0.75 0 0 1 0.75 0.75v0.8a0.75 0.75 0 0 1 -0.75 0.75h-0a0.75 0.75 0 0 1 -0.75 -0.75v-0.8a0.75 0.75 0 0 1 0.75 -0.75z' },
];

function GlyphShape({ part, color }: { part: GlyphPart; color: string }) {
  if (part.kind === 'evenodd') return <path d={part.d} fill={color} fillRule="evenodd" clipRule="evenodd" />;
  if (part.kind === 'fill') return <path d={part.d} fill={color} />;
  if (part.kind === 'round') return <path d={part.d} fill={color} stroke={color} strokeWidth={1.6} strokeLinejoin="round" />;
  return <path d={part.d} fill="none" stroke={color} strokeWidth={2.8} strokeLinecap="round" strokeLinejoin="round" />;
}

function solidGlyph(name: string, parts: readonly GlyphPart[]): LucideIcon {
  const Glyph = forwardRef<SVGSVGElement, Omit<LucideProps, 'ref'>>(function SolidGlyph(props, ref) {
    // The stroke options of a lucide icon have no meaning for a solid drawing and must not reach the page.
    const { size = 24, color = 'currentColor', className, strokeWidth, absoluteStrokeWidth, nonScalingStroke, children, ...rest } = props;
    void strokeWidth;
    void absoluteStrokeWidth;
    void nonScalingStroke;
    const classes = ['lucide', 'app-solid-glyph', `lucide-solid-${name}`, className].filter(Boolean).join(' ');
    return (
      <svg ref={ref} xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" className={classes} {...rest}>
        {parts.map((part) => <GlyphShape color={color} key={part.d} part={part} />)}
        {children}
      </svg>
    );
  });
  Glyph.displayName = `SolidGlyph(${name})`;
  return Glyph as unknown as LucideIcon;
}

export const SolidClipboard = solidGlyph('clipboard', CLIPBOARD_PARTS);
export const SolidBell = solidGlyph('bell', BELL_PARTS);
export const SolidAlert = solidGlyph('alert', ALERT_PARTS);
export const SolidBulb = solidGlyph('bulb', BULB_PARTS);
export const SolidStar = solidGlyph('star', STAR_PARTS);
export const SolidTrend = solidGlyph('trend', TREND_PARTS);
export const SolidUserCheck = solidGlyph('user-check', USERCHECK_PARTS);
export const SolidTicket = solidGlyph('ticket', TICKET_PARTS);

/** Every solid drawing, by the class name it carries (lucide-solid-<name>), for tests and the rules document. */
export const SOLID_GLYPHS = {
  clipboard: SolidClipboard,
  bell: SolidBell,
  alert: SolidAlert,
  bulb: SolidBulb,
  star: SolidStar,
  trend: SolidTrend,
  'user-check': SolidUserCheck,
  ticket: SolidTicket,
} as const satisfies Record<string, LucideIcon>;
