import { describe, expect, it } from 'vitest';
import {
  amountFromPercent,
  emptyFollowUp,
  emptyHealth,
  emptyMember,
  emptySubscription,
  endDateOf,
  enrollmentBody,
  finalPrice,
  healthAnswered,
  healthProfileBody,
  normalizeForm,
  hadPrivateDetails,
  withoutPrivateDetails,
  paidTotal,
  percentFromAmount,
  stepOneProblems,
  toCents,
} from './enrollmentForm';

describe('add member form rules', () => {
  it('keeps the discount percent and amount in step, in whole cents', () => {
    expect(amountFromPercent('15000.00', '10')).toBe('1500.00');
    expect(percentFromAmount('15000.00', '1000')).toBe('6.67');
    expect(amountFromPercent('99.99', '15')).toBe('15.00');
    expect(percentFromAmount('100.00', '150')).toBe('');
    expect(finalPrice('15000.00', '1500.00')).toBe('13500.00');
    expect(toCents('12.5')).toBe(1250);
    expect(toCents('1.234')).toBeNull();
  });

  it('adds up split payments and works out the end date', () => {
    expect(paidTotal([{ method: 'CASH', amount: '10000', reference: '' }, { method: 'CARD', amount: '5000.50', reference: '' }])).toBe('15000.50');
    expect(endDateOf('2026-12-20', 30)).toBe('2027-01-18');
    expect(endDateOf('', 30)).toBe('');
  });

  it('blocks Next on step 1 for missing name or phone, half an identity, or a minor without a guardian', () => {
    const rules = { requireGuardianForMinors: true };
    expect(stepOneProblems(emptyMember, rules, '2026-12-16')).toEqual(['name', 'phone']);
    const minor = { ...emptyMember, fullName: 'سارة', phone: '+249912345678', birthDate: '2012-03-01', identityType: 'PASSPORT' as const };
    expect(stepOneProblems(minor, rules, '2026-12-16')).toEqual(['identityPair', 'guardian']);
    expect(stepOneProblems({ ...minor, identityNumber: 'P1', guardianName: 'الأب', guardianPhone: '+249912345679' }, rules, '2026-12-16')).toEqual([]);
    expect(stepOneProblems({ ...minor, identityNumber: 'P1' }, { requireGuardianForMinors: false }, '2026-12-16')).toEqual([]);
  });

  it('sends only filled fields, the discount as an amount and payments above zero', () => {
    const body = enrollmentBody({
      step: 2,
      member: { ...emptyMember, fullName: ' سارة ', phone: '+249912345678', gender: 'FEMALE' },
      subscription: {
        ...emptySubscription('2026-12-16', 'seller-1'),
        planId: 'plan-1', discountAmount: '1500', paymentMode: 'PARTIAL',
        payments: [{ method: 'CASH', amount: '5000', reference: '' }, { method: 'CARD', amount: '', reference: 'x' }],
      },
      overrideReason: '',
      followUp: emptyFollowUp('2026-12-16', null),
      health: emptyHealth,
    }, 'branch-1', 'draft-1');
    expect(body).toEqual({
      branchId: 'branch-1',
      draftId: 'draft-1',
      member: { fullName: 'سارة', phone: '+249912345678', gender: 'FEMALE' },
      subscription: {
        planId: 'plan-1', paymentMode: 'PARTIAL', startDate: '2026-12-16', discountAmount: '1500.00', sellerId: 'seller-1',
        payments: [{ method: 'CASH', amount: '5000.00' }],
      },
    });
    const memberOnly = enrollmentBody({ step: 2, member: { ...emptyMember, fullName: 'أحمد', phone: '+249912345670' }, subscription: { ...emptySubscription('2026-12-16'), enabled: false }, overrideReason: ' سبب ', followUp: emptyFollowUp('2026-12-16', null), health: emptyHealth }, 'b', null);
    expect(memberOnly).toEqual({ branchId: 'b', member: { fullName: 'أحمد', phone: '+249912345670' }, overrideReason: 'سبب' });
  });

  it('counts health answers and sends only the given ones, numbers as numbers', () => {
    const health = { ...emptyHealth, goal: 'FITNESS', heightCm: '175', weightKg: '82.5', injuries: ' لا يوجد ', doctorClearance: 'no' as const };
    expect(healthAnswered(emptyHealth)).toEqual({ answered: 0, total: 11, questionsAnswered: false });
    expect(healthAnswered(health)).toEqual({ answered: 5, total: 11, questionsAnswered: false });
    expect(healthProfileBody(health)).toEqual({ goal: 'FITNESS', heightCm: 175, weightKg: '82.5', injuries: 'لا يوجد', doctorClearance: false });
    expect(healthProfileBody({ ...emptyHealth, weightKg: '8' })).toBeNull();
  });

  it('suggests a follow-up from the settings and fills old drafts', () => {
    expect(emptyFollowUp('2026-12-30', 7, 'u1')).toMatchObject({ enabled: true, date: '2027-01-06', assignedToId: 'u1' });
    expect(emptyFollowUp('2026-12-30', null).enabled).toBe(false);
    const old = normalizeForm({ step: 2, member: { ...emptyMember, fullName: 'قديم' }, subscription: emptySubscription('2026-12-16') }, '2026-12-16');
    expect(old.health).toEqual(emptyHealth);
    expect(old.followUp.enabled).toBe(false);
    expect(old.subscription.trainerNote).toBe('');
    const withFollowUp = enrollmentBody({ ...old, followUp: { ...old.followUp, enabled: true, date: '2026-12-20', time: '09:30', note: ' اتصال ' } }, 'b', null);
    expect(withFollowUp.followUp).toMatchObject({ channel: 'CALL', note: 'اتصال', dueAt: expect.stringMatching(/^2026-12-2/) });
  });
});

describe('form kept after a save with no answer', () => {
  it('keeps no identity, guardian, emergency contact or notes', () => {
    const form = {
      step: 1 as const,
      member: { ...emptyMember, fullName: 'سارة', phone: '0912345678', identityType: 'PASSPORT' as const, identityNumber: 'A1234567', guardianName: 'أحمد', guardianPhone: '0911111111', emergencyContactPhone: '0922222222', notes: 'ملاحظة' },
      subscription: emptySubscription('2026-12-16'),
      overrideReason: '',
      followUp: emptyFollowUp('2026-12-16', null),
      health: { ...emptyHealth, medicalConditions: 'ربو', medications: 'دواء' },
    };
    const kept = withoutPrivateDetails(form);
    expect(JSON.stringify(kept)).not.toContain('ربو');
    expect(kept.health).toEqual(emptyHealth);
    expect(hadPrivateDetails({ ...kept, health: { ...emptyHealth, allergies: 'فول' } })).toBe(true);
    expect(JSON.stringify(kept)).not.toContain('A1234567');
    expect(JSON.stringify(kept)).not.toContain('0911111111');
    expect(JSON.stringify(kept)).not.toContain('0922222222');
    expect(kept.member.fullName).toBe('سارة');
    expect(kept.member.identityType).toBe('PASSPORT');
    expect(hadPrivateDetails(form)).toBe(true);
    expect(hadPrivateDetails(kept)).toBe(false);
  });
});
