import { BadRequestException, ConflictException } from '@nestjs/common';
import { OperatingCalendarRevisionService } from './operating-calendar-revision.service';
import type { StaffContext } from '../auth/staff-scope';
import type { ReconcileOperatingCalendarDto } from './financial-period.dto';

const staff: StaffContext = {
  userId: 'owner-1', roles: ['OWNER'], permissions: new Set(), branchScope: { kind: 'all' }, grants: [],
};

const dto: ReconcileOperatingCalendarDto = {
  startsOn: '2025-01-01',
  endsOn: '2025-02-15',
  timezone: 'Africa/Cairo',
  weeklyHours: [{ weekday: 0, openMinute: 480, closeMinute: 1320 }],
  closures: [{ startsOn: '2025-01-25', endsOn: '2025-01-25', reason: 'Documented holiday' }],
  evidenceReference: 'archive:branch-1:2025-calendar',
  reason: 'Reconciled from signed branch operating records',
  confirmed: true,
};

describe('OperatingCalendarRevisionService', () => {
  function setup() {
    const tx = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      branch: { findUnique: jest.fn().mockResolvedValue({ id: 'branch-1', timezone: 'Africa/Cairo' }) },
      branchOpeningHours: { findMany: jest.fn().mockResolvedValue([]) },
      branchClosure: { findMany: jest.fn().mockResolvedValue([]) },
      operatingCalendarRevision: {
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(null),
        update: jest.fn().mockResolvedValue(undefined),
        create: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'revision-1', ...data })),
      },
    };
    const prisma = {
      branch: { findUnique: jest.fn().mockResolvedValue({ id: 'branch-1', timezone: 'UTC' }) },
      operatingCalendarRevision: { findMany: jest.fn().mockResolvedValue([]) },
      $transaction: jest.fn(async (fn: (client: unknown) => unknown) => fn(tx)),
    };
    const audit = { record: jest.fn().mockResolvedValue(undefined) };
    return { service: new OperatingCalendarRevisionService(prisma as never, audit as never), prisma, tx, audit };
  }



  it('preserves branch-local dates across spring and fall DST transitions and timezone revisions', async () => {
    const { service, tx } = setup();
    const sundayHours = [{ weekday: 0, openMinute: 60, closeMinute: 180 }];
    tx.operatingCalendarRevision.findMany
      .mockResolvedValueOnce([{
        effectiveFrom: new Date('2026-03-01T00:00:00.000Z'),
        effectiveTo: null,
        timezone: 'America/New_York',
        weeklyHours: sundayHours,
        closures: [],
      }])
      .mockResolvedValueOnce([
        {
          effectiveFrom: new Date('2026-10-25T00:00:00.000Z'),
          effectiveTo: new Date('2026-11-01T00:00:00.000Z'),
          timezone: 'America/New_York',
          weeklyHours: sundayHours,
          closures: [],
        },
        {
          effectiveFrom: new Date('2026-11-01T00:00:00.000Z'),
          effectiveTo: null,
          timezone: 'America/Chicago',
          weeklyHours: sundayHours,
          closures: [],
        },
      ]);
    await expect(service.expectedOperatingDates(
      tx as never,
      'branch-1',
      new Date('2026-03-07T00:00:00.000Z'),
      new Date('2026-03-09T00:00:00.000Z'),
    )).resolves.toEqual(['2026-03-08']);
    await expect(service.expectedOperatingDates(
      tx as never,
      'branch-1',
      new Date('2026-10-31T00:00:00.000Z'),
      new Date('2026-11-02T00:00:00.000Z'),
    )).resolves.toEqual(['2026-11-01']);
  });


  it('fails closed when stored calendar snapshots contain malformed schedule, closure, or timezone data', async () => {
    const { service, tx } = setup();
    const base = {
      effectiveFrom: new Date('2025-01-01T00:00:00.000Z'),
      effectiveTo: null,
      timezone: 'Africa/Cairo',
      weeklyHours: [{ weekday: 0, openMinute: 480, closeMinute: 1320 }],
      closures: [],
    };
    tx.operatingCalendarRevision.findMany
      .mockResolvedValueOnce([{ ...base, weeklyHours: [{ weekday: 9, openMinute: 480, closeMinute: 1320 }] }])
      .mockResolvedValueOnce([{ ...base, timezone: 'Mars/Olympus' }])
      .mockResolvedValueOnce([{ ...base, closures: [{ startsOn: 'not-a-date', endsOn: '2025-01-25', reason: 'Invalid closure' }] }]);
    const start = new Date('2025-01-01T00:00:00.000Z');
    const end = new Date('2025-01-03T00:00:00.000Z');
    await expect(service.expectedOperatingDates(tx as never, 'branch-1', start, end)).resolves.toBeNull();
    await expect(service.expectedOperatingDates(tx as never, 'branch-1', start, end)).resolves.toBeNull();
    await expect(service.expectedOperatingDates(tx as never, 'branch-1', start, end)).resolves.toBeNull();
  });

  it('treats an empty weekly schedule as always open when deriving historical operating dates', async () => {
    const { service, tx } = setup();
    tx.operatingCalendarRevision.findMany.mockResolvedValue([{
      effectiveFrom: new Date('2025-01-01T00:00:00.000Z'),
      effectiveTo: null,
      timezone: 'Africa/Cairo',
      weeklyHours: [],
      closures: [{ startsOn: '2025-01-02', endsOn: '2025-01-02', reason: 'Documented closure' }],
    }]);
    await expect(service.expectedOperatingDates(
      tx as never,
      'branch-1',
      new Date('2025-01-01T00:00:00.000Z'),
      new Date('2025-01-03T00:00:00.000Z'),
    )).resolves.toEqual(['2025-01-01', '2025-01-03']);
  });


  it('does not allow AUTO_DAILY activation before a scheduled future calendar snapshot', async () => {
    const { service, tx } = setup();
    tx.operatingCalendarRevision.findFirst.mockResolvedValue({
      id: 'future-revision',
      effectiveFrom: new Date('2026-12-25T00:00:00.000Z'),
      effectiveTo: null,
    });
    await expect(service.appendCurrentSnapshot(
      tx as never,
      'branch-1',
      '2026-12-21',
      staff.userId,
      'AUTO_DAILY_ACTIVATION',
      'Initial verified operating calendar for AUTO_DAILY activation.',
    )).rejects.toThrow(ConflictException);
    expect(tx.operatingCalendarRevision.update).not.toHaveBeenCalled();
    expect(tx.operatingCalendarRevision.create).not.toHaveBeenCalled();
  });

  it('keeps edits before a future activation date effective at that scheduled date', async () => {
    const { service, tx } = setup();
    tx.operatingCalendarRevision.findFirst.mockResolvedValue({
      id: 'future-revision',
      effectiveFrom: new Date('2026-12-25T00:00:00.000Z'),
      effectiveTo: null,
    });
    await service.appendCurrentSnapshot(
      tx as never,
      'branch-1',
      '2026-12-21',
      staff.userId,
      'BRANCH_HOURS_UPDATED',
      'Weekly branch opening hours updated.',
    );
    expect(tx.operatingCalendarRevision.update).toHaveBeenCalledWith({
      where: { id: 'future-revision' },
      data: { effectiveTo: new Date('2026-12-25T00:00:00.000Z') },
    });
    expect(tx.operatingCalendarRevision.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        effectiveFrom: new Date('2026-12-25T00:00:00.000Z'),
        source: 'BRANCH_HOURS_UPDATED',
      }),
    }));
  });


  it('rejects reconciliation that attempts to pre-authorize current or future dates', async () => {
    const { service, tx } = setup();
    tx.branch.findUnique.mockResolvedValue({ id: 'branch-1', timezone: 'UTC' });
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    await expect(service.previewReconciliation(staff, 'branch-1', {
      ...dto, startsOn: tomorrow, endsOn: tomorrow,
    })).rejects.toThrow('completed past dates');
    expect(tx.operatingCalendarRevision.create).not.toHaveBeenCalled();
  });

  it('previews exact affected months and reports that uncovered evidence can be confirmed', async () => {
    const { service } = setup();
    await expect(service.previewReconciliation(staff, 'branch-1', dto)).resolves.toEqual(expect.objectContaining({
      startsOn: '2025-01-01',
      endsOn: '2025-02-15',
      effectiveToExclusive: '2025-02-16',
      affectedMonths: ['2025-01', '2025-02'],
      overlappingRevisionCount: 0,
      overlappingRevisions: [],
      canConfirm: true,
    }));
  });

  it('requires explicit confirmation before writing historical evidence', async () => {
    const { service, tx } = setup();
    await expect(service.reconcileLegacy(staff, 'branch-1', { ...dto, confirmed: false })).rejects.toThrow(BadRequestException);
    expect(tx.operatingCalendarRevision.create).not.toHaveBeenCalled();
  });

  it('writes only non-overlapping evidence under the branch lock and audits its source', async () => {
    const { service, tx, audit } = setup();
    await service.reconcileLegacy(staff, 'branch-1', dto);
    expect(tx.$executeRaw).toHaveBeenCalled();
    expect(tx.operatingCalendarRevision.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        branchId: 'branch-1',
        source: 'LEGACY_RECONCILIATION',
        evidenceReference: dto.evidenceReference,
        actorId: staff.userId,
        effectiveTo: new Date('2025-02-16T00:00:00.000Z'),
      }),
    }));
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({
      action: 'OPERATING_CALENDAR_LEGACY_RECONCILED',
      branchId: 'branch-1',
    }), tx);
  });

  it('rejects invalid IANA time zones and overlapping schedule intervals', async () => {
    const { service, tx } = setup();
    await expect(service.previewReconciliation(staff, 'branch-1', { ...dto, timezone: 'Mars/Olympus' }))
      .rejects.toThrow('valid IANA time zone');
    await expect(service.previewReconciliation(staff, 'branch-1', {
      ...dto,
      weeklyHours: [
        { weekday: 0, openMinute: 480, closeMinute: 900 },
        { weekday: 0, openMinute: 800, closeMinute: 1200 },
      ],
    })).rejects.toThrow('overlap');
    expect(tx.operatingCalendarRevision.create).not.toHaveBeenCalled();
  });
});
