import { Prisma } from '@prisma/client';
import { pointsLine } from '../whatsapp/automations.service';
import { awardSalePoints, daysFor, pointsExpireOn, pointsValue, saleEarns } from './points';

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
    await expect(awardSalePoints(tx, { ...sale, planPoints: 250, price: new Prisma.Decimal(0), renewalDaysLeft: null })).resolves.toBe(0);
    await expect(awardSalePoints(tx, { ...sale, planPoints: 0, price: new Prisma.Decimal(500), renewalDaysLeft: null })).resolves.toBe(0);
    expect(findUnique).not.toHaveBeenCalled();
  });

  it('lets a first sale earn, and a renewal only with its switch and within the days left (0 = any time)', () => {
    expect(saleEarns({ renewalEnabled: false, renewalDays: 7 }, null)).toBe(true);
    expect(saleEarns({ renewalEnabled: false, renewalDays: 7 }, 3)).toBe(false);
    expect(saleEarns({ renewalEnabled: true, renewalDays: 7 }, 7)).toBe(true);
    expect(saleEarns({ renewalEnabled: true, renewalDays: 7 }, 8)).toBe(false);
    expect(saleEarns({ renewalEnabled: true, renewalDays: 0 }, 60)).toBe(true);
  });

  it('values points at a rate, rounded down to the cent', () => {
    expect(pointsValue(150, { amount: new Prisma.Decimal('10.00'), points: 1 }).toFixed(2)).toBe('1500.00');
    expect(pointsValue(5, { amount: new Prisma.Decimal('1.00'), points: 3 }).toFixed(2)).toBe('1.66');
    expect(pointsValue(1, { amount: new Prisma.Decimal('0.50'), points: 100 }).toFixed(2)).toBe('0.00');
  });

  it('ends a renewal reminder with the balance and the free days it buys', () => {
    expect(pointsLine(260, 2)).toBe('رصيدك من النقاط: 260 نقطة، تكفي لـ 2 يوم مجاني.');
    expect(pointsLine(40, 0)).toBe('رصيدك من النقاط: 40 نقطة.');
  });
});
