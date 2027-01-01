// MEM-ADD-001: the add-member form as the screen keeps it, and the small rules the screen applies before the
// server checks them again. Money is kept as strings with two decimals and computed in whole cents.

import { cleanCode } from '../offers/offersShared';

export type IdentityType = 'NATIONAL_ID' | 'PASSPORT' | 'RESIDENCE_PERMIT' | 'OTHER';
export type PaymentMethod = 'CASH' | 'CARD' | 'BANK_TRANSFER' | 'MOBILE_WALLET';

export type MemberStep = {
  fullName: string;
  phone: string;
  gender: '' | 'MALE' | 'FEMALE';
  birthDate: string;
  identityType: '' | IdentityType;
  identityNumber: string;
  guardianName: string;
  guardianPhone: string;
  guardianRelation: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  notes: string;
  // MEM-ADD-004: a small PNG, JPEG or WebP data URL, or ''.
  photo: string;
  // MEM-ADD-005: shown when the owner turns them on in the add-member layout.
  email: string;
  inviteCode: string;
};

export type PaymentLine = { method: PaymentMethod; amount: string; reference: string };

// Set the amount of the first payment line, keeping its method and reference.
export function withFirstAmount(payments: PaymentLine[], amount: string): PaymentLine[] {
  const [first, ...rest] = payments;
  return first ? [{ ...first, amount }, ...rest] : payments;
}

export type SubscriptionStep = {
  enabled: boolean;
  typeId: string;
  planId: string;
  sellerId: string;
  trainerId: string;
  source: string;
  startDate: string;
  discountPercent: string;
  discountAmount: string;
  paymentMode: 'FULL' | 'PARTIAL';
  payments: PaymentLine[];
  note: string;
  // SUB-INST-01: with a partial payment, the number of instalments, first payment included; 0 = no schedule.
  instalmentCount: number;
  // MEM-ADD-002: extra preferences for the trainer.
  preferredTime: '' | TimeOfDay;
  trainerNote: string;
  // SUB-REASONS-01: the reason for a discount, when Subscription settings → 10 asks for one.
  discountReason?: string;
  // SMALL-01: the coupon for this sale, as typed.
  couponCode?: string;
};

export type TimeOfDay = 'MORNING' | 'AFTERNOON' | 'EVENING';
export type FollowUpChannel = 'CALL' | 'WHATSAPP' | 'VISIT' | 'OTHER';

// MEM-ADD-002: the next contact with the member, planned at registration.
export type FollowUpStep = { enabled: boolean; date: string; time: string; channel: FollowUpChannel; note: string; assignedToId: string };

// MEM-ADD-002: the eleven answers of the sport and health profile, kept as text while typing.
export type HealthStep = {
  goal: string;
  fitnessLevel: string;
  preferredTime: string;
  daysPerWeek: string;
  heightCm: string;
  weightKg: string;
  injuries: string;
  medicalConditions: string;
  medications: string;
  allergies: string;
  doctorClearance: '' | 'yes' | 'no';
};

export type EnrollmentForm = {
  step: 1 | 2;
  member: MemberStep;
  subscription: SubscriptionStep;
  overrideReason: string;
  followUp: FollowUpStep;
  health: HealthStep;
};

export const emptyHealth: HealthStep = {
  goal: '', fitnessLevel: '', preferredTime: '', daysPerWeek: '', heightCm: '', weightKg: '',
  injuries: '', medicalConditions: '', medications: '', allergies: '', doctorClearance: '',
};

export const HEALTH_QUESTIONS: (keyof HealthStep)[] = ['injuries', 'medicalConditions', 'medications', 'allergies', 'doctorClearance'];

export function healthAnswered(health: HealthStep): { answered: number; total: number; questionsAnswered: boolean } {
  const keys = Object.keys(emptyHealth) as (keyof HealthStep)[];
  const given = (key: keyof HealthStep) => health[key].trim().length > 0;
  return { answered: keys.filter(given).length, total: keys.length, questionsAnswered: HEALTH_QUESTIONS.every(given) };
}

