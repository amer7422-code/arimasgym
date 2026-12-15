import { describe, expect, it } from 'vitest';
import {
  amountFromPercent,
  emptyMember,
  emptySubscription,
  endDateOf,
  enrollmentBody,
  finalPrice,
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
    const memberOnly = enrollmentBody({ step: 2, member: { ...emptyMember, fullName: 'أحمد', phone: '+249912345670' }, subscription: { ...emptySubscription('2026-12-16'), enabled: false }, overrideReason: ' سبب ' }, 'b', null);
    expect(memberOnly).toEqual({ branchId: 'b', member: { fullName: 'أحمد', phone: '+249912345670' }, overrideReason: 'سبب' });
  });
});
