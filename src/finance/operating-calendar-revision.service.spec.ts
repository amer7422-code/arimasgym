import { BadRequestException } from '@nestjs/common';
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
      branch: { findUnique: jest.fn().mockResolvedValue({ id: 'branch-1' }) },
      operatingCalendarRevision: {
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'revision-1', ...data })),
      },
    };
    const prisma = {
      branch: { findUnique: jest.fn().mockResolvedValue({ id: 'branch-1' }) },
      operatingCalendarRevision: { findMany: jest.fn().mockResolvedValue([]) },
      $transaction: jest.fn(async (fn: (client: unknown) => unknown) => fn(tx)),
    };
    const audit = { record: jest.fn().mockResolvedValue(undefined) };
    return { service: new OperatingCalendarRevisionService(prisma as never, audit as never), prisma, tx, audit };
  }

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