// The suggested follow-up: `days` after today at 10:00, given to `assignee`. Off when the settings suggest none.
export function emptyFollowUp(today: string, days: number | null, assignee = ''): FollowUpStep {
  const date = days === null ? today : addDaysTo(today, days);
  return { enabled: days !== null, date, time: '10:00', channel: 'CALL', note: '', assignedToId: assignee };
}

export function addDaysTo(day: string, days: number): string {
  const d = new Date(`${day}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// A draft saved before MEM-ADD-002 lacks the newer parts; fill them with empty values.
export function normalizeForm(data: Partial<EnrollmentForm> & Pick<EnrollmentForm, 'member' | 'subscription'>, today: string): EnrollmentForm {
  return {
    step: data.step === 2 ? 2 : 1,
    member: { ...emptyMember, ...data.member },
    subscription: { ...emptySubscription(today), ...data.subscription },
    overrideReason: data.overrideReason ?? '',
    followUp: { ...emptyFollowUp(today, null), ...data.followUp },
    health: { ...emptyHealth, ...data.health },
  };
}

export const emptyMember: MemberStep = {
  fullName: '', phone: '', gender: '', birthDate: '', identityType: '', identityNumber: '',
  guardianName: '', guardianPhone: '', guardianRelation: '', emergencyContactName: '', emergencyContactPhone: '', notes: '', photo: '',
  email: '', inviteCode: '',
};

export function emptySubscription(today: string, sellerId = ''): SubscriptionStep {
  return {
    enabled: true, typeId: '', planId: '', sellerId, trainerId: '', source: '', startDate: today,
    discountPercent: '', discountAmount: '', paymentMode: 'FULL', payments: [{ method: 'CASH', amount: '', reference: '' }], note: '',
    instalmentCount: 0, preferredTime: '', trainerNote: '',
  };
}

const MONEY = /^\d{1,10}(\.\d{1,2})?$/;

export function toCents(value: string): number | null {
  const trimmed = value.trim();
  if (!MONEY.test(trimmed)) return null;
  const [whole, fraction = ''] = trimmed.split('.');
  return Number(whole) * 100 + Number((fraction + '00').slice(0, 2));
}

export function fromCents(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

// The discount the other field shows when one of them is typed. Rounded half up to cents / hundredths.
export function amountFromPercent(price: string, percent: string): string {
  const cents = toCents(price);
  const p = Number(percent);
  if (cents === null || percent.trim() === '' || !Number.isFinite(p) || p < 0 || p > 100) return '';
  return fromCents(Math.round((cents * p) / 100));
}

export function percentFromAmount(price: string, amount: string): string {
  const cents = toCents(price);
  const a = toCents(amount);
  if (cents === null || cents === 0 || a === null || a > cents) return '';
  return (Math.round((a * 10000) / cents) / 100).toFixed(2);
}

export function finalPrice(price: string, discountAmount: string): string {
  const cents = toCents(price) ?? 0;
  const discount = toCents(discountAmount) ?? 0;
  return fromCents(Math.max(0, cents - discount));
}

export function paidTotal(payments: PaymentLine[]): string {
  return fromCents(payments.reduce((sum, p) => sum + (toCents(p.amount) ?? 0), 0));
}

// End date shown before the server quote arrives: start + duration - 1.
export function endDateOf(startDate: string, durationDays: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || durationDays < 1) return '';
  const date = new Date(`${startDate}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + durationDays - 1);
  return date.toISOString().slice(0, 10);
}

export function ageOn(birthDate: string, day: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate) || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const [by = 0, bm = 0, bd = 0] = birthDate.split('-').map(Number);
  const [y = 0, m = 0, d = 0] = day.split('-').map(Number);
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
}

export type StepOneProblem = 'name' | 'phone' | 'identityPair' | 'identityRequired' | 'guardian' | 'email' | 'inviteCode';

