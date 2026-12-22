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

// UI-ICONS-09 (owner, 22 Dec, "ارسمها"): solid drawings for the most used concepts, in the same soft rounded style.
// Each one carries the lucide class names of the outline drawing it replaces.
const ALERT_CIRCLE_PARTS: readonly GlyphPart[] = [
  { kind: 'evenodd', d: 'M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0zM12 6.4h0a1.05 1.05 0 0 1 1.05 1.05v5.3a1.05 1.05 0 0 1 -1.05 1.05h0a1.05 1.05 0 0 1 -1.05 -1.05v-5.3a1.05 1.05 0 0 1 1.05 -1.05zM10.7 16.9a1.3 1.3 0 1 0 2.6 0a1.3 1.3 0 1 0 -2.6 0z' },
];
const CHECK_CIRCLE_PARTS: readonly GlyphPart[] = [
  { kind: 'evenodd', d: 'M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0zM7.3 12.3l1.45-1.45 2.05 2.05 4.45-4.45 1.45 1.45-5.9 5.9z' },
];
const INFO_PARTS: readonly GlyphPart[] = [
  { kind: 'evenodd', d: 'M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0zM10.7 7.4a1.3 1.3 0 1 0 2.6 0a1.3 1.3 0 1 0 -2.6 0zM12 10.1h0a1.05 1.05 0 0 1 1.05 1.05v5.4a1.05 1.05 0 0 1 -1.05 1.05h0a1.05 1.05 0 0 1 -1.05 -1.05v-5.4a1.05 1.05 0 0 1 1.05 -1.05z' },
];
const USERS_PARTS: readonly GlyphPart[] = [
  { kind: 'fill', d: 'M5.3 7.6a3.7 3.7 0 1 0 7.4 0a3.7 3.7 0 1 0 -7.4 0z' },
  { kind: 'fill', d: 'M2.2 19.6c0-3.6 3-6.2 6.8-6.2s6.8 2.6 6.8 6.2c0 .5-.4.9-.9.9H3.1c-.5 0-.9-.4-.9-.9z' },
  { kind: 'fill', d: 'M14.2 8.3a2.9 2.9 0 1 0 5.8 0a2.9 2.9 0 1 0 -5.8 0z' },
  { kind: 'fill', d: 'M17.3 13.4c2.9.1 4.7 2.4 4.7 5.6 0 .55-.45 1-1 1h-3.4c.1-.3.1-.6.1-.9 0-2.4-.9-4.4-2.4-5.6.6-.07 1.3-.12 2-.1z' },
];
const USER_PARTS: readonly GlyphPart[] = [
  { kind: 'fill', d: 'M7.7 7.6a4.3 4.3 0 1 0 8.6 0a4.3 4.3 0 1 0 -8.6 0z' },
  { kind: 'fill', d: 'M3.8 20.6c0-4.1 3.7-7 8.2-7s8.2 2.9 8.2 7c0 .5-.4.9-.9.9H4.7c-.5 0-.9-.4-.9-.9z' },
];
const USER_PLUS_PARTS: readonly GlyphPart[] = [
  { kind: 'fill', d: 'M5 7.6a4 4 0 1 0 8 0a4 4 0 1 0 -8 0z' },
  { kind: 'fill', d: 'M1.8 20.6c0-3.9 3.2-6.8 7.2-6.8s7.2 2.9 7.2 6.8c0 .5-.4.9-.9.9H2.7c-.5 0-.9-.4-.9-.9z' },
  { kind: 'fill', d: 'M19.05 7h0a0.95 0.95 0 0 1 0.95 0.95v6.1a0.95 0.95 0 0 1 -0.95 0.95h0a0.95 0.95 0 0 1 -0.95 -0.95v-6.1a0.95 0.95 0 0 1 0.95 -0.95zM16 10.05h6.1a0.95 0.95 0 0 1 0.95 0.95v0a0.95 0.95 0 0 1 -0.95 0.95h-6.1a0.95 0.95 0 0 1 -0.95 -0.95v0a0.95 0.95 0 0 1 0.95 -0.95z' },
];
const WALLET_PARTS: readonly GlyphPart[] = [
  { kind: 'fill', d: 'M5.65 2.8h9.7a1.15 1.15 0 0 1 1.15 1.15v0a1.15 1.15 0 0 1 -1.15 1.15h-9.7a1.15 1.15 0 0 1 -1.15 -1.15v0a1.15 1.15 0 0 1 1.15 -1.15z' },
  { kind: 'evenodd', d: 'M5 6h14a3 3 0 0 1 3 3v8.5a3 3 0 0 1 -3 3h-14a3 3 0 0 1 -3 -3v-8.5a3 3 0 0 1 3 -3zM15.15 13.25a1.45 1.45 0 1 0 2.9 0a1.45 1.45 0 1 0 -2.9 0z' },
];
const BANKNOTE_PARTS: readonly GlyphPart[] = [
  { kind: 'evenodd', d: 'M4.1 5.5h15.8a2.6 2.6 0 0 1 2.6 2.6v7.8a2.6 2.6 0 0 1 -2.6 2.6h-15.8a2.6 2.6 0 0 1 -2.6 -2.6v-7.8a2.6 2.6 0 0 1 2.6 -2.6zM8.9 12a3.1 3.1 0 1 0 6.2 0a3.1 3.1 0 1 0 -6.2 0zM4.65 12a1.05 1.05 0 1 0 2.1 0a1.05 1.05 0 1 0 -2.1 0zM17.25 12a1.05 1.05 0 1 0 2.1 0a1.05 1.05 0 1 0 -2.1 0z' },
];
const CREDIT_CARD_PARTS: readonly GlyphPart[] = [
  { kind: 'evenodd', d: 'M4.8 4.5h14.4a2.8 2.8 0 0 1 2.8 2.8v9.4a2.8 2.8 0 0 1 -2.8 2.8h-14.4a2.8 2.8 0 0 1 -2.8 -2.8v-9.4a2.8 2.8 0 0 1 2.8 -2.8zM2 8.4h20v2.3H2zM6.15 14.3h3.3a0.95 0.95 0 0 1 0.95 0.95v0a0.95 0.95 0 0 1 -0.95 0.95h-3.3a0.95 0.95 0 0 1 -0.95 -0.95v0a0.95 0.95 0 0 1 0.95 -0.95z' },
];
const RECEIPT_PARTS: readonly GlyphPart[] = [
  { kind: 'evenodd', d: 'M5 2.5h14a1.5 1.5 0 0 1 1.5 1.5v17l-2.83-1.5-2.83 1.5-2.84-1.5-2.84 1.5-2.83-1.5-2.83 1.5V4A1.5 1.5 0 0 1 5 2.5zM8.45 6.6h7.1a0.95 0.95 0 0 1 0.95 0.95v0a0.95 0.95 0 0 1 -0.95 0.95h-7.1a0.95 0.95 0 0 1 -0.95 -0.95v0a0.95 0.95 0 0 1 0.95 -0.95zM8.45 10.3h7.1a0.95 0.95 0 0 1 0.95 0.95v0a0.95 0.95 0 0 1 -0.95 0.95h-7.1a0.95 0.95 0 0 1 -0.95 -0.95v0a0.95 0.95 0 0 1 0.95 -0.95zM8.45 14h3.6a0.95 0.95 0 0 1 0.95 0.95v0a0.95 0.95 0 0 1 -0.95 0.95h-3.6a0.95 0.95 0 0 1 -0.95 -0.95v0a0.95 0.95 0 0 1 0.95 -0.95z' },
];
const SHIELD_CHECK_PARTS: readonly GlyphPart[] = [
  { kind: 'evenodd', d: 'M12 2l7.6 2.9c.55.2.9.75.9 1.3v5.1c0 5-3.4 9.2-8.1 10.6-.27.08-.53.08-.8 0C6.9 20.5 3.5 16.3 3.5 11.3V6.2c0-.55.35-1.1.9-1.3zM8.3 11.7l1.45-1.45 1.85 1.85 3.9-3.9 1.45 1.45-5.35 5.35z' },
];
const CALENDAR_PARTS: readonly GlyphPart[] = [
  { kind: 'fill', d: 'M7.7 1.6h0a1.1 1.1 0 0 1 1.1 1.1v2.4a1.1 1.1 0 0 1 -1.1 1.1h0a1.1 1.1 0 0 1 -1.1 -1.1v-2.4a1.1 1.1 0 0 1 1.1 -1.1zM16.3 1.6h0a1.1 1.1 0 0 1 1.1 1.1v2.4a1.1 1.1 0 0 1 -1.1 1.1h0a1.1 1.1 0 0 1 -1.1 -1.1v-2.4a1.1 1.1 0 0 1 1.1 -1.1z' },
  { kind: 'evenodd', d: 'M5.5 4.4h13a3 3 0 0 1 3 3v11.1a3 3 0 0 1 -3 3h-13a3 3 0 0 1 -3 -3v-11.1a3 3 0 0 1 3 -3zM6.7 10.2h1.4a0.7 0.7 0 0 1 0.7 0.7v1.4a0.7 0.7 0 0 1 -0.7 0.7h-1.4a0.7 0.7 0 0 1 -0.7 -0.7v-1.4a0.7 0.7 0 0 1 0.7 -0.7zM11.3 10.2h1.4a0.7 0.7 0 0 1 0.7 0.7v1.4a0.7 0.7 0 0 1 -0.7 0.7h-1.4a0.7 0.7 0 0 1 -0.7 -0.7v-1.4a0.7 0.7 0 0 1 0.7 -0.7zM15.9 10.2h1.4a0.7 0.7 0 0 1 0.7 0.7v1.4a0.7 0.7 0 0 1 -0.7 0.7h-1.4a0.7 0.7 0 0 1 -0.7 -0.7v-1.4a0.7 0.7 0 0 1 0.7 -0.7zM6.7 15h1.4a0.7 0.7 0 0 1 0.7 0.7v1.4a0.7 0.7 0 0 1 -0.7 0.7h-1.4a0.7 0.7 0 0 1 -0.7 -0.7v-1.4a0.7 0.7 0 0 1 0.7 -0.7zM11.3 15h1.4a0.7 0.7 0 0 1 0.7 0.7v1.4a0.7 0.7 0 0 1 -0.7 0.7h-1.4a0.7 0.7 0 0 1 -0.7 -0.7v-1.4a0.7 0.7 0 0 1 0.7 -0.7z' },
];
const CALENDAR_CHECK_PARTS: readonly GlyphPart[] = [
  { kind: 'fill', d: 'M7.7 1.6h0a1.1 1.1 0 0 1 1.1 1.1v2.4a1.1 1.1 0 0 1 -1.1 1.1h0a1.1 1.1 0 0 1 -1.1 -1.1v-2.4a1.1 1.1 0 0 1 1.1 -1.1zM16.3 1.6h0a1.1 1.1 0 0 1 1.1 1.1v2.4a1.1 1.1 0 0 1 -1.1 1.1h0a1.1 1.1 0 0 1 -1.1 -1.1v-2.4a1.1 1.1 0 0 1 1.1 -1.1z' },
  { kind: 'evenodd', d: 'M5.5 4.4h13a3 3 0 0 1 3 3v11.1a3 3 0 0 1 -3 3h-13a3 3 0 0 1 -3 -3v-11.1a3 3 0 0 1 3 -3zM7.9 14.3l1.45-1.45 1.85 1.85 3.9-3.9 1.45 1.45-5.35 5.35z' },
];
const BUILDING_PARTS: readonly GlyphPart[] = [
  { kind: 'evenodd', d: 'M6.5 2.6h8a2 2 0 0 1 2 2V9h1.5a2 2 0 0 1 2 2v9.5a1 1 0 0 1-1 1H5.5a1 1 0 0 1-1-1V4.6a2 2 0 0 1 2-2zM7.9 5.6h1.2a0.5 0.5 0 0 1 0.5 0.5v1.2a0.5 0.5 0 0 1 -0.5 0.5h-1.2a0.5 0.5 0 0 1 -0.5 -0.5v-1.2a0.5 0.5 0 0 1 0.5 -0.5zM11.9 5.6h1.2a0.5 0.5 0 0 1 0.5 0.5v1.2a0.5 0.5 0 0 1 -0.5 0.5h-1.2a0.5 0.5 0 0 1 -0.5 -0.5v-1.2a0.5 0.5 0 0 1 0.5 -0.5zM7.9 9.6h1.2a0.5 0.5 0 0 1 0.5 0.5v1.2a0.5 0.5 0 0 1 -0.5 0.5h-1.2a0.5 0.5 0 0 1 -0.5 -0.5v-1.2a0.5 0.5 0 0 1 0.5 -0.5zM11.9 9.6h1.2a0.5 0.5 0 0 1 0.5 0.5v1.2a0.5 0.5 0 0 1 -0.5 0.5h-1.2a0.5 0.5 0 0 1 -0.5 -0.5v-1.2a0.5 0.5 0 0 1 0.5 -0.5zM7.9 13.6h1.2a0.5 0.5 0 0 1 0.5 0.5v1.2a0.5 0.5 0 0 1 -0.5 0.5h-1.2a0.5 0.5 0 0 1 -0.5 -0.5v-1.2a0.5 0.5 0 0 1 0.5 -0.5zM11.9 13.6h1.2a0.5 0.5 0 0 1 0.5 0.5v1.2a0.5 0.5 0 0 1 -0.5 0.5h-1.2a0.5 0.5 0 0 1 -0.5 -0.5v-1.2a0.5 0.5 0 0 1 0.5 -0.5zM17.35 12.6h0.9a0.45 0.45 0 0 1 0.45 0.45v0.9a0.45 0.45 0 0 1 -0.45 0.45h-0.9a0.45 0.45 0 0 1 -0.45 -0.45v-0.9a0.45 0.45 0 0 1 0.45 -0.45zM17.35 16.2h0.9a0.45 0.45 0 0 1 0.45 0.45v0.9a0.45 0.45 0 0 1 -0.45 0.45h-0.9a0.45 0.45 0 0 1 -0.45 -0.45v-0.9a0.45 0.45 0 0 1 0.45 -0.45zM9.2 21.5v-2.9a.6.6 0 0 1 .6-.6h1.4a.6.6 0 0 1 .6.6v2.9z' },
];
const PACKAGE_PARTS: readonly GlyphPart[] = [
  { kind: 'evenodd', d: 'M12 2.2l8.6 4.3c.55.27.9.83.9 1.45v8.1c0 .62-.35 1.18-.9 1.45L12 21.8l-8.6-4.3c-.55-.27-.9-.83-.9-1.45v-8.1c0-.62.35-1.18.9-1.45zM3.95 7.25l.62-1.24L12 9.73l7.43-3.72.62 1.24-7.35 3.68v9.67h-1.4v-9.67z' },
];
const GIFT_PARTS: readonly GlyphPart[] = [
  { kind: 'fill', d: 'M12 7.1C11 4.4 8.8 2.9 7.2 3.6c-1.3.6-1.1 2.6.6 3.5zM12 7.1c1-2.7 3.2-4.2 4.8-3.5 1.3.6 1.1 2.6-.6 3.5z' },
  { kind: 'evenodd', d: 'M4.1 7.2h15.8a1.6 1.6 0 0 1 1.6 1.6v1a1.6 1.6 0 0 1 -1.6 1.6h-15.8a1.6 1.6 0 0 1 -1.6 -1.6v-1a1.6 1.6 0 0 1 1.6 -1.6zM11.15 7.2h1.7v4.2h-1.7z' },
  { kind: 'evenodd', d: 'M5.5 12.2h13a2 2 0 0 1 2 2v5.3a2 2 0 0 1 -2 2h-13a2 2 0 0 1 -2 -2v-5.3a2 2 0 0 1 2 -2zM11.15 12.2h1.7v9.3h-1.7z' },
];
const SMARTPHONE_PARTS: readonly GlyphPart[] = [
  { kind: 'evenodd', d: 'M8.8 1.8h6.4a3 3 0 0 1 3 3v14.4a3 3 0 0 1 -3 3h-6.4a3 3 0 0 1 -3 -3v-14.4a3 3 0 0 1 3 -3zM10.75 18.2h2.5a0.75 0.75 0 0 1 0.75 0.75v0a0.75 0.75 0 0 1 -0.75 0.75h-2.5a0.75 0.75 0 0 1 -0.75 -0.75v0a0.75 0.75 0 0 1 0.75 -0.75zM11.15 3.6h1.7a0.55 0.55 0 0 1 0.55 0.55v0a0.55 0.55 0 0 1 -0.55 0.55h-1.7a0.55 0.55 0 0 1 -0.55 -0.55v0a0.55 0.55 0 0 1 0.55 -0.55z' },
];
const DASHBOARD_PARTS: readonly GlyphPart[] = [
  { kind: 'fill', d: 'M5.2 3h3.6a2.2 2.2 0 0 1 2.2 2.2v5.6a2.2 2.2 0 0 1 -2.2 2.2h-3.6a2.2 2.2 0 0 1 -2.2 -2.2v-5.6a2.2 2.2 0 0 1 2.2 -2.2zM15.2 3h3.6a2.2 2.2 0 0 1 2.2 2.2v1.6a2.2 2.2 0 0 1 -2.2 2.2h-3.6a2.2 2.2 0 0 1 -2.2 -2.2v-1.6a2.2 2.2 0 0 1 2.2 -2.2zM15.2 11h3.6a2.2 2.2 0 0 1 2.2 2.2v5.6a2.2 2.2 0 0 1 -2.2 2.2h-3.6a2.2 2.2 0 0 1 -2.2 -2.2v-5.6a2.2 2.2 0 0 1 2.2 -2.2zM5.2 15h3.6a2.2 2.2 0 0 1 2.2 2.2v1.6a2.2 2.2 0 0 1 -2.2 2.2h-3.6a2.2 2.2 0 0 1 -2.2 -2.2v-1.6a2.2 2.2 0 0 1 2.2 -2.2z' },
];

