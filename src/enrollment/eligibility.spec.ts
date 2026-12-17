import { Prisma } from '@prisma/client';
import { ageOn, discountFloor, quotePrice } from '../subscriptions/sale-rules';
import { checkEligibility, type EligibilitySettings } from './eligibility';

const settings: EligibilitySettings = {
  requireIdentity: false,
  requireGuardianForMinors: false,
  ptRequiresGymMembership: false,
  ptMinAge: 16,
  ptPlanTypeIds: ['pt-type'],
  requirePhoto: false,
  requireGender: false,
  requireBirthDate: false,
  requireEmergencyContact: false,
};
const newMember = { hasIdentity: false, hasGuardian: false, hasGymMembership: false };
const plainPlan = { typeId: null, eligibleGender: null, minAge: null, maxAge: null, guardianRequired: false };

describe('MEM-ADD-001 sale rules', () => {
  it('derives the amount from a percent and the percent from an amount', () => {
    const list = new Prisma.Decimal('15000.00');
    const byPercent = quotePrice(list, { percent: '10' });
    expect(byPercent.discountAmount.toFixed(2)).toBe('1500.00');
    expect(byPercent.finalPrice.toFixed(2)).toBe('13500.00');
    const byAmount = quotePrice(list, { amount: '1000.00' });
    expect(byAmount.discountPercent.toFixed(2)).toBe('6.67');
    expect(byAmount.finalPrice.toFixed(2)).toBe('14000.00');
    expect(quotePrice(list, {}).finalPrice.toFixed(2)).toBe('15000.00');
  });

  it('refuses a discount larger than the price or given both ways', () => {
    const list = new Prisma.Decimal('100.00');
    expect(() => quotePrice(list, { amount: '100.01' })).toThrow(RangeError);
    expect(() => quotePrice(list, { percent: '101' })).toThrow(RangeError);
    expect(() => quotePrice(list, { percent: '1', amount: '1' })).toThrow(RangeError);
  });

  it('rounds the discount floor to cents', () => {
    expect(discountFloor(new Prisma.Decimal('99.99'), new Prisma.Decimal('15')).toFixed(2)).toBe('84.99');
    expect(discountFloor(new Prisma.Decimal('200.00'), new Prisma.Decimal('0')).toFixed(2)).toBe('200.00');
  });

  it('counts whole years only after the birthday', () => {
    expect(ageOn('2010-06-15', '2026-06-14')).toBe(15);
    expect(ageOn('2010-06-15', '2026-06-15')).toBe(16);
    expect(ageOn('2008-02-29', '2026-02-28')).toBe(17);
  });
});

