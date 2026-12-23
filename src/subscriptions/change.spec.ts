import { Prisma } from '@prisma/client';
import { breaksStage, changeCredit, changeDirection } from './change.service';

const d = (v: string | number) => new Prisma.Decimal(v);

describe('SUB-CHANGE-01 package change rules', () => {
  it('credits the share of days left, rounded down to the cent', () => {
    expect(changeCredit({ base: d(3000), totalDays: 30, remainingDays: 20, totalSessions: null, remainingSessions: null }).toFixed(2)).toBe('2000.00');
    expect(changeCredit({ base: d(1000), totalDays: 30, remainingDays: 10, totalSessions: null, remainingSessions: null }).toFixed(2)).toBe('333.33');
  });

  it('uses the share of sessions left when fewer sessions than days are left', () => {
    expect(changeCredit({ base: d(1200), totalDays: 30, remainingDays: 30, totalSessions: 12, remainingSessions: 3 }).toFixed(2)).toBe('300.00');
    // More sessions than days left: the days decide.
    expect(changeCredit({ base: d(1200), totalDays: 30, remainingDays: 15, totalSessions: 12, remainingSessions: 12 }).toFixed(2)).toBe('600.00');
  });

  it('gives no credit for nothing paid or nothing left', () => {
    expect(changeCredit({ base: d(0), totalDays: 30, remainingDays: 30, totalSessions: null, remainingSessions: null }).toFixed(2)).toBe('0.00');
    expect(changeCredit({ base: d(900), totalDays: 30, remainingDays: 0, totalSessions: null, remainingSessions: null }).toFixed(2)).toBe('0.00');
    // An upcoming subscription keeps the whole base.
    expect(changeCredit({ base: d(900), totalDays: 30, remainingDays: 30, totalSessions: null, remainingSessions: null }).toFixed(2)).toBe('900.00');
  });

  it('calls the same or a higher price an upgrade', () => {
    expect(changeDirection(d(1000), d(1500))).toBe('UPGRADE');
    expect(changeDirection(d(1000), d(1000))).toBe('UPGRADE');
    expect(changeDirection(d(1000), d(800))).toBe('DOWNGRADE');
  });

  it('keeps a staged package type within its type, longer to upgrade and shorter to downgrade', () => {
    const gym = 'type-gym';
    const pt = 'type-pt';
    const month = { typeId: gym, durationDays: 30 };
    expect(breaksStage({ stageTypeIds: [gym], direction: 'UPGRADE', from: month, to: { typeId: gym, durationDays: 90 } })).toBe(false);
    expect(breaksStage({ stageTypeIds: [gym], direction: 'UPGRADE', from: month, to: { typeId: gym, durationDays: 30 } })).toBe(true);
    expect(breaksStage({ stageTypeIds: [gym], direction: 'UPGRADE', from: month, to: { typeId: pt, durationDays: 90 } })).toBe(true);
    expect(breaksStage({ stageTypeIds: [gym], direction: 'DOWNGRADE', from: { typeId: gym, durationDays: 90 }, to: month })).toBe(false);
    // Types without stages change freely.
    expect(breaksStage({ stageTypeIds: [pt], direction: 'UPGRADE', from: month, to: { typeId: null, durationDays: 7 } })).toBe(false);
    expect(breaksStage({ stageTypeIds: [], direction: 'UPGRADE', from: month, to: { typeId: pt, durationDays: 7 } })).toBe(false);
  });
});
