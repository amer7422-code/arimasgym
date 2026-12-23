import { Prisma } from '@prisma/client';
import { defaultTransferFee, receiverDates, requestDecision } from './transfer.service';

// SUB-TRANSFER-01: the fee and the receiver's dates, without the database.
describe('transfer fee', () => {
  it('is the fixed amount, or the percent of the price rounded to two decimals', () => {
    expect(defaultTransferFee({ feeType: 'FIXED', feeValue: new Prisma.Decimal('2000') }, new Prisma.Decimal('15000')).toFixed(2)).toBe('2000.00');
    expect(defaultTransferFee({ feeType: 'PERCENT', feeValue: new Prisma.Decimal('10') }, new Prisma.Decimal('15000')).toFixed(2)).toBe('1500.00');
    expect(defaultTransferFee({ feeType: 'PERCENT', feeValue: new Prisma.Decimal('12.5') }, new Prisma.Decimal('99.99')).toFixed(2)).toBe('12.50');
  });
});

// SUB-TRANSFER-02: who may act on a waiting request.
describe('transfer request decisions', () => {
  const base = { requestedById: 'desk', firstApprovedById: null, canApproveFirst: false, canApproveFinal: false };

  it('never lets the requester approve or reject, only withdraw', () => {
    expect(requestDecision({ ...base, status: 'PENDING_FIRST', actorId: 'desk', canApproveFirst: true, canApproveFinal: true })).toEqual({ approve: false, reject: false, cancel: true });
    expect(requestDecision({ ...base, status: 'PENDING_FINAL', actorId: 'desk', canApproveFinal: true })).toEqual({ approve: false, reject: false, cancel: true });
  });

  it('takes the first approval from its holder, and the final one from someone else', () => {
    expect(requestDecision({ ...base, status: 'PENDING_FIRST', actorId: 'manager', canApproveFirst: true })).toEqual({ approve: true, reject: true, cancel: false });
    expect(requestDecision({ ...base, status: 'PENDING_FINAL', actorId: 'manager', firstApprovedById: 'manager', canApproveFirst: true, canApproveFinal: true }).approve).toBe(false);
    expect(requestDecision({ ...base, status: 'PENDING_FINAL', actorId: 'owner', firstApprovedById: 'manager', canApproveFinal: true })).toEqual({ approve: true, reject: true, cancel: true });
  });

  it('allows nothing on a closed request or without a permission', () => {
    expect(requestDecision({ ...base, status: 'APPROVED', actorId: 'owner', canApproveFinal: true })).toEqual({ approve: false, reject: false, cancel: false });
    expect(requestDecision({ ...base, status: 'PENDING_FINAL', actorId: 'trainer' })).toEqual({ approve: false, reject: false, cancel: false });
  });
});

describe('receiver dates', () => {
  const base = { today: '2026-12-22', giverStart: '2026-12-10', giverEnd: '2027-01-08', receiverLatestEnd: null, queueAfterActive: false };

  it('carries the days left from today', () => {
    expect(receiverDates(base)).toEqual({ remainingDays: 18, startDate: '2026-12-22', endDate: '2027-01-08' });
  });

  it('keeps an upcoming subscription whole, from its own start', () => {
    expect(receiverDates({ ...base, giverStart: '2026-12-25' })).toEqual({ remainingDays: 15, startDate: '2026-12-25', endDate: '2027-01-08' });
  });

  it('starts after the receiver\'s current subscription only when the settings say so', () => {
    const current = { ...base, receiverLatestEnd: '2026-12-31' };
    expect(receiverDates(current).startDate).toBe('2026-12-22');
    expect(receiverDates({ ...current, queueAfterActive: true })).toEqual({ remainingDays: 18, startDate: '2027-01-01', endDate: '2027-01-18' });
  });
});
