import type { Prisma } from '@prisma/client';

// SRV-01: the owner decides, in Settings > الخدمات والحجوزات, which fields of the service form show and which must
// be filled, and which buttons show (owner's rule of Dec 17: every field and button is customisable, and a feature
// added later registers its own here so it appears on that page by itself). Stored in service_settings.form_layout;
// a missing key keeps its default, so an empty object is the full form.

export type FieldMode = 'HIDDEN' | 'OPTIONAL' | 'REQUIRED';
export type ButtonMode = 'SHOWN' | 'HIDDEN';

interface FieldSpec {
  modes: readonly FieldMode[];
  default: FieldMode;
}

export const SERVICE_FIELDS = {
  category: { modes: ['HIDDEN', 'OPTIONAL', 'REQUIRED'], default: 'OPTIONAL' },
  description: { modes: ['HIDDEN', 'OPTIONAL', 'REQUIRED'], default: 'OPTIONAL' },
  image: { modes: ['HIDDEN', 'OPTIONAL', 'REQUIRED'], default: 'OPTIONAL' },
  // These have a default value, so they can be hidden but never required.
  sessionMinutes: { modes: ['HIDDEN', 'OPTIONAL'], default: 'OPTIONAL' },
  bufferMinutes: { modes: ['HIDDEN', 'OPTIONAL'], default: 'OPTIONAL' },
  capacity: { modes: ['HIDDEN', 'OPTIONAL'], default: 'OPTIONAL' },
  eligibleGender: { modes: ['HIDDEN', 'OPTIONAL'], default: 'OPTIONAL' },
  // SRV-02: fields of the new-booking form.
  bookingSpecialist: { modes: ['HIDDEN', 'OPTIONAL', 'REQUIRED'], default: 'OPTIONAL' },
  bookingNote: { modes: ['HIDDEN', 'OPTIONAL', 'REQUIRED'], default: 'OPTIONAL' },
} as const satisfies Record<string, FieldSpec>;

export const SERVICE_BUTTONS = {
  // The live preview of the appointment times on the service form (not "slot…": the audit guard reads "otp" in it).
  timesPreview: { default: 'SHOWN' },
  // The switches on the service form.
  quickActionsSwitch: { default: 'SHOWN' },
  memberAppSwitch: { default: 'SHOWN' },
  // Prices of an organization-wide service per branch.
  branchPrices: { default: 'SHOWN' },
  // «تسجيل استخدام» on the member's profile.
  redeemOnProfile: { default: 'SHOWN' },
  // The services card on the dashboard.
  dashboardCard: { default: 'SHOWN' },
  // SRV-02: the bookings card on the dashboard (today and upcoming).
  bookingsDashboardCard: { default: 'SHOWN' },
  // SRV-02: on the new-booking form.
  bookingDiscount: { default: 'SHOWN' },
  bookingSplitPayment: { default: 'SHOWN' },
  bookingWalkIn: { default: 'SHOWN' },
  bookingFreeUnit: { default: 'SHOWN' },
  // SRV-03: «بيع أيام تجميد» on the member's file.
  freezeSale: { default: 'SHOWN' },
  bookingsReport: { default: 'SHOWN' },
} as const satisfies Record<string, { default: ButtonMode }>;

export const SERVICE_RULES = {
  // A use of an included service needs a note (who took it, why).
  useNoteRequired: { default: false },
  // SRV-02 (decision 1): payment is taken when the booking is made. Off: at arrival, and a booking may wait unpaid.
  paymentAtBooking: { default: false },
  // SRV-04: members book in the member app (decision 5: the booking waits for reception). Off until the owner turns it on.
  memberAppBooking: { default: false },
  // SRV-04: a member may cancel their own upcoming unpaid booking in the app.
  memberAppCancel: { default: true },
} as const satisfies Record<string, { default: boolean }>;

// SET-SRV-LIMITS-03: numbers the owner sets for the member app (they were fixed in code: 30 days and 3 bookings).
// Members still book at their home branch only.
export const SERVICE_LIMITS = {
  // How many days ahead a member may book in the app.
  memberAppDaysAhead: { default: 30, min: 1, max: 180 },
  // How many upcoming app bookings one member may hold at a time.
  memberAppOpenLimit: { default: 3, min: 1, max: 20 },
} as const satisfies Record<string, { default: number; min: number; max: number }>;

export type ServiceField = keyof typeof SERVICE_FIELDS;
export type ServiceButton = keyof typeof SERVICE_BUTTONS;
export type ServiceRule = keyof typeof SERVICE_RULES;
export type ServiceLimit = keyof typeof SERVICE_LIMITS;