// UI-ICONS-10 (owner, 22 Dec, "استمر"): the next most used concepts, drawn solid in the same soft rounded style.
const ARCHIVE_PARTS: readonly GlyphPart[] = [
  { kind: 'fill', d: 'M3.5 3h17a1.5 1.5 0 0 1 1.5 1.5v2a1.5 1.5 0 0 1 -1.5 1.5h-17a1.5 1.5 0 0 1 -1.5 -1.5v-2a1.5 1.5 0 0 1 1.5 -1.5z' },
  { kind: 'evenodd', d: 'M3.5 9.5h17v9a2 2 0 0 1 -2 2h-13a2 2 0 0 1 -2 -2zM10.5 12h3a0.9 0.9 0 0 1 0.9 0.9v0a0.9 0.9 0 0 1 -0.9 0.9h-3a0.9 0.9 0 0 1 -0.9 -0.9v0a0.9 0.9 0 0 1 0.9 -0.9z' },
];
const CALENDAR_CLOCK_PARTS: readonly GlyphPart[] = [
  { kind: 'fill', d: 'M7.7 1.6h0a1.1 1.1 0 0 1 1.1 1.1v2.4a1.1 1.1 0 0 1 -1.1 1.1h0a1.1 1.1 0 0 1 -1.1 -1.1v-2.4a1.1 1.1 0 0 1 1.1 -1.1zM16.3 1.6h0a1.1 1.1 0 0 1 1.1 1.1v2.4a1.1 1.1 0 0 1 -1.1 1.1h0a1.1 1.1 0 0 1 -1.1 -1.1v-2.4a1.1 1.1 0 0 1 1.1 -1.1z' },
  { kind: 'evenodd', d: 'M5.5 4.4h11.5a3 3 0 0 1 3 3v10a3 3 0 0 1 -3 3h-11.5a3 3 0 0 1 -3 -3v-10a3 3 0 0 1 3 -3zM11.3 17.6a6.3 6.3 0 1 0 12.6 0a6.3 6.3 0 1 0 -12.6 0z' },
  { kind: 'evenodd', d: 'M12.6 17.6a5 5 0 1 0 10 0a5 5 0 1 0 -10 0zM16.9 14.7h1.4v2.9h2.1v1.4h-3.5z' },
];
const CALENDAR_PLUS_PARTS: readonly GlyphPart[] = [
  { kind: 'fill', d: 'M7.7 1.6h0a1.1 1.1 0 0 1 1.1 1.1v2.4a1.1 1.1 0 0 1 -1.1 1.1h0a1.1 1.1 0 0 1 -1.1 -1.1v-2.4a1.1 1.1 0 0 1 1.1 -1.1zM16.3 1.6h0a1.1 1.1 0 0 1 1.1 1.1v2.4a1.1 1.1 0 0 1 -1.1 1.1h0a1.1 1.1 0 0 1 -1.1 -1.1v-2.4a1.1 1.1 0 0 1 1.1 -1.1z' },
  { kind: 'evenodd', d: 'M5.5 4.4h13a3 3 0 0 1 3 3v11.1a3 3 0 0 1 -3 3h-13a3 3 0 0 1 -3 -3v-11.1a3 3 0 0 1 3 -3zM11 10h2v3.2h3.2v2h-3.2v3.2h-2v-3.2h-3.2v-2h3.2z' },
];
const CAMERA_PARTS: readonly GlyphPart[] = [
  { kind: 'evenodd', d: 'M8.6 3.8h6.8l1.6 2.4h2.5a2.5 2.5 0 0 1 2.5 2.5v9a2.5 2.5 0 0 1 -2.5 2.5h-15a2.5 2.5 0 0 1 -2.5 -2.5v-9a2.5 2.5 0 0 1 2.5 -2.5h2.5zM7.7 13.1a4.3 4.3 0 1 0 8.6 0a4.3 4.3 0 1 0 -8.6 0zM9.6 13.1a2.4 2.4 0 1 0 4.8 0a2.4 2.4 0 1 0 -4.8 0z' },
];
const IMAGE_PLUS_PARTS: readonly GlyphPart[] = [
  { kind: 'evenodd', d: 'M4.6 3.5h11.8a2.6 2.6 0 0 1 2.6 2.6v9.8a2.6 2.6 0 0 1 -2.6 2.6h-11.8a2.6 2.6 0 0 1 -2.6 -2.6v-9.8a2.6 2.6 0 0 1 2.6 -2.6zM5.6 8.4a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0 -3.2 0zM4.6 16.4l3.9-4.8 3.6 4.8zM12.8 17.8a5.6 5.6 0 1 0 11.2 0a5.6 5.6 0 1 0 -11.2 0z' },
  { kind: 'evenodd', d: 'M14 17.8a4.4 4.4 0 1 0 8.8 0a4.4 4.4 0 1 0 -8.8 0zM17.65 15.2h1.5v1.85h1.85v1.5h-1.85v1.85h-1.5v-1.85h-1.85v-1.5h1.85z' },
];
const QR_CODE_PARTS: readonly GlyphPart[] = [
  { kind: 'evenodd', d: 'M4.3 2.5h3.8a1.8 1.8 0 0 1 1.8 1.8v3.8a1.8 1.8 0 0 1 -1.8 1.8h-3.8a1.8 1.8 0 0 1 -1.8 -1.8v-3.8a1.8 1.8 0 0 1 1.8 -1.8zM4.9 4.2h2.6a0.7 0.7 0 0 1 0.7 0.7v2.6a0.7 0.7 0 0 1 -0.7 0.7h-2.6a0.7 0.7 0 0 1 -0.7 -0.7v-2.6a0.7 0.7 0 0 1 0.7 -0.7zM5.8 5.4h0.8a0.4 0.4 0 0 1 0.4 0.4v0.8a0.4 0.4 0 0 1 -0.4 0.4h-0.8a0.4 0.4 0 0 1 -0.4 -0.4v-0.8a0.4 0.4 0 0 1 0.4 -0.4zM15.9 2.5h3.8a1.8 1.8 0 0 1 1.8 1.8v3.8a1.8 1.8 0 0 1 -1.8 1.8h-3.8a1.8 1.8 0 0 1 -1.8 -1.8v-3.8a1.8 1.8 0 0 1 1.8 -1.8zM16.5 4.2h2.6a0.7 0.7 0 0 1 0.7 0.7v2.6a0.7 0.7 0 0 1 -0.7 0.7h-2.6a0.7 0.7 0 0 1 -0.7 -0.7v-2.6a0.7 0.7 0 0 1 0.7 -0.7zM17.4 5.4h0.8a0.4 0.4 0 0 1 0.4 0.4v0.8a0.4 0.4 0 0 1 -0.4 0.4h-0.8a0.4 0.4 0 0 1 -0.4 -0.4v-0.8a0.4 0.4 0 0 1 0.4 -0.4zM4.3 14.1h3.8a1.8 1.8 0 0 1 1.8 1.8v3.8a1.8 1.8 0 0 1 -1.8 1.8h-3.8a1.8 1.8 0 0 1 -1.8 -1.8v-3.8a1.8 1.8 0 0 1 1.8 -1.8zM4.9 15.8h2.6a0.7 0.7 0 0 1 0.7 0.7v2.6a0.7 0.7 0 0 1 -0.7 0.7h-2.6a0.7 0.7 0 0 1 -0.7 -0.7v-2.6a0.7 0.7 0 0 1 0.7 -0.7zM5.8 17h0.8a0.4 0.4 0 0 1 0.4 0.4v0.8a0.4 0.4 0 0 1 -0.4 0.4h-0.8a0.4 0.4 0 0 1 -0.4 -0.4v-0.8a0.4 0.4 0 0 1 0.4 -0.4z' },
  { kind: 'fill', d: 'M14.9 14.1h1.6a0.8 0.8 0 0 1 0.8 0.8v1.6a0.8 0.8 0 0 1 -0.8 0.8h-1.6a0.8 0.8 0 0 1 -0.8 -0.8v-1.6a0.8 0.8 0 0 1 0.8 -0.8zM19.1 18.3h1.6a0.8 0.8 0 0 1 0.8 0.8v1.6a0.8 0.8 0 0 1 -0.8 0.8h-1.6a0.8 0.8 0 0 1 -0.8 -0.8v-1.6a0.8 0.8 0 0 1 0.8 -0.8zM14.9 18.3h1.6a0.8 0.8 0 0 1 0.8 0.8v1.6a0.8 0.8 0 0 1 -0.8 0.8h-1.6a0.8 0.8 0 0 1 -0.8 -0.8v-1.6a0.8 0.8 0 0 1 0.8 -0.8z' },
];
const BAR_CHART_PARTS: readonly GlyphPart[] = [
  { kind: 'fill', d: 'M5.1 12h1a1.6 1.6 0 0 1 1.6 1.6v5.8a1.6 1.6 0 0 1 -1.6 1.6h-1a1.6 1.6 0 0 1 -1.6 -1.6v-5.8a1.6 1.6 0 0 1 1.6 -1.6zM11.5 3.5h1a1.6 1.6 0 0 1 1.6 1.6v14.3a1.6 1.6 0 0 1 -1.6 1.6h-1a1.6 1.6 0 0 1 -1.6 -1.6v-14.3a1.6 1.6 0 0 1 1.6 -1.6zM17.9 8h1a1.6 1.6 0 0 1 1.6 1.6v9.8a1.6 1.6 0 0 1 -1.6 1.6h-1a1.6 1.6 0 0 1 -1.6 -1.6v-9.8a1.6 1.6 0 0 1 1.6 -1.6z' },
];
const SHIELD_ALERT_PARTS: readonly GlyphPart[] = [
  { kind: 'evenodd', d: 'M12 2l7.6 2.9c.55.2.9.75.9 1.3v5.1c0 5-3.4 9.2-8.1 10.6-.27.08-.53.08-.8 0C6.9 20.5 3.5 16.3 3.5 11.3V6.2c0-.55.35-1.1.9-1.3zM12 7.2h0a1.05 1.05 0 0 1 1.05 1.05v3.6a1.05 1.05 0 0 1 -1.05 1.05h0a1.05 1.05 0 0 1 -1.05 -1.05v-3.6a1.05 1.05 0 0 1 1.05 -1.05zM10.75 15.9a1.25 1.25 0 1 0 2.5 0a1.25 1.25 0 1 0 -2.5 0z' },
];
const LAYOUT_GRID_PARTS: readonly GlyphPart[] = [
  { kind: 'fill', d: 'M5.2 3h3.6a2.2 2.2 0 0 1 2.2 2.2v3.6a2.2 2.2 0 0 1 -2.2 2.2h-3.6a2.2 2.2 0 0 1 -2.2 -2.2v-3.6a2.2 2.2 0 0 1 2.2 -2.2zM15.2 3h3.6a2.2 2.2 0 0 1 2.2 2.2v3.6a2.2 2.2 0 0 1 -2.2 2.2h-3.6a2.2 2.2 0 0 1 -2.2 -2.2v-3.6a2.2 2.2 0 0 1 2.2 -2.2zM5.2 13h3.6a2.2 2.2 0 0 1 2.2 2.2v3.6a2.2 2.2 0 0 1 -2.2 2.2h-3.6a2.2 2.2 0 0 1 -2.2 -2.2v-3.6a2.2 2.2 0 0 1 2.2 -2.2zM15.2 13h3.6a2.2 2.2 0 0 1 2.2 2.2v3.6a2.2 2.2 0 0 1 -2.2 2.2h-3.6a2.2 2.2 0 0 1 -2.2 -2.2v-3.6a2.2 2.2 0 0 1 2.2 -2.2z' },
];
const MESSAGE_TEXT_PARTS: readonly GlyphPart[] = [
  { kind: 'evenodd', d: 'M5 3h14a3 3 0 0 1 3 3v9a3 3 0 0 1 -3 3h-9.2l-4.3 3.3c-.66.5-1.6.03-1.6-.8V6a3 3 0 0 1 3 -3zM8.1 7.5h7.8a0.9 0.9 0 0 1 0.9 0.9v0a0.9 0.9 0 0 1 -0.9 0.9h-7.8a0.9 0.9 0 0 1 -0.9 -0.9v0a0.9 0.9 0 0 1 0.9 -0.9zM8.1 11.3h4.4a0.9 0.9 0 0 1 0.9 0.9v0a0.9 0.9 0 0 1 -0.9 0.9h-4.4a0.9 0.9 0 0 1 -0.9 -0.9v0a0.9 0.9 0 0 1 0.9 -0.9z' },
];
const TAGS_PARTS: readonly GlyphPart[] = [
  { kind: 'evenodd', d: 'M2.5 4.5a2 2 0 0 1 2-2h6.2c.53 0 1.04.21 1.41.59l7.3 7.3a2 2 0 0 1 0 2.82l-6.2 6.2a2 2 0 0 1 -2.82 0l-7.3-7.3A2 2 0 0 1 2.5 10.7zM5.8 7.3a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0 -3 0z' },
  { kind: 'line', d: 'M15.4 3.4l5.6 5.6c.95.95.95 2.5 0 3.45l-5.4 5.4' },
];
const PRINTER_PARTS: readonly GlyphPart[] = [
  { kind: 'fill', d: 'M7.7 2.5h8.6a1.2 1.2 0 0 1 1.2 1.2v2.4a1.2 1.2 0 0 1 -1.2 1.2h-8.6a1.2 1.2 0 0 1 -1.2 -1.2v-2.4a1.2 1.2 0 0 1 1.2 -1.2z' },
  { kind: 'evenodd', d: 'M4.5 8.4h15a2.5 2.5 0 0 1 2.5 2.5v5.6a2.5 2.5 0 0 1 -2.5 2.5h-15a2.5 2.5 0 0 1 -2.5 -2.5v-5.6a2.5 2.5 0 0 1 2.5 -2.5zM6.4 13h11.2a0.8 0.8 0 0 1 0.8 0.8v4.4a0.8 0.8 0 0 1 -0.8 0.8h-11.2a0.8 0.8 0 0 1 -0.8 -0.8v-4.4a0.8 0.8 0 0 1 0.8 -0.8zM16.85 11.4a0.95 0.95 0 1 0 1.9 0a0.95 0.95 0 1 0 -1.9 0z' },
  { kind: 'fill', d: 'M8 14.3h8a1 1 0 0 1 1 1v5.2a1 1 0 0 1 -1 1h-8a1 1 0 0 1 -1 -1v-5.2a1 1 0 0 1 1 -1z' },
];
const LOCK_PARTS: readonly GlyphPart[] = [
  { kind: 'line', d: 'M7.6 10.6V7.6a4.4 4.4 0 0 1 8.8 0v3' },
  { kind: 'evenodd', d: 'M6.5 10h11a3 3 0 0 1 3 3v6a3 3 0 0 1 -3 3h-11a3 3 0 0 1 -3 -3v-6a3 3 0 0 1 3 -3zM12 13.6h0a1.2 1.2 0 0 1 1.2 1.2v2.4a1.2 1.2 0 0 1 -1.2 1.2h0a1.2 1.2 0 0 1 -1.2 -1.2v-2.4a1.2 1.2 0 0 1 1.2 -1.2z' },
];
const CLOCK_PARTS: readonly GlyphPart[] = [
  { kind: 'evenodd', d: 'M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0zM11.05 6.4h1.9v4.65h4.25v1.9h-6.15z' },
];
const FILE_TEXT_PARTS: readonly GlyphPart[] = [
  { kind: 'evenodd', d: 'M6.2 2h7.9c.53 0 1.04.21 1.41.59l4.9 4.9c.38.37.59.88.59 1.41v10.9a2.2 2.2 0 0 1 -2.2 2.2H6.2a2.2 2.2 0 0 1 -2.2 -2.2V4.2A2.2 2.2 0 0 1 6.2 2zM14.2 3.6v3.6a.8.8 0 0 0 .8.8h3.6zM8.7 8.3h1.2a0.9 0.9 0 0 1 0.9 0.9v0a0.9 0.9 0 0 1 -0.9 0.9h-1.2a0.9 0.9 0 0 1 -0.9 -0.9v0a0.9 0.9 0 0 1 0.9 -0.9zM8.7 12.1h6.6a0.9 0.9 0 0 1 0.9 0.9v0a0.9 0.9 0 0 1 -0.9 0.9h-6.6a0.9 0.9 0 0 1 -0.9 -0.9v0a0.9 0.9 0 0 1 0.9 -0.9zM8.7 15.9h6.6a0.9 0.9 0 0 1 0.9 0.9v0a0.9 0.9 0 0 1 -0.9 0.9h-6.6a0.9 0.9 0 0 1 -0.9 -0.9v0a0.9 0.9 0 0 1 0.9 -0.9z' },
];
const STORE_PARTS: readonly GlyphPart[] = [
  { kind: 'fill', d: 'M4.4 2.8h15.2c.5 0 .95.3 1.15.75l1.95 4.4a3 3 0 0 1 -5.6 2 3 3 0 0 1 -4.6 .4 3 3 0 0 1 -4.6 -.4a3 3 0 0 1 -5.6 -2l1.95-4.4c.2-.45.65-.75 1.15-.75z' },
  { kind: 'evenodd', d: 'M3.8 11.8c1.2.45 2.5.3 3.5-.35 1.35.85 3.1 1 4.7.4 1.6.6 3.35.45 4.7-.4 1 .65 2.3.8 3.5.35V20a1.6 1.6 0 0 1 -1.6 1.6H5.4A1.6 1.6 0 0 1 3.8 20zM9.9 21.6v-5.3a.9.9 0 0 1 .9 -.9h2.4a.9.9 0 0 1 .9 .9v5.3z' },
];
const PHONE_PARTS: readonly GlyphPart[] = [
  { kind: 'round', d: 'M13.83 16.57a1 1 0 0 0 1.21-.3l.36-.47A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.47.35a1 1 0 0 0-.29 1.23 14 14 0 0 0 6.39 6.38z' },
];
const KEY_PARTS: readonly GlyphPart[] = [
  { kind: 'evenodd', d: 'M2.59 17.41A2 2 0 0 0 2 18.83V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.17a2 2 0 0 0 1.41-.59l.81-.81A6.5 6.5 0 1 0 8.4 9.4zM14.7 7.6a1.7 1.7 0 1 0 3.4 0a1.7 1.7 0 1 0 -3.4 0z' },
];
const SPARKLES_PARTS: readonly GlyphPart[] = [
  { kind: 'round', d: 'M10 2.8c.4 3.9 2.6 6.1 6.5 6.5-3.9.4-6.1 2.6-6.5 6.5-.4-3.9-2.6-6.1-6.5-6.5 3.9-.4 6.1-2.6 6.5-6.5z' },
  { kind: 'round', d: 'M18 13.2c.22 2.1 1.1 3 3.2 3.2-2.1.22-3 1.1-3.2 3.2-.22-2.1-1.1-3-3.2-3.2 2.1-.22 3-1.1 3.2-3.2z' },
  { kind: 'fill', d: 'M19 2.4c.1 1.1.7 1.7 1.8 1.8-1.1.1-1.7.7-1.8 1.8-.1-1.1-.7-1.7-1.8-1.8 1.1-.1 1.7-.7 1.8-1.8z' },
];
const ZAP_PARTS: readonly GlyphPart[] = [
  { kind: 'round', d: 'M13.6 2.4L4.6 13.6h6.6l-.9 8 9.1-11.3h-6.6z' },
];
const ID_CARD_PARTS: readonly GlyphPart[] = [
  { kind: 'evenodd', d: 'M4.6 4.5h14.8a2.6 2.6 0 0 1 2.6 2.6v9.8a2.6 2.6 0 0 1 -2.6 2.6h-14.8a2.6 2.6 0 0 1 -2.6 -2.6v-9.8a2.6 2.6 0 0 1 2.6 -2.6zM5.8 10.4a2.2 2.2 0 1 0 4.4 0a2.2 2.2 0 1 0 -4.4 0zM4.7 16.9c.4-2 1.8-3.1 3.3-3.1s2.9 1.1 3.3 3.1zM14.3 8.7h3.4a0.9 0.9 0 0 1 0.9 0.9v0a0.9 0.9 0 0 1 -0.9 0.9h-3.4a0.9 0.9 0 0 1 -0.9 -0.9v0a0.9 0.9 0 0 1 0.9 -0.9zM14.3 12.5h2a0.9 0.9 0 0 1 0.9 0.9v0a0.9 0.9 0 0 1 -0.9 0.9h-2a0.9 0.9 0 0 1 -0.9 -0.9v0a0.9 0.9 0 0 1 0.9 -0.9z' },
];
const PLAY_CIRCLE_PARTS: readonly GlyphPart[] = [
  { kind: 'evenodd', d: 'M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0zM10 7.9c0-.6.66-.96 1.16-.64l5.4 3.88c.45.32.45 1 0 1.32l-5.4 3.88c-.5.32-1.16-.04-1.16-.64z' },
];

