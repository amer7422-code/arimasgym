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

export const SolidClipboard = solidGlyph('clipboard', CLIPBOARD_PARTS);
export const SolidBell = solidGlyph('bell', BELL_PARTS);
export const SolidAlert = solidGlyph('alert', ALERT_PARTS);
export const SolidBulb = solidGlyph('bulb', BULB_PARTS);
export const SolidStar = solidGlyph('star', STAR_PARTS);
export const SolidTrend = solidGlyph('trend', TREND_PARTS);
export const SolidUserCheck = solidGlyph('user-check', USERCHECK_PARTS);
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

/** The lucide names that have a solid drawing here (for tests and the rules document). */
export const SOLID_LUCIDE_NAMES: readonly string[] = ['AlertCircle', 'CircleAlert', 'CheckCircle2', 'CircleCheck', 'Info', 'Users', 'UserRound', 'UserPlus', 'Wallet', 'Banknote', 'CreditCard', 'Receipt', 'ReceiptText', 'ShieldCheck', 'CalendarDays', 'CalendarCheck', 'Building2', 'Package', 'Gift', 'Smartphone', 'LayoutDashboard'];