export interface ServiceLayout {
  fields: Record<ServiceField, FieldMode>;
  buttons: Record<ServiceButton, ButtonMode>;
  rules: Record<ServiceRule, boolean>;
  limits: Record<ServiceLimit, number>;
}

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

// Reads the stored JSON. Unknown keys and values a field does not allow fall back to the default, so an old or
// hand-edited row can never break the form.
export function readServiceLayout(stored: Prisma.JsonValue | Record<string, unknown> | null | undefined): ServiceLayout {
  const root = record(stored);
  const fieldsIn = record(root.fields);
  const buttonsIn = record(root.buttons);
  const rulesIn = record(root.rules);
  const limitsIn = record(root.limits);
  const fields = {} as Record<ServiceField, FieldMode>;
  for (const [key, spec] of Object.entries(SERVICE_FIELDS) as [ServiceField, FieldSpec][]) {
    const raw = fieldsIn[key];
    fields[key] = typeof raw === 'string' && (spec.modes as readonly string[]).includes(raw) ? (raw as FieldMode) : spec.default;
  }
  const buttons = {} as Record<ServiceButton, ButtonMode>;
  for (const [key, spec] of Object.entries(SERVICE_BUTTONS) as [ServiceButton, { default: ButtonMode }][]) {
    const raw = buttonsIn[key];
    buttons[key] = raw === 'SHOWN' || raw === 'HIDDEN' ? raw : spec.default;
  }
  const rules = {} as Record<ServiceRule, boolean>;
  for (const [key, spec] of Object.entries(SERVICE_RULES) as [ServiceRule, { default: boolean }][]) {
    const raw = rulesIn[key];
    rules[key] = typeof raw === 'boolean' ? raw : spec.default;
  }
  const limits = {} as Record<ServiceLimit, number>;
  for (const [key, spec] of Object.entries(SERVICE_LIMITS) as [ServiceLimit, { default: number; min: number; max: number }][]) {
    const raw = limitsIn[key];
    limits[key] = Number.isInteger(raw) && (raw as number) >= spec.min && (raw as number) <= spec.max ? (raw as number) : spec.default;
  }
  return { fields, buttons, rules, limits };
}

// What an update stores: the full layout. Throws RangeError for a key or value the form does not know (answer 400).
export function writeServiceLayout(input: Record<string, unknown>): ServiceLayout {
  const fieldsIn = record(input.fields);
  const buttonsIn = record(input.buttons);
  const rulesIn = record(input.rules);
  const limitsIn = record(input.limits);
  for (const [key, value] of Object.entries(fieldsIn)) {
    const spec = (SERVICE_FIELDS as Record<string, FieldSpec>)[key];
    if (!spec) throw new RangeError(`Unknown service field: ${key}`);
    if (typeof value !== 'string' || !(spec.modes as readonly string[]).includes(value)) throw new RangeError(`${key} cannot be ${String(value)}`);
  }
  for (const [key, value] of Object.entries(buttonsIn)) {
    if (!(key in SERVICE_BUTTONS)) throw new RangeError(`Unknown service button: ${key}`);
    if (value !== 'SHOWN' && value !== 'HIDDEN') throw new RangeError(`${key} must be SHOWN or HIDDEN`);
  }
  for (const [key, value] of Object.entries(rulesIn)) {
    if (!(key in SERVICE_RULES)) throw new RangeError(`Unknown service rule: ${key}`);
    if (typeof value !== 'boolean') throw new RangeError(`${key} must be true or false`);
  }
  for (const [key, value] of Object.entries(limitsIn)) {
    const spec = (SERVICE_LIMITS as Record<string, { min: number; max: number }>)[key];
    if (!spec) throw new RangeError(`Unknown service limit: ${key}`);
    if (!Number.isInteger(value) || (value as number) < spec.min || (value as number) > spec.max) throw new RangeError(`${key} must be a whole number from ${spec.min} to ${spec.max}`);
  }
  return readServiceLayout({ fields: fieldsIn, buttons: buttonsIn, rules: rulesIn, limits: limitsIn });
}

// The appointment start times of one service between two minutes of the day, for the form's preview and, later, the
// booking screen: a start every interval while the session still ends inside the window.
export function slotStarts(openMinute: number, closeMinute: number, intervalMinutes: number, sessionMinutes: number | null): { start: number; end: number }[] {
  const length = sessionMinutes ?? intervalMinutes;
  if (intervalMinutes < 1 || length < 1 || closeMinute <= openMinute) return [];
  const out: { start: number; end: number }[] = [];
  for (let start = openMinute; start + length <= closeMinute && out.length < 500; start += intervalMinutes) out.push({ start, end: start + length });
  return out;
}
