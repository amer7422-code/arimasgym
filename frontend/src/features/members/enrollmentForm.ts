// MEM-ADD-001: the add-member form as the screen keeps it, and the small rules the screen applies before the
// server checks them again. Money is kept as strings with two decimals and computed in whole cents.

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
};

export type EnrollmentForm = { step: 1 | 2; member: MemberStep; subscription: SubscriptionStep; overrideReason: string };

export const emptyMember: MemberStep = {
  fullName: '', phone: '', gender: '', birthDate: '', identityType: '', identityNumber: '',
  guardianName: '', guardianPhone: '', guardianRelation: '', emergencyContactName: '', emergencyContactPhone: '', notes: '',
};

export function emptySubscription(today: string, sellerId = ''): SubscriptionStep {
  return {
    enabled: true, typeId: '', planId: '', sellerId, trainerId: '', source: '', startDate: today,
    discountPercent: '', discountAmount: '', paymentMode: 'FULL', payments: [{ method: 'CASH', amount: '', reference: '' }], note: '',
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

export type StepOneProblem = 'name' | 'phone' | 'identityPair' | 'identityRequired' | 'guardian';

// What stops "Next" on step 1. An identity the settings require can still be overridden on step 2.
export function stepOneProblems(member: MemberStep, rules: { requireGuardianForMinors: boolean }, today: string): StepOneProblem[] {
  const problems: StepOneProblem[] = [];
  if (member.fullName.trim().length < 2) problems.push('name');
  if (!member.phone.trim()) problems.push('phone');
  if (Boolean(member.identityType) !== Boolean(member.identityNumber.trim())) problems.push('identityPair');
  const age = ageOn(member.birthDate, today);
  if (rules.requireGuardianForMinors && age !== null && age < 18 && !(member.guardianName.trim() && member.guardianPhone.trim())) problems.push('guardian');
  return problems;
}

// The body sent to POST /enrollments. Empty fields are left out so the server's optional rules apply.
// What is kept in the browser for a save that got no answer: the form without identity, guardian, emergency
// contact or notes, which staff type again. The save itself is matched by a hash of the full body.
export const PRIVATE_MEMBER_FIELDS = [
  'identityNumber', 'guardianName', 'guardianPhone', 'guardianRelation', 'emergencyContactName', 'emergencyContactPhone', 'notes',
] as const;

export function withoutPrivateDetails(form: EnrollmentForm): EnrollmentForm {
  const member = { ...form.member };
  for (const field of PRIVATE_MEMBER_FIELDS) member[field] = '';
  return { ...form, member };
}

export function hadPrivateDetails(form: EnrollmentForm): boolean {
  return PRIVATE_MEMBER_FIELDS.some((field) => form.member[field].trim() !== '');
}

export function enrollmentBody(form: EnrollmentForm, branchId: string, draftId: string | null): Record<string, unknown> {
  const m = form.member;
  const member: Record<string, unknown> = { fullName: m.fullName.trim(), phone: m.phone.trim() };
  const optional: [string, string][] = [
    ['gender', m.gender], ['birthDate', m.birthDate], ['identityType', m.identityType], ['identityNumber', m.identityNumber.trim()],
    ['guardianName', m.guardianName.trim()], ['guardianPhone', m.guardianPhone.trim()], ['guardianRelation', m.guardianRelation.trim()],
    ['emergencyContactName', m.emergencyContactName.trim()], ['emergencyContactPhone', m.emergencyContactPhone.trim()], ['notes', m.notes.trim()],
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
    if (s.discountAmount.trim() && (toCents(s.discountAmount) ?? 0) > 0) subscription.discountAmount = fromCents(toCents(s.discountAmount)!);
    if (s.sellerId) subscription.sellerId = s.sellerId;
    if (s.trainerId) subscription.trainerId = s.trainerId;
    if (s.source.trim()) subscription.source = s.source.trim();
    if (s.note.trim()) subscription.paymentNote = s.note.trim();
    body.subscription = subscription;
  }
  if (form.overrideReason.trim()) body.overrideReason = form.overrideReason.trim();
  if (draftId) body.draftId = draftId;
  return body;
}
