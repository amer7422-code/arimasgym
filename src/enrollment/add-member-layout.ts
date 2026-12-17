import type { Prisma } from '@prisma/client';

// MEM-ADD-005: the owner decides, in Settings > العملاء والتسجيل > تخصيص شاشة الإضافة, which fields and buttons the
// add-member screen shows and which fields must be filled. Owner's rule (Dec 17): every field and button is
// customisable, and a feature added later registers its field or button here, so it shows up on that page by itself.
//
// Stored as one JSON object in subscription_settings.add_member_layout. A key that is missing keeps its default,
// so an empty object is today's screen. Five fields already had their own "required" switch (photo, gender, birth
// date, identity, emergency contact): those switches stay the source of "required" and the layout adds "hidden".

export type FieldMode = 'HIDDEN' | 'OPTIONAL' | 'REQUIRED';
export type ButtonMode = 'SHOWN' | 'HIDDEN';

export interface FieldSpec {
  // The modes the owner may pick. A field that can never be required (an invite code) leaves out REQUIRED; one
  // that can never be hidden (the phone, which may only be made optional) leaves out HIDDEN.
  modes: readonly FieldMode[];
  default: FieldMode;
}

export const ADD_MEMBER_FIELDS = {
  phone: { modes: ['OPTIONAL', 'REQUIRED'], default: 'REQUIRED' },
  photo: { modes: ['HIDDEN', 'OPTIONAL', 'REQUIRED'], default: 'OPTIONAL' },
  gender: { modes: ['HIDDEN', 'OPTIONAL', 'REQUIRED'], default: 'OPTIONAL' },
  birthDate: { modes: ['HIDDEN', 'OPTIONAL', 'REQUIRED'], default: 'OPTIONAL' },
  identity: { modes: ['HIDDEN', 'OPTIONAL', 'REQUIRED'], default: 'OPTIONAL' },
  email: { modes: ['HIDDEN', 'OPTIONAL', 'REQUIRED'], default: 'HIDDEN' },
  emergencyContact: { modes: ['HIDDEN', 'OPTIONAL', 'REQUIRED'], default: 'OPTIONAL' },
  notes: { modes: ['HIDDEN', 'OPTIONAL', 'REQUIRED'], default: 'OPTIONAL' },
  inviteCode: { modes: ['HIDDEN', 'OPTIONAL'], default: 'HIDDEN' },
  seller: { modes: ['HIDDEN', 'OPTIONAL', 'REQUIRED'], default: 'OPTIONAL' },
  trainer: { modes: ['HIDDEN', 'OPTIONAL', 'REQUIRED'], default: 'OPTIONAL' },
  source: { modes: ['HIDDEN', 'OPTIONAL', 'REQUIRED'], default: 'OPTIONAL' },
} as const satisfies Record<string, FieldSpec>;

export const ADD_MEMBER_BUTTONS = {
  camera: { default: 'SHOWN' },
  saveDraft: { default: 'SHOWN' },
  helpVideo: { default: 'SHOWN' },
  suggestedTrainer: { default: 'SHOWN' },
  discount: { default: 'SHOWN' },
  installment: { default: 'SHOWN' },
  splitPayment: { default: 'SHOWN' },
  paymentNotes: { default: 'SHOWN' },
} as const satisfies Record<string, { default: ButtonMode }>;

export const ADD_MEMBER_RULES = {
  // The full name must have at least three words (first, father's and grandfather's names).
  threeWordName: { default: false },
} as const satisfies Record<string, { default: boolean }>;

export type AddMemberField = keyof typeof ADD_MEMBER_FIELDS;
export type AddMemberButton = keyof typeof ADD_MEMBER_BUTTONS;
export type AddMemberRule = keyof typeof ADD_MEMBER_RULES;

export interface AddMemberLayout {
  fields: Record<AddMemberField, FieldMode>;
  buttons: Record<AddMemberButton, ButtonMode>;
  rules: Record<AddMemberRule, boolean>;
}

// The five fields whose "required" lives in its own settings column.
export const REQUIRED_COLUMNS = {
  photo: 'requirePhoto',
  gender: 'requireGender',
  birthDate: 'requireBirthDate',
  identity: 'requireIdentity',
  emergencyContact: 'requireEmergencyContact',
} as const satisfies Partial<Record<AddMemberField, string>>;

type RequiredColumn = (typeof REQUIRED_COLUMNS)[keyof typeof REQUIRED_COLUMNS];
export type RequiredColumns = Record<RequiredColumn, boolean>;

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