// What stops "Next" on step 1. An identity the settings require can still be overridden on step 2.
// MEM-ADD-005: the phone is needed unless the owner made it optional; a typed email or invite code must look right.
export function stepOneProblems(
  member: MemberStep,
  rules: { requireGuardianForMinors: boolean },
  today: string,
  layout: { phoneRequired: boolean } = { phoneRequired: true },
): StepOneProblem[] {
  const problems: StepOneProblem[] = [];
  if (member.fullName.trim().length < 2) problems.push('name');
  if (layout.phoneRequired && !member.phone.trim()) problems.push('phone');
  if (member.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(member.email.trim())) problems.push('email');
  if (member.inviteCode.trim() && !/^INV-[A-HJ-NP-Z2-9]{8}$/.test(member.inviteCode.trim().toUpperCase())) problems.push('inviteCode');
  if (Boolean(member.identityType) !== Boolean(member.identityNumber.trim())) problems.push('identityPair');
  const age = ageOn(member.birthDate, today);
  if (rules.requireGuardianForMinors && age !== null && age < 18 && !(member.guardianName.trim() && member.guardianPhone.trim())) problems.push('guardian');
  return problems;
}

// MEM-ADD-004: the fields the subscription settings make required. A missing one is a rule the server can let
// through with an override reason, like a missing identity document.
export type RequiredFieldRules = { requirePhoto?: boolean; requireGender?: boolean; requireBirthDate?: boolean; requireEmergencyContact?: boolean };
export type RequiredFieldCode = 'PHOTO_REQUIRED' | 'GENDER_REQUIRED' | 'BIRTH_DATE_REQUIRED' | 'EMERGENCY_CONTACT_REQUIRED';

export function missingRequiredFields(member: MemberStep, rules: RequiredFieldRules): RequiredFieldCode[] {
  const missing: RequiredFieldCode[] = [];
  if (rules.requirePhoto && !member.photo) missing.push('PHOTO_REQUIRED');
  if (rules.requireGender && !member.gender) missing.push('GENDER_REQUIRED');
  if (rules.requireBirthDate && !member.birthDate) missing.push('BIRTH_DATE_REQUIRED');
  if (rules.requireEmergencyContact && !(member.emergencyContactName.trim() && member.emergencyContactPhone.trim())) missing.push('EMERGENCY_CONTACT_REQUIRED');
  return missing;
}

// MEM-ADD-004: the guardian fields are folded away unless something asks for them: the chosen package needs a
// guardian, the member is under 18 while the minors rule is on, or guardian details were already typed.
export function guardianNeeded(
  member: MemberStep,
  rules: { requireGuardianForMinors: boolean },
  plan: { guardianRequired?: boolean } | null,
  today: string,
): { shown: boolean; required: boolean; reason: 'plan' | 'minor' | null } {
  if (plan?.guardianRequired) return { shown: true, required: true, reason: 'plan' };
  const age = ageOn(member.birthDate, today);
  if (rules.requireGuardianForMinors && age !== null && age < 18) return { shown: true, required: true, reason: 'minor' };
  const typed = Boolean(member.guardianName.trim() || member.guardianPhone.trim() || member.guardianRelation.trim());
  return { shown: typed, required: false, reason: null };
}

// The form kept in a draft: the photo is left out, so a draft stays small. It is chosen again when the draft is opened.
export function draftData(form: EnrollmentForm): EnrollmentForm {
  return { ...form, member: { ...form.member, photo: '' } };
}

// The body sent to POST /enrollments. Empty fields are left out so the server's optional rules apply.
// What is kept in the browser for a save that got no answer: the form without identity, guardian, emergency
// contact, notes or health answers, which staff type again. The photo is kept (MEM-ADD-004): a new camera shot
// would never match the first one, and the same save has to be sent again unchanged. The save itself is matched by a hash of the full body.
export const PRIVATE_MEMBER_FIELDS = [
  'identityNumber', 'guardianName', 'guardianPhone', 'guardianRelation', 'emergencyContactName', 'emergencyContactPhone', 'notes',
] as const;

export function withoutPrivateDetails(form: EnrollmentForm): EnrollmentForm {
  const member = { ...form.member };
  for (const field of PRIVATE_MEMBER_FIELDS) member[field] = '';
  return { ...form, member, health: emptyHealth };
}

export function hadPrivateDetails(form: EnrollmentForm): boolean {
  return PRIVATE_MEMBER_FIELDS.some((field) => form.member[field].trim() !== '')
    || Object.values(form.health).some((value) => String(value).trim() !== '');
}

