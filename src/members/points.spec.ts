import { Prisma } from '@prisma/client';
import { awardSalePoints, daysFor, pointsExpireOn } from './points';

// SUB-POINTS-01: the small rules behind rewards and points.
describe('reward points', () => {
  it('ends points after the set days, or never when the days are 0', () => {
    expect(pointsExpireOn('2026-12-24', 365)).toBe('2027-12-24');
    expect(pointsExpireOn('2026-02-28', 1)).toBe('2026-03-01');
    expect(pointsExpireOn('2026-12-24', 0)).toBeNull();
  });

  it('counts whole free days only, and none for a negative or unpriced balance', () => {
    expect(daysFor(260, 100)).toBe(2);
    expect(daysFor(99, 100)).toBe(0);
    expect(daysFor(-50, 100)).toBe(0);
    expect(daysFor(500, 0)).toBe(0);
  });

  it('gives no sale points, and reads nothing, for a free sale or a package with no points', async () => {
    const findUnique = jest.fn();
    const tx = { subscriptionSettings: { findUnique } } as unknown as Prisma.TransactionClient;
    const sale = { memberId: 'm', branchId: 'b', subscriptionId: 's', today: '2026-12-24', createdById: 'u' };
    await expect(awardSalePoints(tx, { ...sale, planPoints: 250, price: new Prisma.Decimal(0) })).resolves.toBe(0);
    await expect(awardSalePoints(tx, { ...sale, planPoints: 0, price: new Prisma.Decimal(500) })).resolves.toBe(0);
    expect(findUnique).not.toHaveBeenCalled();
  });
});