const USER_ROUND_CHECK_PARTS: readonly GlyphPart[] = [
  { kind: 'fill', d: 'M4.6 7.6a4.3 4.3 0 1 0 8.6 0a4.3 4.3 0 1 0 -8.6 0z' },
  { kind: 'fill', d: 'M1 20.6c0-4.1 3.6-7 7.9-7s7.9 2.9 7.9 7c0 .5-.4.9-.9.9H1.9c-.5 0-.9-.4-.9-.9z' },
  { kind: 'line', d: 'M15.9 10.4l2.2 2.2 4.3-4.3' },
];

// UI-ICONS-11 (owner, 22 Dec, "استمر"): the rest of the concept icons with a page or a section of their own.
const SEND_PARTS: readonly GlyphPart[] = [
  { kind: 'round', d: 'M21 3L3.4 9.9c-.8.3-.75 1.45.07 1.7l6.6 2.1 2.1 6.6c.25.82 1.4.87 1.7.07z' },
];
const BAN_PARTS: readonly GlyphPart[] = [
  { kind: 'evenodd', d: 'M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0zM4.8 12a7.2 7.2 0 1 0 14.4 0a7.2 7.2 0 1 0 -14.4 0z' },
  { kind: 'fill', d: 'M7.02 5.18L18.82 16.98L16.98 18.82L5.18 7.02z' },
];
const ARCHIVE_RESTORE_PARTS: readonly GlyphPart[] = [
  { kind: 'fill', d: 'M3.5 3h17a1.5 1.5 0 0 1 1.5 1.5v2a1.5 1.5 0 0 1 -1.5 1.5h-17a1.5 1.5 0 0 1 -1.5 -1.5v-2a1.5 1.5 0 0 1 1.5 -1.5z' },
  { kind: 'evenodd', d: 'M3.5 9.5h17v9a2 2 0 0 1 -2 2h-13a2 2 0 0 1 -2 -2zM12 11.2l3.4 3.4h-2.25v3.9h-2.3v-3.9H8.6z' },
];
const LIBRARY_PARTS: readonly GlyphPart[] = [
  { kind: 'fill', d: 'M4.2 3.5h1.6a1.2 1.2 0 0 1 1.2 1.2v15.1a1.2 1.2 0 0 1 -1.2 1.2h-1.6a1.2 1.2 0 0 1 -1.2 -1.2v-15.1a1.2 1.2 0 0 1 1.2 -1.2zM9.8 3.5h1.6a1.2 1.2 0 0 1 1.2 1.2v15.1a1.2 1.2 0 0 1 -1.2 1.2h-1.6a1.2 1.2 0 0 1 -1.2 -1.2v-15.1a1.2 1.2 0 0 1 1.2 -1.2z' },
  { kind: 'round', d: 'M14.4 5.7l3.3-.95 4.5 15.6-3.3.95z' },
];
const FOLDER_TREE_PARTS: readonly GlyphPart[] = [
  { kind: 'fill', d: 'M13 3h2.6l1.2 1.3H20a1.5 1.5 0 0 1 1.5 1.5v3.4A1.5 1.5 0 0 1 20 10.7h-7a1.5 1.5 0 0 1 -1.5 -1.5V4.5A1.5 1.5 0 0 1 13 3zM13 13.3h2.6l1.2 1.3H20a1.5 1.5 0 0 1 1.5 1.5v3.4A1.5 1.5 0 0 1 20 21h-7a1.5 1.5 0 0 1 -1.5 -1.5v-4.7A1.5 1.5 0 0 1 13 13.3z' },
  { kind: 'line', d: 'M4 3.4v12.4a1.8 1.8 0 0 0 1.8 1.8h3.6M4 7h5.4' },
];
const SCROLL_TEXT_PARTS: readonly GlyphPart[] = [
  { kind: 'evenodd', d: 'M7.9 2.5h9.2a2.4 2.4 0 0 1 2.4 2.4v10.7a2.4 2.4 0 0 1 -2.4 2.4h-9.2a2.4 2.4 0 0 1 -2.4 -2.4v-10.7a2.4 2.4 0 0 1 2.4 -2.4zM9.7 6.1h5.6a0.9 0.9 0 0 1 0.9 0.9v0a0.9 0.9 0 0 1 -0.9 0.9h-5.6a0.9 0.9 0 0 1 -0.9 -0.9v0a0.9 0.9 0 0 1 0.9 -0.9zM9.7 9.7h3.4a0.9 0.9 0 0 1 0.9 0.9v0a0.9 0.9 0 0 1 -0.9 0.9h-3.4a0.9 0.9 0 0 1 -0.9 -0.9v0a0.9 0.9 0 0 1 0.9 -0.9z' },
  { kind: 'fill', d: 'M5.5 15.6h8a3 3 0 0 1 3 3v0a3 3 0 0 1 -3 3h-8a3 3 0 0 1 -3 -3v0a3 3 0 0 1 3 -3z' },
];
const PALETTE_PARTS: readonly GlyphPart[] = [
  { kind: 'evenodd', d: 'M12 2a10 10 0 0 0 0 20c1.2 0 1.9-.9 1.9-1.9 0-.5-.2-.95-.5-1.3-.3-.35-.5-.75-.5-1.25 0-1 .8-1.8 1.8-1.8h2.1A5.2 5.2 0 0 0 22 10.5C22 5.8 17.5 2 12 2zM5.75 11.2a1.45 1.45 0 1 0 2.9 0a1.45 1.45 0 1 0 -2.9 0zM7.95 6.9a1.45 1.45 0 1 0 2.9 0a1.45 1.45 0 1 0 -2.9 0zM12.95 6.6a1.45 1.45 0 1 0 2.9 0a1.45 1.45 0 1 0 -2.9 0zM16.05 10.4a1.45 1.45 0 1 0 2.9 0a1.45 1.45 0 1 0 -2.9 0z' },
];
const BADGE_CHECK_PARTS: readonly GlyphPart[] = [
  { kind: 'evenodd', d: 'M12 1.7L14.6 4.01L18.05 3.67L18.8 7.06L21.8 8.82L20.4 12L21.8 15.18L18.8 16.94L18.05 20.33L14.6 19.99L12 22.3L9.4 19.99L5.95 20.33L5.2 16.94L2.2 15.18L3.6 12L2.2 8.82L5.2 7.06L5.95 3.67L9.4 4.01zM7.3 12.3l1.45-1.45 2.05 2.05 4.45-4.45 1.45 1.45-5.9 5.9z' },
];
const CALENDAR_RANGE_PARTS: readonly GlyphPart[] = [
  { kind: 'fill', d: 'M7.7 1.6h0a1.1 1.1 0 0 1 1.1 1.1v2.4a1.1 1.1 0 0 1 -1.1 1.1h0a1.1 1.1 0 0 1 -1.1 -1.1v-2.4a1.1 1.1 0 0 1 1.1 -1.1zM16.3 1.6h0a1.1 1.1 0 0 1 1.1 1.1v2.4a1.1 1.1 0 0 1 -1.1 1.1h0a1.1 1.1 0 0 1 -1.1 -1.1v-2.4a1.1 1.1 0 0 1 1.1 -1.1z' },
  { kind: 'evenodd', d: 'M5.5 4.4h13a3 3 0 0 1 3 3v11.1a3 3 0 0 1 -3 3h-13a3 3 0 0 1 -3 -3v-11.1a3 3 0 0 1 3 -3zM7.4 10.2h5.2a1 1 0 0 1 1 1v0a1 1 0 0 1 -1 1h-5.2a1 1 0 0 1 -1 -1v0a1 1 0 0 1 1 -1zM11.4 14.6h5.2a1 1 0 0 1 1 1v0a1 1 0 0 1 -1 1h-5.2a1 1 0 0 1 -1 -1v0a1 1 0 0 1 1 -1z' },
];
const USER_X_PARTS: readonly GlyphPart[] = [
  { kind: 'fill', d: 'M4.6 7.6a4 4 0 1 0 8 0a4 4 0 1 0 -8 0z' },
  { kind: 'fill', d: 'M1.6 20.6c0-3.9 3.1-6.8 7-6.8s7 2.9 7 6.8c0 .5-.4.9-.9.9H2.5c-.5 0-.9-.4-.9-.9z' },
  { kind: 'line', d: 'M17.2 8.2l4.2 4.2M21.4 8.2l-4.2 4.2' },
];
const USER_ROUND_PLUS_PARTS: readonly GlyphPart[] = [
  { kind: 'fill', d: 'M3.8 7.6a4.2 4.2 0 1 0 8.4 0a4.2 4.2 0 1 0 -8.4 0z' },
  { kind: 'fill', d: 'M2 20.8c0-3.7 2.7-6.2 6-6.2s6 2.5 6 6.2c0 .45-.35.8-.8.8H2.8c-.45 0-.8-.35-.8-.8z' },
  { kind: 'evenodd', d: 'M14.3 17.8a4.3 4.3 0 1 0 8.6 0a4.3 4.3 0 1 0 -8.6 0zM17.85 15.3h1.5v1.75h1.75v1.5h-1.75v1.75h-1.5v-1.75h-1.75v-1.5h1.75z' },
];
const DUMBBELL_PARTS: readonly GlyphPart[] = [
  { kind: 'fill', d: 'M2.8 9h0.8a1.2 1.2 0 0 1 1.2 1.2v3.6a1.2 1.2 0 0 1 -1.2 1.2h-0.8a1.2 1.2 0 0 1 -1.2 -1.2v-3.6a1.2 1.2 0 0 1 1.2 -1.2zM6 6.2h0.6a1.6 1.6 0 0 1 1.6 1.6v8.4a1.6 1.6 0 0 1 -1.6 1.6h-0.6a1.6 1.6 0 0 1 -1.6 -1.6v-8.4a1.6 1.6 0 0 1 1.6 -1.6zM17.4 6.2h0.6a1.6 1.6 0 0 1 1.6 1.6v8.4a1.6 1.6 0 0 1 -1.6 1.6h-0.6a1.6 1.6 0 0 1 -1.6 -1.6v-8.4a1.6 1.6 0 0 1 1.6 -1.6zM20.4 9h0.8a1.2 1.2 0 0 1 1.2 1.2v3.6a1.2 1.2 0 0 1 -1.2 1.2h-0.8a1.2 1.2 0 0 1 -1.2 -1.2v-3.6a1.2 1.2 0 0 1 1.2 -1.2zM8.2 10.9h7.6a0.6 0.6 0 0 1 0.6 0.6v1a0.6 0.6 0 0 1 -0.6 0.6h-7.6a0.6 0.6 0 0 1 -0.6 -0.6v-1a0.6 0.6 0 0 1 0.6 -0.6z' },
];
const FILE_UP_PARTS: readonly GlyphPart[] = [
  { kind: 'evenodd', d: 'M6.2 2h7.9c.53 0 1.04.21 1.41.59l4.9 4.9c.38.37.59.88.59 1.41v10.9a2.2 2.2 0 0 1 -2.2 2.2H6.2a2.2 2.2 0 0 1 -2.2 -2.2V4.2A2.2 2.2 0 0 1 6.2 2zM14.2 3.6v3.6a.8.8 0 0 0 .8.8h3.6zM12 10.2l3.6 3.6h-2.4v4.1h-2.4v-4.1H8.4z' },
];
const FILE_PLUS_PARTS: readonly GlyphPart[] = [
  { kind: 'evenodd', d: 'M6.2 2h7.9c.53 0 1.04.21 1.41.59l4.9 4.9c.38.37.59.88.59 1.41v10.9a2.2 2.2 0 0 1 -2.2 2.2H6.2a2.2 2.2 0 0 1 -2.2 -2.2V4.2A2.2 2.2 0 0 1 6.2 2zM14.2 3.6v3.6a.8.8 0 0 0 .8.8h3.6zM11 10.8h2v2.6h2.6v2h-2.6v2.6h-2v-2.6h-2.6v-2h2.6z' },
];
const PLUG_ZAP_PARTS: readonly GlyphPart[] = [
  { kind: 'fill', d: 'M8.5 1.8h0a1.1 1.1 0 0 1 1.1 1.1v2.8a1.1 1.1 0 0 1 -1.1 1.1h0a1.1 1.1 0 0 1 -1.1 -1.1v-2.8a1.1 1.1 0 0 1 1.1 -1.1zM15.5 1.8h0a1.1 1.1 0 0 1 1.1 1.1v2.8a1.1 1.1 0 0 1 -1.1 1.1h0a1.1 1.1 0 0 1 -1.1 -1.1v-2.8a1.1 1.1 0 0 1 1.1 -1.1z' },
  { kind: 'evenodd', d: 'M5.5 6.4h13a1 1 0 0 1 1 1v2.6a7.5 7.5 0 0 1 -5.2 7.1V20a1 1 0 0 1 -1 1h-2.6a1 1 0 0 1 -1 -1v-2.9A7.5 7.5 0 0 1 4.5 10V7.4a1 1 0 0 1 1 -1zM12.9 8.4l-3.4 4.4h2.3l-.6 3.5 3.4-4.6h-2.3z' },
];
const HEART_PULSE_PARTS: readonly GlyphPart[] = [
  { kind: 'evenodd', d: 'M12 20.6c-.3 0-.6-.1-.85-.28C8.3 18.3 2.5 14 2.5 8.9 2.5 6 4.7 3.6 7.5 3.6c1.8 0 3.4.9 4.5 2.4 1.1-1.5 2.7-2.4 4.5-2.4 2.8 0 5 2.4 5 5.3 0 5.1-5.8 9.4-8.65 11.42-.25.18-.55.28-.85.28zM4.6 10.5H7.5L9.4 7.2L11.8 12.2L13 10.5H19.4V11.9H13.7L11.7 14.8L9.4 10L8.2 11.9H4.6Z' },
];
const CIRCLE_PAUSE_PARTS: readonly GlyphPart[] = [
  { kind: 'evenodd', d: 'M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0zM9.4 7.6h0a1.2 1.2 0 0 1 1.2 1.2v6.4a1.2 1.2 0 0 1 -1.2 1.2h0a1.2 1.2 0 0 1 -1.2 -1.2v-6.4a1.2 1.2 0 0 1 1.2 -1.2zM14.6 7.6h0a1.2 1.2 0 0 1 1.2 1.2v6.4a1.2 1.2 0 0 1 -1.2 1.2h0a1.2 1.2 0 0 1 -1.2 -1.2v-6.4a1.2 1.2 0 0 1 1.2 -1.2z' },
];
const SHOPPING_CART_PARTS: readonly GlyphPart[] = [
  { kind: 'round', d: 'M6.6 6.4h13.9c.6 0 1.05.57.9 1.15l-1.5 5.9a1.5 1.5 0 0 1 -1.45 1.13H8.4z' },
  { kind: 'line', d: 'M2.4 3.2h2.2l2.8 12.4h11.2' },
  { kind: 'fill', d: 'M7.4 19.8a1.8 1.8 0 1 0 3.6 0a1.8 1.8 0 1 0 -3.6 0zM15.4 19.8a1.8 1.8 0 1 0 3.6 0a1.8 1.8 0 1 0 -3.6 0z' },
];
const CROWN_PARTS: readonly GlyphPart[] = [
  { kind: 'round', d: 'M3 7.4l4.6 4.3L12 4.4l4.4 7.3L21 7.4l-1.8 10.1H4.8z' },
  { kind: 'fill', d: 'M5.95 18.9h12.1a1.15 1.15 0 0 1 1.15 1.15v0a1.15 1.15 0 0 1 -1.15 1.15h-12.1a1.15 1.15 0 0 1 -1.15 -1.15v0a1.15 1.15 0 0 1 1.15 -1.15z' },
];
const PHONE_CALL_PARTS: readonly GlyphPart[] = [
  { kind: 'round', d: 'M13.83 16.57a1 1 0 0 0 1.21-.3l.36-.47A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.47.35a1 1 0 0 0-.29 1.23 14 14 0 0 0 6.39 6.38z' },
  { kind: 'line', d: 'M14.8 2.6a7 7 0 0 1 6.6 6.6M14.8 6.4a3.3 3.3 0 0 1 2.8 2.8' },
];
const CALCULATOR_PARTS: readonly GlyphPart[] = [
  { kind: 'evenodd', d: 'M6.6 2h10.8a2.6 2.6 0 0 1 2.6 2.6v14.8a2.6 2.6 0 0 1 -2.6 2.6h-10.8a2.6 2.6 0 0 1 -2.6 -2.6v-14.8a2.6 2.6 0 0 1 2.6 -2.6zM8 4.8h8a1 1 0 0 1 1 1v2a1 1 0 0 1 -1 1h-8a1 1 0 0 1 -1 -1v-2a1 1 0 0 1 1 -1zM7.25 12a1.05 1.05 0 1 0 2.1 0a1.05 1.05 0 1 0 -2.1 0zM10.95 12a1.05 1.05 0 1 0 2.1 0a1.05 1.05 0 1 0 -2.1 0zM14.65 12a1.05 1.05 0 1 0 2.1 0a1.05 1.05 0 1 0 -2.1 0zM7.25 15.2a1.05 1.05 0 1 0 2.1 0a1.05 1.05 0 1 0 -2.1 0zM10.95 15.2a1.05 1.05 0 1 0 2.1 0a1.05 1.05 0 1 0 -2.1 0zM14.65 15.2a1.05 1.05 0 1 0 2.1 0a1.05 1.05 0 1 0 -2.1 0zM7.25 18.4a1.05 1.05 0 1 0 2.1 0a1.05 1.05 0 1 0 -2.1 0zM10.95 18.4a1.05 1.05 0 1 0 2.1 0a1.05 1.05 0 1 0 -2.1 0zM14.65 18.4a1.05 1.05 0 1 0 2.1 0a1.05 1.05 0 1 0 -2.1 0z' },
];
const BRIEFCASE_PARTS: readonly GlyphPart[] = [
  { kind: 'fill', d: 'M9.6 2.8h4.8a1.6 1.6 0 0 1 1.6 1.6V6.6h-2V4.8h-4v1.8H8V4.4a1.6 1.6 0 0 1 1.6 -1.6z' },
  { kind: 'evenodd', d: 'M4.6 6.2h14.8a2.6 2.6 0 0 1 2.6 2.6v9.6a2.6 2.6 0 0 1 -2.6 2.6h-14.8a2.6 2.6 0 0 1 -2.6 -2.6v-9.6a2.6 2.6 0 0 1 2.6 -2.6zM2 12h20v1.6H2z' },
  { kind: 'fill', d: 'M11.4 10.9h1.2a0.8 0.8 0 0 1 0.8 0.8v2.2a0.8 0.8 0 0 1 -0.8 0.8h-1.2a0.8 0.8 0 0 1 -0.8 -0.8v-2.2a0.8 0.8 0 0 1 0.8 -0.8z' },
];
const SETTINGS_PARTS: readonly GlyphPart[] = [
  { kind: 'evenodd', d: 'M10.28 4.6L10.33 1.94L13.67 1.94L13.72 4.6L16.02 5.55L17.93 3.7L20.3 6.07L18.45 7.98L19.4 10.28L22.06 10.33L22.06 13.67L19.4 13.72L18.45 16.02L20.3 17.93L17.93 20.3L16.02 18.45L13.72 19.4L13.67 22.06L10.33 22.06L10.28 19.4L7.98 18.45L6.07 20.3L3.7 17.93L5.55 16.02L4.6 13.72L1.94 13.67L1.94 10.33L4.6 10.28L5.55 7.98L3.7 6.07L6.07 3.7L7.98 5.55zM9 12a3 3 0 1 0 6 0a3 3 0 1 0 -6 0z' },
];
const HOURGLASS_PARTS: readonly GlyphPart[] = [
  { kind: 'fill', d: 'M6 2.5h12a1 1 0 0 1 1 1v1.2c0 2.6-1.4 5-3.7 6.3L14 11.9v.2l1.3.9c2.3 1.3 3.7 3.7 3.7 6.3v1.2a1 1 0 0 1 -1 1H6a1 1 0 0 1 -1 -1v-1.2c0-2.6 1.4-5 3.7-6.3L10 12.1v-.2l-1.3-.9C6.4 9.7 5 7.3 5 4.7V3.5a1 1 0 0 1 1 -1z' },
];
const CONCIERGE_BELL_PARTS: readonly GlyphPart[] = [
  { kind: 'fill', d: 'M3 17a9 9 0 0 1 18 0zM3.3 18.2h17.4a1.3 1.3 0 0 1 1.3 1.3v0a1.3 1.3 0 0 1 -1.3 1.3h-17.4a1.3 1.3 0 0 1 -1.3 -1.3v0a1.3 1.3 0 0 1 1.3 -1.3zM11.5 4h1a1.1 1.1 0 0 1 1.1 1.1v0a1.1 1.1 0 0 1 -1.1 1.1h-1a1.1 1.1 0 0 1 -1.1 -1.1v0a1.1 1.1 0 0 1 1.1 -1.1zM11.7 5.6h0.6a0.5 0.5 0 0 1 0.5 0.5v2a0.5 0.5 0 0 1 -0.5 0.5h-0.6a0.5 0.5 0 0 1 -0.5 -0.5v-2a0.5 0.5 0 0 1 0.5 -0.5z' },
];
const PLUS_CIRCLE_PARTS: readonly GlyphPart[] = [
  { kind: 'evenodd', d: 'M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0zM10.9 7h2.2v3.9h3.9v2.2h-3.9v3.9h-2.2v-3.9h-3.9v-2.2h3.9z' },
];
const SHAPES_PARTS: readonly GlyphPart[] = [
  { kind: 'round', d: 'M7 2.8l4.4 7.5H2.6z' },
  { kind: 'fill', d: 'M4.8 13.4h4.4a1.8 1.8 0 0 1 1.8 1.8v4.4a1.8 1.8 0 0 1 -1.8 1.8h-4.4a1.8 1.8 0 0 1 -1.8 -1.8v-4.4a1.8 1.8 0 0 1 1.8 -1.8zM13.2 17.4a4.2 4.2 0 1 0 8.4 0a4.2 4.2 0 1 0 -8.4 0z' },
  { kind: 'fill', d: 'M17.4 3h0a4 4 0 0 1 4 4v0a4 4 0 0 1 -4 4h0a4 4 0 0 1 -4 -4v0a4 4 0 0 1 4 -4z' },
];