// Reads the stored JSON and the five "required" columns into the full layout. Unknown keys and values that a field
// does not allow fall back to the default, so an old or hand-edited row can never break the screen.
export function readLayout(stored: Prisma.JsonValue | Record<string, unknown> | null | undefined, required: RequiredColumns): AddMemberLayout {
  const root = record(stored);
  const fieldsIn = record(root.fields);
  const buttonsIn = record(root.buttons);
  const rulesIn = record(root.rules);
  const fields = {} as Record<AddMemberField, FieldMode>;
  for (const [key, spec] of Object.entries(ADD_MEMBER_FIELDS) as [AddMemberField, FieldSpec][]) {
    const raw = fieldsIn[key];
    let mode: FieldMode = typeof raw === 'string' && (spec.modes as readonly string[]).includes(raw) ? (raw as FieldMode) : spec.default;
    const column = (REQUIRED_COLUMNS as Partial<Record<AddMemberField, RequiredColumn>>)[key];
    if (column) mode = required[column] ? 'REQUIRED' : mode === 'HIDDEN' ? 'HIDDEN' : 'OPTIONAL';
    fields[key] = mode;
  }
  const buttons = {} as Record<AddMemberButton, ButtonMode>;
  for (const [key, spec] of Object.entries(ADD_MEMBER_BUTTONS) as [AddMemberButton, { default: ButtonMode }][]) {
    const raw = buttonsIn[key];
    buttons[key] = raw === 'SHOWN' || raw === 'HIDDEN' ? raw : spec.default;
  }
  const rules = {} as Record<AddMemberRule, boolean>;
  for (const [key, spec] of Object.entries(ADD_MEMBER_RULES) as [AddMemberRule, { default: boolean }][]) {
    const raw = rulesIn[key];
    rules[key] = typeof raw === 'boolean' ? raw : spec.default;
  }
  return { fields, buttons, rules };
}

// What an update stores: the JSON (only the known keys) and the five "required" columns that follow from it.
// Throws RangeError for a key or value the screen does not know, so the caller answers 400.
export function writeLayout(input: Record<string, unknown>): { json: Prisma.InputJsonObject; required: RequiredColumns } {
  const fieldsIn = record(input.fields);
  const buttonsIn = record(input.buttons);
  const rulesIn = record(input.rules);
  const fields: Record<string, FieldMode> = {};
  for (const [key, value] of Object.entries(fieldsIn)) {
    const spec = (ADD_MEMBER_FIELDS as Record<string, FieldSpec>)[key];
    if (!spec) throw new RangeError(`Unknown add-member field: ${key}`);
    if (typeof value !== 'string' || !(spec.modes as readonly string[]).includes(value)) throw new RangeError(`${key} cannot be ${String(value)}`);
    fields[key] = value as FieldMode;
  }
  const buttons: Record<string, ButtonMode> = {};
  for (const [key, value] of Object.entries(buttonsIn)) {
    if (!(key in ADD_MEMBER_BUTTONS)) throw new RangeError(`Unknown add-member button: ${key}`);
    if (value !== 'SHOWN' && value !== 'HIDDEN') throw new RangeError(`${key} must be SHOWN or HIDDEN`);
    buttons[key] = value;
  }
  const rules: Record<string, boolean> = {};
  for (const [key, value] of Object.entries(rulesIn)) {
    if (!(key in ADD_MEMBER_RULES)) throw new RangeError(`Unknown add-member rule: ${key}`);
    if (typeof value !== 'boolean') throw new RangeError(`${key} must be true or false`);
    rules[key] = value;
  }
  const full = readLayout({ fields, buttons, rules }, { requirePhoto: false, requireGender: false, requireBirthDate: false, requireIdentity: false, requireEmergencyContact: false });
  const required = {} as RequiredColumns;
  for (const [field, column] of Object.entries(REQUIRED_COLUMNS) as [AddMemberField, RequiredColumn][]) {
    required[column] = fields[field] === 'REQUIRED';
    // The column holds "required"; the JSON only needs to remember "hidden".
    if (fields[field] === 'REQUIRED') full.fields[field] = 'OPTIONAL';
  }
  return { json: full as unknown as Prisma.InputJsonObject, required };
}

const THREE_WORDS = /\S+\s+\S+\s+\S+/;

export function hasThreeWords(name: string): boolean {
  return THREE_WORDS.test(name.trim());
}

// A simple shape check; the address is not verified by sending mail.
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
