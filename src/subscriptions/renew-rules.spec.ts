import { Prisma } from '@prisma/client';
import { daysSinceLastEnd, isRenewalSale, isReturningMember, renewalsMarked, returningPriceFor, type PastSubscription } from './renew-rules';

// SUB-RENEW-01: Subscription settings → 6. Renewals and returning customers.
describe('renewals and returning customers', () => {
  const gymType = 'type-gym';
  const past: PastSubscription[] = [
    { planId: 'plan-a', typeId: gymType, endDate: '2026-11-30' },
    { planId: 'plan-b', typeId: null, endDate: '2026-12-10' },
  ];

  it('marks a renewal only while tagging is on, by package type or by package when it has no type', () => {
    expect(isRenewalSale({ autoTag: false }, { id: 'plan-c', typeId: gymType }, past)).toBe(false);
    expect(isRenewalSale({ autoTag: true }, { id: 'plan-c', typeId: gymType }, past)).toBe(true);
    expect(isRenewalSale({ autoTag: true }, { id: 'plan-c', typeId: 'type-pt' }, past)).toBe(false);
    expect(isRenewalSale({ autoTag: true }, { id: 'plan-b', typeId: null }, past)).toBe(true);
    expect(isRenewalSale({ autoTag: true }, { id: 'plan-d', typeId: null }, past)).toBe(false);
    expect(isRenewalSale({ autoTag: true }, { id: 'plan-a', typeId: gymType }, [])).toBe(false);
  });

  it('says that renewals are marked while tagging is on, or when one of the sales was marked before it was turned off', async () => {
    const db = (renewAutoTag: boolean) => ({ subscriptionSettings: { findUnique: async () => ({ renewAutoTag }) } }) as never;
    expect(await renewalsMarked(db(false), [{ isRenewal: false }])).toBe(false);
    expect(await renewalsMarked(db(false), [{ isRenewal: false }, { isRenewal: true }])).toBe(true);
    expect(await renewalsMarked(db(true), [])).toBe(true);
  });

  it('counts the days since the last subscription ended, and none while one still runs', () => {
    expect(daysSinceLastEnd(past, '2026-12-24')).toBe(14);
    expect(daysSinceLastEnd(past, '2026-12-10')).toBeNull();
    expect(daysSinceLastEnd([], '2026-12-24')).toBeNull();
  });

  it('treats a member as returning only with returning days set and that many days since the last end', () => {
    expect(isReturningMember({ returningDays: 0 }, past, '2026-12-24')).toBe(false);
    expect(isReturningMember({ returningDays: 3 }, past, '2026-12-24')).toBe(true);
    expect(isReturningMember({ returningDays: 14 }, past, '2026-12-24')).toBe(true);
    expect(isReturningMember({ returningDays: 15 }, past, '2026-12-24')).toBe(false);
    // A new member is not returning.
    expect(isReturningMember({ returningDays: 3 }, [], '2026-12-24')).toBe(false);
  });

  it('uses the returning price only when it is set, in the sale currency and below the list price', () => {
    const list = { price: new Prisma.Decimal('1500.00'), currency: 'SDG' };
    expect(returningPriceFor({ returningPrice: null, currency: 'SDG' }, list)).toBeNull();
    expect(returningPriceFor({ returningPrice: new Prisma.Decimal('1200.00'), currency: 'SDG' }, list)?.toFixed(2)).toBe('1200.00');
    expect(returningPriceFor({ returningPrice: new Prisma.Decimal('1200.00'), currency: 'USD' }, list)).toBeNull();
    expect(returningPriceFor({ returningPrice: new Prisma.Decimal('1500.00'), currency: 'SDG' }, list)).toBeNull();
  });
});