describe('MEM-ADD-001 eligibility', () => {
  it('asks nothing with the default settings and a plain plan', () => {
    expect(checkEligibility(settings, newMember, plainPlan, '2026-12-16')).toEqual([]);
  });

  it('requires an identity document only when the setting is on, and lets it be overridden', () => {
    const issues = checkEligibility({ ...settings, requireIdentity: true }, newMember, null, '2026-12-16');
    expect(issues).toEqual([expect.objectContaining({ code: 'IDENTITY_REQUIRED', overridable: true })]);
  });

  it('requires a guardian for a minor when the setting is on, without an override', () => {
    const minor = { ...newMember, birthDate: '2012-01-01' };
    const issues = checkEligibility({ ...settings, requireGuardianForMinors: true }, minor, null, '2026-12-16');
    expect(issues).toEqual([expect.objectContaining({ code: 'GUARDIAN_REQUIRED', overridable: false })]);
    expect(checkEligibility({ ...settings, requireGuardianForMinors: true }, { ...minor, hasGuardian: true }, null, '2026-12-16')).toEqual([]);
  });

  it('does not let an empty birth date skip the guardian rule', () => {
    const on = { ...settings, requireGuardianForMinors: true };
    expect(checkEligibility(on, newMember, null, '2026-12-16')).toEqual([expect.objectContaining({ code: 'GUARDIAN_BIRTH_DATE_REQUIRED', overridable: false })]);
    expect(checkEligibility(on, { ...newMember, hasGuardian: true }, null, '2026-12-16')).toEqual([]);
    expect(checkEligibility(on, { ...newMember, birthDate: '1990-01-01' }, null, '2026-12-16')).toEqual([]);
    expect(checkEligibility(settings, newMember, null, '2026-12-16')).toEqual([]);
  });

  it('keeps the plan age and gender rules even for an override holder', () => {
    const plan = { typeId: null, eligibleGender: 'FEMALE' as const, minAge: 18, maxAge: null, guardianRequired: false };
    const issues = checkEligibility(settings, { ...newMember, gender: 'MALE', birthDate: '2015-01-01' }, plan, '2026-12-16');
    expect(issues.map((i) => [i.code, i.overridable])).toEqual([['PLAN_GENDER', false], ['PLAN_AGE', false]]);
    const noBirthDate = checkEligibility(settings, { ...newMember, gender: 'FEMALE' }, plan, '2026-12-16');
    expect(noBirthDate.map((i) => [i.code, i.overridable])).toEqual([['PLAN_BIRTH_DATE_REQUIRED', true]]);
  });

  it('applies the personal training rule to the listed plan types only', () => {
    const pt = { ...plainPlan, typeId: 'pt-type' };
    const on = { ...settings, ptRequiresGymMembership: true };
    const young = checkEligibility(on, { ...newMember, birthDate: '2012-05-01' }, pt, '2026-12-16');
    expect(young.map((i) => i.code)).toEqual(['PT_MIN_AGE', 'PT_GYM_MEMBERSHIP_REQUIRED']);
    expect(young.every((i) => i.overridable)).toBe(true);
    const adultWithGym = checkEligibility(on, { ...newMember, birthDate: '1990-05-01', hasGymMembership: true }, pt, '2026-12-16');
    expect(adultWithGym).toEqual([]);
    expect(checkEligibility(on, newMember, { ...plainPlan, typeId: 'gym-type' }, '2026-12-16')).toEqual([]);
  });
});

describe('MEM-ADD-004 required details and guardian packages', () => {
  const allRequired = { ...settings, requirePhoto: true, requireGender: true, requireBirthDate: true, requireEmergencyContact: true };

  it('asks for the required details only when a member is added, and lets each be overridden', () => {
    const issues = checkEligibility(allRequired, newMember, null, '2026-12-16', { registration: true });
    expect(issues.map((i) => [i.code, i.overridable])).toEqual([
      ['PHOTO_REQUIRED', true], ['GENDER_REQUIRED', true], ['BIRTH_DATE_REQUIRED', true], ['EMERGENCY_CONTACT_REQUIRED', true],
    ]);
    // A sale to an existing member does not ask for them again.
    expect(checkEligibility(allRequired, newMember, plainPlan, '2026-12-16')).toEqual([]);
  });

  it('is satisfied when the details are given', () => {
    const complete = { ...newMember, hasPhoto: true, gender: 'MALE' as const, birthDate: '1990-01-01', hasEmergencyContact: true };
    expect(checkEligibility(allRequired, complete, null, '2026-12-16', { registration: true })).toEqual([]);
  });

  it('needs a guardian for a package marked so, whatever the age, without an override', () => {
    const plan = { ...plainPlan, guardianRequired: true };
    const adult = { ...newMember, birthDate: '1990-01-01' };
    expect(checkEligibility(settings, adult, plan, '2026-12-16')).toEqual([expect.objectContaining({ code: 'PLAN_GUARDIAN_REQUIRED', overridable: false })]);
    expect(checkEligibility(settings, { ...adult, hasGuardian: true }, plan, '2026-12-16')).toEqual([]);
  });

  it('asks for the guardian once when the minors rule already asks', () => {
    const plan = { ...plainPlan, guardianRequired: true };
    const minor = { ...newMember, birthDate: '2012-01-01' };
    const issues = checkEligibility({ ...settings, requireGuardianForMinors: true }, minor, plan, '2026-12-16');
    expect(issues.map((i) => i.code)).toEqual(['GUARDIAN_REQUIRED']);
  });
});