function GlyphShape({ part, color }: { part: GlyphPart; color: string }) {
  if (part.kind === 'evenodd') return <path d={part.d} fill={color} fillRule="evenodd" clipRule="evenodd" />;
  if (part.kind === 'fill') return <path d={part.d} fill={color} />;
  if (part.kind === 'round') return <path d={part.d} fill={color} stroke={color} strokeWidth={1.6} strokeLinejoin="round" />;
  return <path d={part.d} fill="none" stroke={color} strokeWidth={2.8} strokeLinecap="round" strokeLinejoin="round" />;
}

/** aliases: the lucide class names of the outline drawing this one replaces (circle-alert, users...), so the job
 * colours in appIcon.css and any test that finds an icon by its class keep working. */
function solidGlyph(name: string, parts: readonly GlyphPart[], aliases: readonly string[] = []): LucideIcon {
  const Glyph = forwardRef<SVGSVGElement, Omit<LucideProps, 'ref'>>(function SolidGlyph(props, ref) {
    // The stroke options of a lucide icon have no meaning for a solid drawing and must not reach the page.
    const { size = 24, color = 'currentColor', className, strokeWidth, absoluteStrokeWidth, nonScalingStroke, children, ...rest } = props;
    void strokeWidth;
    void absoluteStrokeWidth;
    void nonScalingStroke;
    const classes = ['lucide', 'app-solid-glyph', `lucide-solid-${name}`, ...aliases.map((alias) => `lucide-${alias}`), className]
      .filter(Boolean)
      .join(' ');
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

export const SolidClipboard = solidGlyph('clipboard', CLIPBOARD_PARTS, ['clipboard-list']);
export const SolidBell = solidGlyph('bell', BELL_PARTS, ['bell']);
export const SolidAlert = solidGlyph('alert', ALERT_PARTS, ['triangle-exclamation-point', 'alert-triangle', 'triangle-alert']);
export const SolidBulb = solidGlyph('bulb', BULB_PARTS);
export const SolidStar = solidGlyph('star', STAR_PARTS, ['star']);
export const SolidTrend = solidGlyph('trend', TREND_PARTS);
export const SolidUserCheck = solidGlyph('user-check', USERCHECK_PARTS, ['user-check']);
export const SolidTicket = solidGlyph('ticket', TICKET_PARTS);
export const SolidAlertCircle = solidGlyph('alert-circle', ALERT_CIRCLE_PARTS, ['circle-exclamation-point', 'alert-circle', 'circle-alert']);
export const SolidCheckCircle = solidGlyph('check-circle', CHECK_CIRCLE_PARTS, ['circle-check', 'check-circle-2']);
export const SolidInfo = solidGlyph('info', INFO_PARTS, ['info']);
export const SolidUsers = solidGlyph('users', USERS_PARTS, ['users']);
export const SolidUser = solidGlyph('user', USER_PARTS, ['user-round', 'user-2']);
export const SolidUserPlus = solidGlyph('user-plus', USER_PLUS_PARTS, ['user-plus']);
export const SolidWallet = solidGlyph('wallet', WALLET_PARTS, ['wallet']);
export const SolidBanknote = solidGlyph('banknote', BANKNOTE_PARTS, ['banknote']);
export const SolidCreditCard = solidGlyph('credit-card', CREDIT_CARD_PARTS, ['credit-card']);
export const SolidReceipt = solidGlyph('receipt', RECEIPT_PARTS, ['receipt', 'receipt-text']);
export const SolidShieldCheck = solidGlyph('shield-check', SHIELD_CHECK_PARTS, ['shield-check']);
export const SolidCalendar = solidGlyph('calendar', CALENDAR_PARTS, ['calendar-days']);
export const SolidCalendarCheck = solidGlyph('calendar-check', CALENDAR_CHECK_PARTS, ['calendar-check']);
export const SolidBuilding = solidGlyph('building', BUILDING_PARTS, ['building-complex', 'building-2']);
export const SolidPackage = solidGlyph('package', PACKAGE_PARTS, ['package']);
export const SolidGift = solidGlyph('gift', GIFT_PARTS, ['gift']);
export const SolidSmartphone = solidGlyph('smartphone', SMARTPHONE_PARTS, ['smartphone']);
export const SolidDashboard = solidGlyph('dashboard', DASHBOARD_PARTS, ['layout-dashboard']);
export const SolidUserRoundCheck = solidGlyph('user-round-check', USER_ROUND_CHECK_PARTS, ['user-round-check', 'user-check-2']);
export const SolidArchive = solidGlyph('archive', ARCHIVE_PARTS, ['archive']);
export const SolidCalendarClock = solidGlyph('calendar-clock', CALENDAR_CLOCK_PARTS, ['calendar-clock']);
export const SolidCalendarPlus = solidGlyph('calendar-plus', CALENDAR_PLUS_PARTS, ['calendar-plus']);
export const SolidCamera = solidGlyph('camera', CAMERA_PARTS, ['camera']);
export const SolidImagePlus = solidGlyph('image-plus', IMAGE_PLUS_PARTS, ['image-plus']);
export const SolidQrCode = solidGlyph('qr-code', QR_CODE_PARTS, ['qr-code']);
export const SolidBarChart = solidGlyph('bar-chart', BAR_CHART_PARTS, ['chart-column', 'bar-chart-3']);
export const SolidShieldAlert = solidGlyph('shield-alert', SHIELD_ALERT_PARTS, ['shield-exclamation-point', 'shield-alert']);
export const SolidLayoutGrid = solidGlyph('layout-grid', LAYOUT_GRID_PARTS, ['layout-grid']);
export const SolidMessageText = solidGlyph('message-text', MESSAGE_TEXT_PARTS, ['message-square-text']);
export const SolidTags = solidGlyph('tags', TAGS_PARTS, ['tags']);
export const SolidPrinter = solidGlyph('printer', PRINTER_PARTS, ['printer']);
export const SolidLock = solidGlyph('lock', LOCK_PARTS, ['lock']);
export const SolidClock = solidGlyph('clock', CLOCK_PARTS, ['clock-3']);
export const SolidFileText = solidGlyph('file-text', FILE_TEXT_PARTS, ['file-text']);
export const SolidStore = solidGlyph('store', STORE_PARTS, ['store']);
export const SolidPhone = solidGlyph('phone', PHONE_PARTS, ['phone']);
export const SolidKey = solidGlyph('key', KEY_PARTS, ['key-round']);
export const SolidSparkles = solidGlyph('sparkles', SPARKLES_PARTS, ['sparkles', 'stars']);
export const SolidZap = solidGlyph('zap', ZAP_PARTS, ['zap']);
export const SolidIdCard = solidGlyph('id-card', ID_CARD_PARTS, ['id-card']);
export const SolidPlayCircle = solidGlyph('play-circle', PLAY_CIRCLE_PARTS, ['circle-play', 'play-circle']);
export const SolidSend = solidGlyph('send', SEND_PARTS, ['send']);
export const SolidBan = solidGlyph('ban', BAN_PARTS, ['ban']);
export const SolidArchiveRestore = solidGlyph('archive-restore', ARCHIVE_RESTORE_PARTS, ['archive-arrow-up', 'archive-restore']);
export const SolidLibrary = solidGlyph('library', LIBRARY_PARTS, ['library']);
export const SolidFolderTree = solidGlyph('folder-tree', FOLDER_TREE_PARTS, ['folder-tree']);
export const SolidScrollText = solidGlyph('scroll-text', SCROLL_TEXT_PARTS, ['scroll-text']);
export const SolidPalette = solidGlyph('palette', PALETTE_PARTS, ['palette']);
export const SolidBadgeCheck = solidGlyph('badge-check', BADGE_CHECK_PARTS, ['badge-check', 'verified']);
export const SolidCalendarRange = solidGlyph('calendar-range', CALENDAR_RANGE_PARTS, ['calendar-range']);
export const SolidUserX = solidGlyph('user-x', USER_X_PARTS, ['user-x']);
export const SolidUserRoundPlus = solidGlyph('user-round-plus', USER_ROUND_PLUS_PARTS, ['user-round-plus', 'user-plus-2']);
export const SolidDumbbell = solidGlyph('dumbbell', DUMBBELL_PARTS, ['dumbbell']);
export const SolidFileUp = solidGlyph('file-up', FILE_UP_PARTS, ['file-up']);
export const SolidFilePlus = solidGlyph('file-plus', FILE_PLUS_PARTS, ['file-plus']);
export const SolidPlugZap = solidGlyph('plug-zap', PLUG_ZAP_PARTS, ['plug-zap', 'plug-zap-2']);
export const SolidHeartPulse = solidGlyph('heart-pulse', HEART_PULSE_PARTS, ['heart-pulse']);
export const SolidCirclePause = solidGlyph('circle-pause', CIRCLE_PAUSE_PARTS, ['circle-pause', 'pause-circle']);
export const SolidShoppingCart = solidGlyph('shopping-cart', SHOPPING_CART_PARTS, ['shopping-cart']);
export const SolidCrown = solidGlyph('crown', CROWN_PARTS, ['crown']);
export const SolidPhoneCall = solidGlyph('phone-call', PHONE_CALL_PARTS, ['phone-call']);
export const SolidCalculator = solidGlyph('calculator', CALCULATOR_PARTS, ['calculator']);
export const SolidBriefcase = solidGlyph('briefcase', BRIEFCASE_PARTS, ['briefcase']);
export const SolidSettings = solidGlyph('settings', SETTINGS_PARTS, ['settings']);
export const SolidHourglass = solidGlyph('hourglass', HOURGLASS_PARTS, ['hourglass']);
export const SolidConciergeBell = solidGlyph('concierge-bell', CONCIERGE_BELL_PARTS, ['concierge-bell']);
export const SolidPlusCircle = solidGlyph('plus-circle', PLUS_CIRCLE_PARTS, ['circle-plus', 'plus-circle']);
export const SolidShapes = solidGlyph('shapes', SHAPES_PARTS, ['shapes']);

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
  'alert-circle': SolidAlertCircle,
  'check-circle': SolidCheckCircle,
  info: SolidInfo,
  users: SolidUsers,
  user: SolidUser,
  'user-plus': SolidUserPlus,
  wallet: SolidWallet,
  banknote: SolidBanknote,
  'credit-card': SolidCreditCard,
  receipt: SolidReceipt,
  'shield-check': SolidShieldCheck,
  calendar: SolidCalendar,
  'calendar-check': SolidCalendarCheck,
  building: SolidBuilding,
  package: SolidPackage,
  gift: SolidGift,
  smartphone: SolidSmartphone,
  dashboard: SolidDashboard,
  'user-round-check': SolidUserRoundCheck,
  archive: SolidArchive,
  'calendar-clock': SolidCalendarClock,
  'calendar-plus': SolidCalendarPlus,
  camera: SolidCamera,
  'image-plus': SolidImagePlus,
  'qr-code': SolidQrCode,
  'bar-chart': SolidBarChart,
  'shield-alert': SolidShieldAlert,
  'layout-grid': SolidLayoutGrid,
  'message-text': SolidMessageText,
  tags: SolidTags,
  printer: SolidPrinter,
  lock: SolidLock,
  clock: SolidClock,
  'file-text': SolidFileText,
  store: SolidStore,
  phone: SolidPhone,
  key: SolidKey,
  sparkles: SolidSparkles,
  zap: SolidZap,
  'id-card': SolidIdCard,
  'play-circle': SolidPlayCircle,
  send: SolidSend,
  ban: SolidBan,
  'archive-restore': SolidArchiveRestore,
  library: SolidLibrary,
  'folder-tree': SolidFolderTree,
  'scroll-text': SolidScrollText,
  palette: SolidPalette,
  'badge-check': SolidBadgeCheck,
  'calendar-range': SolidCalendarRange,
  'user-x': SolidUserX,
  'user-round-plus': SolidUserRoundPlus,
  dumbbell: SolidDumbbell,
  'file-up': SolidFileUp,
  'file-plus': SolidFilePlus,
  'plug-zap': SolidPlugZap,
  'heart-pulse': SolidHeartPulse,
  'circle-pause': SolidCirclePause,
  'shopping-cart': SolidShoppingCart,
  crown: SolidCrown,
  'phone-call': SolidPhoneCall,
  calculator: SolidCalculator,
  briefcase: SolidBriefcase,
  settings: SolidSettings,
  hourglass: SolidHourglass,
  'concierge-bell': SolidConciergeBell,
  'plus-circle': SolidPlusCircle,
  shapes: SolidShapes,
} as const satisfies Record<string, LucideIcon>;

// UI-ICONS-09: the solid drawings under the lucide names they replace. A screen imports these names from here
// instead of lucide-react, and nothing else in the screen changes.
export const AlertCircle = SolidAlertCircle;
export const CircleAlert = SolidAlertCircle;
export const CheckCircle2 = SolidCheckCircle;
export const CircleCheck = SolidCheckCircle;
export const Info = SolidInfo;
export const Users = SolidUsers;
export const UserRound = SolidUser;
export const UserPlus = SolidUserPlus;
export const Wallet = SolidWallet;
export const Banknote = SolidBanknote;
export const CreditCard = SolidCreditCard;
export const Receipt = SolidReceipt;
export const ReceiptText = SolidReceipt;
export const ShieldCheck = SolidShieldCheck;
export const CalendarDays = SolidCalendar;
export const CalendarCheck = SolidCalendarCheck;
export const Building2 = SolidBuilding;
export const Package = SolidPackage;
export const Gift = SolidGift;
export const Smartphone = SolidSmartphone;
export const LayoutDashboard = SolidDashboard;

// UI-ICONS-10: more lucide names, now drawn solid.
export const AlertTriangle = SolidAlert;
export const TriangleAlert = SolidAlert;
export const Bell = SolidBell;
export const UserCheck = SolidUserCheck;
export const UserRoundCheck = SolidUserRoundCheck;
export const ClipboardList = SolidClipboard;
export const Archive = SolidArchive;
export const CalendarClock = SolidCalendarClock;
export const CalendarPlus = SolidCalendarPlus;
export const Camera = SolidCamera;
export const ImagePlus = SolidImagePlus;
export const QrCode = SolidQrCode;
export const BarChart3 = SolidBarChart;
export const ShieldAlert = SolidShieldAlert;
export const LayoutGrid = SolidLayoutGrid;
export const MessageSquareText = SolidMessageText;
export const Tags = SolidTags;
export const Printer = SolidPrinter;
export const Lock = SolidLock;
export const Clock3 = SolidClock;
export const FileText = SolidFileText;
export const Store = SolidStore;
export const Phone = SolidPhone;
export const KeyRound = SolidKey;
export const Sparkles = SolidSparkles;
export const Zap = SolidZap;
export const IdCard = SolidIdCard;
export const PlayCircle = SolidPlayCircle;

// UI-ICONS-11: more lucide names, now drawn solid.
export const Star = SolidStar;
export const Send = SolidSend;
export const Ban = SolidBan;
export const ArchiveRestore = SolidArchiveRestore;
export const Library = SolidLibrary;
export const FolderTree = SolidFolderTree;
export const ScrollText = SolidScrollText;
export const Palette = SolidPalette;
export const BadgeCheck = SolidBadgeCheck;
export const CalendarRange = SolidCalendarRange;
export const UserX = SolidUserX;
export const UserRoundPlus = SolidUserRoundPlus;
export const Dumbbell = SolidDumbbell;
export const FileUp = SolidFileUp;
export const FilePlus = SolidFilePlus;
export const PlugZap = SolidPlugZap;
export const HeartPulse = SolidHeartPulse;
export const CirclePause = SolidCirclePause;
export const ShoppingCart = SolidShoppingCart;
export const Crown = SolidCrown;
export const PhoneCall = SolidPhoneCall;
export const Calculator = SolidCalculator;
export const Briefcase = SolidBriefcase;
export const Settings = SolidSettings;
export const Hourglass = SolidHourglass;
export const ConciergeBell = SolidConciergeBell;
export const PlusCircle = SolidPlusCircle;
export const Shapes = SolidShapes;

/** The lucide names that have a solid drawing here (for tests and the rules document). */
export const SOLID_LUCIDE_NAMES: readonly string[] = ['AlertCircle', 'CircleAlert', 'CheckCircle2', 'CircleCheck', 'Info', 'Users', 'UserRound', 'UserPlus', 'Wallet', 'Banknote', 'CreditCard', 'Receipt', 'ReceiptText', 'ShieldCheck', 'CalendarDays', 'CalendarCheck', 'Building2', 'Package', 'Gift', 'Smartphone', 'LayoutDashboard', 'AlertTriangle', 'TriangleAlert', 'Bell', 'UserCheck', 'UserRoundCheck', 'ClipboardList', 'Archive', 'CalendarClock', 'CalendarPlus', 'Camera', 'ImagePlus', 'QrCode', 'BarChart3', 'ShieldAlert', 'LayoutGrid', 'MessageSquareText', 'Tags', 'Printer', 'Lock', 'Clock3', 'FileText', 'Store', 'Phone', 'KeyRound', 'Sparkles', 'Zap', 'IdCard', 'PlayCircle', 'Star', 'Send', 'Ban', 'ArchiveRestore', 'Library', 'FolderTree', 'ScrollText', 'Palette', 'BadgeCheck', 'CalendarRange', 'UserX', 'UserRoundPlus', 'Dumbbell', 'FileUp', 'FilePlus', 'PlugZap', 'HeartPulse', 'CirclePause', 'ShoppingCart', 'Crown', 'PhoneCall', 'Calculator', 'Briefcase', 'Settings', 'Hourglass', 'ConciergeBell', 'PlusCircle', 'Shapes'];
