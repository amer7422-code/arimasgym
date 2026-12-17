// MEM-ADD-005: the owner's choice of which add-member fields and buttons show and which fields are required.
// Mirrors src/enrollment/add-member-layout.ts on the server. Owner's rule: every field and button is customisable,
// and a feature added later adds its key here (and on the server), so the settings page lists it by itself.

export type FieldMode = 'HIDDEN' | 'OPTIONAL' | 'REQUIRED';
export type ButtonMode = 'SHOWN' | 'HIDDEN';

export const FIELD_MODES = {
  phone: ['OPTIONAL', 'REQUIRED'],
  photo: ['HIDDEN', 'OPTIONAL', 'REQUIRED'],
  gender: ['HIDDEN', 'OPTIONAL', 'REQUIRED'],
  birthDate: ['HIDDEN', 'OPTIONAL', 'REQUIRED'],
  identity: ['HIDDEN', 'OPTIONAL', 'REQUIRED'],
  email: ['HIDDEN', 'OPTIONAL', 'REQUIRED'],
  emergencyContact: ['HIDDEN', 'OPTIONAL', 'REQUIRED'],
  notes: ['HIDDEN', 'OPTIONAL', 'REQUIRED'],
  inviteCode: ['HIDDEN', 'OPTIONAL'],
  seller: ['HIDDEN', 'OPTIONAL', 'REQUIRED'],
  trainer: ['HIDDEN', 'OPTIONAL', 'REQUIRED'],
  source: ['HIDDEN', 'OPTIONAL', 'REQUIRED'],
} as const satisfies Record<string, readonly FieldMode[]>;

export type AddMemberField = keyof typeof FIELD_MODES;

export const BUTTONS = ['camera', 'saveDraft', 'helpVideo', 'suggestedTrainer', 'discount', 'installment', 'splitPayment', 'paymentNotes'] as const;
export type AddMemberButton = (typeof BUTTONS)[number];

export const RULES = ['threeWordName'] as const;
export type AddMemberRule = (typeof RULES)[number];

export type AddMemberLayout = {
  fields: Record<AddMemberField, FieldMode>;
  buttons: Record<AddMemberButton, ButtonMode>;
  rules: Record<AddMemberRule, boolean>;
};

export const DEFAULT_LAYOUT: AddMemberLayout = {
  fields: {
    phone: 'REQUIRED', photo: 'OPTIONAL', gender: 'OPTIONAL', birthDate: 'OPTIONAL', identity: 'OPTIONAL', email: 'HIDDEN',
    emergencyContact: 'OPTIONAL', notes: 'OPTIONAL', inviteCode: 'HIDDEN', seller: 'OPTIONAL', trainer: 'OPTIONAL', source: 'OPTIONAL',
  },
  buttons: {
    camera: 'SHOWN', saveDraft: 'SHOWN', helpVideo: 'SHOWN', suggestedTrainer: 'SHOWN', discount: 'SHOWN', installment: 'SHOWN',
    splitPayment: 'SHOWN', paymentNotes: 'SHOWN',
  },
  rules: { threeWordName: false },
};

// The layout the server sent, with defaults for anything missing (an older server sends none).
export function layoutOf(settings: { addMemberLayout?: Partial<AddMemberLayout> | null }): AddMemberLayout {
  const given = settings.addMemberLayout ?? {};
  return {
    fields: { ...DEFAULT_LAYOUT.fields, ...(given.fields ?? {}) },
    buttons: { ...DEFAULT_LAYOUT.buttons, ...(given.buttons ?? {}) },
    rules: { ...DEFAULT_LAYOUT.rules, ...(given.rules ?? {}) },
  };
}

export const shown = (layout: AddMemberLayout, field: AddMemberField) => layout.fields[field] !== 'HIDDEN';
export const required = (layout: AddMemberLayout, field: AddMemberField) => layout.fields[field] === 'REQUIRED';
export const buttonShown = (layout: AddMemberLayout, button: AddMemberButton) => layout.buttons[button] !== 'HIDDEN';

export function hasThreeWords(name: string): boolean {
  return /\S+\s+\S+\s+\S+/.test(name.trim());
}

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const INVITE_CODE_PATTERN = /^INV-[A-HJ-NP-Z2-9]{8}$/;

export type LayoutIssueCode = 'EMAIL_REQUIRED' | 'NOTES_REQUIRED' | 'SELLER_REQUIRED' | 'TRAINER_REQUIRED' | 'SOURCE_REQUIRED' | 'THREE_WORD_NAME';

// The same checks the server makes; each can be passed with an override reason, like the other required details.
export function layoutIssues(
  layout: AddMemberLayout,
  member: { fullName: string; email: string; notes: string },
  subscription: { sellerId: string; trainerId: string; source: string } | null,
): LayoutIssueCode[] {
  const out: LayoutIssueCode[] = [];
  if (required(layout, 'email') && !member.email.trim()) out.push('EMAIL_REQUIRED');
  if (required(layout, 'notes') && !member.notes.trim()) out.push('NOTES_REQUIRED');
  if (subscription) {
    if (required(layout, 'seller') && !subscription.sellerId) out.push('SELLER_REQUIRED');
    if (required(layout, 'trainer') && !subscription.trainerId) out.push('TRAINER_REQUIRED');
    if (required(layout, 'source') && !subscription.source.trim()) out.push('SOURCE_REQUIRED');
  }
  if (layout.rules.threeWordName && !hasThreeWords(member.fullName)) out.push('THREE_WORD_NAME');
  return out;
}