export function enrollmentBody(form: EnrollmentForm, branchId: string, draftId: string | null): Record<string, unknown> {
  // A draft saved before MEM-ADD-005 has no email or invite code.
  const m = { ...emptyMember, ...form.member };
  const member: Record<string, unknown> = { fullName: m.fullName.trim() };
  const optional: [string, string][] = [
    // MEM-ADD-005: the phone may be empty when the owner made it optional.
    ['phone', m.phone.trim()], ['email', m.email.trim()], ['inviteCode', m.inviteCode.trim().toUpperCase()],
    ['gender', m.gender], ['birthDate', m.birthDate], ['identityType', m.identityType], ['identityNumber', m.identityNumber.trim()],
    ['guardianName', m.guardianName.trim()], ['guardianPhone', m.guardianPhone.trim()], ['guardianRelation', m.guardianRelation.trim()],
    ['emergencyContactName', m.emergencyContactName.trim()], ['emergencyContactPhone', m.emergencyContactPhone.trim()], ['notes', m.notes.trim()],
    ['photo', m.photo],
  ];
  for (const [key, value] of optional) if (value) member[key] = value;
  const body: Record<string, unknown> = { branchId, member };
  const s = form.subscription;
  if (s.enabled && s.planId) {
    const subscription: Record<string, unknown> = {
      planId: s.planId,
      paymentMode: s.paymentMode,
      payments: s.payments
        .filter((p) => (toCents(p.amount) ?? 0) > 0)
        .map((p) => ({ method: p.method, amount: fromCents(toCents(p.amount)!), ...(p.reference.trim() ? { reference: p.reference.trim() } : {}) })),
    };
    if (s.startDate) subscription.startDate = s.startDate;
    if (s.discountAmount.trim() && (toCents(s.discountAmount) ?? 0) > 0) {
      subscription.discountAmount = fromCents(toCents(s.discountAmount)!);
      if (s.discountReason?.trim()) subscription.discountReason = s.discountReason.trim();
    }
    if (s.couponCode?.trim()) subscription.couponCode = cleanCode(s.couponCode);
    if (s.sellerId) subscription.sellerId = s.sellerId;
    if (s.trainerId) subscription.trainerId = s.trainerId;
    if (s.source.trim()) subscription.source = s.source.trim();
    if (s.note.trim()) subscription.paymentNote = s.note.trim();
    if (s.preferredTime) subscription.preferredTime = s.preferredTime;
    if (s.trainerNote.trim()) subscription.trainerNote = s.trainerNote.trim();
    if (s.paymentMode === 'PARTIAL' && s.instalmentCount >= 2) subscription.instalmentCount = s.instalmentCount;
    body.subscription = subscription;
  }
  const f = form.followUp;
  if (f.enabled && f.date) {
    const dueAt = new Date(`${f.date}T${f.time || '10:00'}:00`);
    if (!Number.isNaN(dueAt.getTime())) {
      body.followUp = {
        dueAt: dueAt.toISOString(),
        channel: f.channel,
        ...(f.note.trim() ? { note: f.note.trim() } : {}),
        ...(f.assignedToId ? { assignedToId: f.assignedToId } : {}),
      };
    }
  }
  const healthBody = healthProfileBody(form.health);
  if (healthBody) body.healthProfile = healthBody;
  if (form.overrideReason.trim()) body.overrideReason = form.overrideReason.trim();
  if (draftId) body.draftId = draftId;
  return body;
}

// The health answers given so far, or null when none is given. Numbers are sent as numbers.
export function healthProfileBody(health: HealthStep): Record<string, unknown> | null {
  const out: Record<string, unknown> = {};
  for (const key of ['goal', 'fitnessLevel', 'preferredTime', 'injuries', 'medicalConditions', 'medications', 'allergies'] as const) {
    if (health[key].trim()) out[key] = health[key].trim();
  }
  for (const key of ['daysPerWeek', 'heightCm'] as const) {
    const n = Number(health[key]);
    if (health[key].trim() && Number.isInteger(n)) out[key] = n;
  }
  if (/^\d{2,3}(\.\d)?$/.test(health.weightKg.trim())) out.weightKg = health.weightKg.trim();
  if (health.doctorClearance) out.doctorClearance = health.doctorClearance === 'yes';
  return Object.keys(out).length ? out : null;
}
