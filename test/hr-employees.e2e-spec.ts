import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, resetDatabase, staffWithToken } from './helpers';

describe('HR-02D employee APIs and branch isolation (PostgreSQL)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let ownerToken: string;
  let ownerId: string;
  let branchManagerToken: string;
  let branchA: string;
  let branchB: string;
  const api = () => request(app.getHttpServer());
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  async function expectAuditOutbox(action: string, entity: string, entityId: string, eventType: string, aggregateType = entity, aggregateId = entityId) {
    const auditRows = await prisma.auditLog.findMany({ where: { action, entity, entityId } });
    const outboxRows = await prisma.outboxEvent.findMany({ where: { eventType, aggregateType, aggregateId } });
    expect(auditRows).toHaveLength(1);
    expect(outboxRows).toHaveLength(1);
  }

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    const owner = await staffWithToken(app, prisma, '+249900009301', [{ role: 'OWNER' }]);
    ownerToken = owner.token;
    ownerId = owner.userId;
    const suffix = randomUUID().slice(0, 8);
    const a = await prisma.branch.create({ data: { code: `HRD-A-${suffix}`, name: 'HR-02D Branch A' } });
    const b = await prisma.branch.create({ data: { code: `HRD-B-${suffix}`, name: 'HR-02D Branch B' } });
    branchA = a.id;
    branchB = b.id;
    const manager = await staffWithToken(app, prisma, '+249900009302', [{ role: 'BRANCH_MANAGER', branchId: branchA }]);
    branchManagerToken = manager.token;
    for (const permission of ['hr.employee.read', 'hr.employee.manage', 'hr.employment.manage']) {
      await prisma.rolePermissionSetting.create({
        data: { role: 'BRANCH_MANAGER', branchId: null, permission, granted: true, updatedById: ownerId },
      });
    }
  });

  afterAll(async () => { await app.close(); });

  it('creates an employee with an initial employment period and primary placement', async () => {
    const created = await api().post('/hr/employees').set(auth(ownerToken)).send({
      fullName: 'HR-02D Employee', branchId: branchA, title: 'Receptionist', startsOn: '2026-01-01',
    }).expect(201);
    expect(created.body.employeeNo).toEqual(expect.any(Number));
    expect(created.body.employmentPeriods).toHaveLength(1);
    expect(created.body.employmentPeriods[0].placements[0]).toMatchObject({ branchId: branchA, title: 'Receptionist', isPrimary: true });

    const auditRows = await prisma.auditLog.findMany({ where: { entity: 'employee_profile', entityId: created.body.id } });
    const outboxRows = await prisma.outboxEvent.findMany({ where: { aggregateType: 'employee_profile', aggregateId: created.body.id } });
    expect(auditRows).toHaveLength(1);
    expect(auditRows[0].action).toBe('HR_EMPLOYEE_CREATED');
    expect(outboxRows).toHaveLength(1);
    expect(outboxRows[0].eventType).toBe('hr.employee.created');
    expect(JSON.stringify(auditRows)).not.toContain('HR-02D Employee');
    expect(JSON.stringify(outboxRows)).not.toContain('HR-02D Employee');
    expect(JSON.stringify(auditRows)).not.toContain('fullName');
    expect(JSON.stringify(outboxRows)).not.toContain('fullName');
  });

  it('rejects null and blank employee names, and audits valid profile updates', async () => {
    const created = await api().post('/hr/employees').set(auth(ownerToken)).send({
      fullName: 'HR-02D Update Target', branchId: branchA, title: 'Trainer', startsOn: '2026-01-01',
    }).expect(201);

    await api().patch(`/hr/employees/${created.body.id}`).set(auth(ownerToken)).send({ fullName: null }).expect(400);
    await api().patch(`/hr/employees/${created.body.id}`).set(auth(ownerToken)).send({ fullName: '   ' }).expect(400);

    const updated = await api().patch(`/hr/employees/${created.body.id}`).set(auth(ownerToken)).send({ fullName: 'HR-02D Updated Name' }).expect(200);
    expect(updated.body.fullName).toBe('HR-02D Updated Name');
    await expectAuditOutbox('HR_EMPLOYEE_UPDATED', 'employee_profile', created.body.id, 'hr.employee.updated');
  });

  it('limits employee list and detail to placements in the caller branch scope', async () => {
    const inScope = await api().post('/hr/employees').set(auth(ownerToken)).send({
      fullName: 'HR-02D In Scope', branchId: branchA, title: 'Trainer', startsOn: '2026-01-01',
    }).expect(201);
    const outside = await api().post('/hr/employees').set(auth(ownerToken)).send({
      fullName: 'HR-02D Outside Scope', branchId: branchB, title: 'Trainer', startsOn: '2026-01-01',
    }).expect(201);

    const list = await api().get('/hr/employees').set(auth(branchManagerToken)).expect(200);
    expect(list.body.map((row: { id: string }) => row.id)).toContain(inScope.body.id);
    expect(list.body.map((row: { id: string }) => row.id)).not.toContain(outside.body.id);
    await api().get(`/hr/employees/${inScope.body.id}`).set(auth(branchManagerToken)).expect(200);
    await api().get(`/hr/employees/${outside.body.id}`).set(auth(branchManagerToken)).expect(404);
  });

  // HR-ENROLL-07: the staff list's "Add to HR" button links an existing account in one save.
  it('adds an existing staff account to HR once, only in a branch where it works', async () => {
    const trainer = await staffWithToken(app, prisma, '+249900009310', [{ role: 'TRAINER', branchId: branchA }]);
    await api().post('/hr/employees').set(auth(branchManagerToken)).send({
      userId: trainer.userId, fullName: 'Existing Trainer', branchId: branchB, title: 'Coach', startsOn: '2026-01-01',
    }).expect(403);
    await api().post('/hr/employees').set(auth(ownerToken)).send({
      userId: trainer.userId, fullName: 'Existing Trainer', branchId: branchB, title: 'Coach', startsOn: '2026-01-01',
    }).expect(400);

    const created = await api().post('/hr/employees').set(auth(branchManagerToken)).send({
      userId: trainer.userId, fullName: 'Existing Trainer', branchId: branchA, title: 'Coach', startsOn: '2026-01-01',
    }).expect(201);
    expect(created.body.userId).toBe(trainer.userId);
    expect(created.body.employmentPeriods[0].placements[0]).toMatchObject({ branchId: branchA, isPrimary: true, title: 'Coach' });

    const staffList = await api().get('/staff').set(auth(ownerToken)).expect(200);
    const row = staffList.body.find((s: { id: string }) => s.id === trainer.userId);
    expect(row.employee).toMatchObject({ id: created.body.id, title: 'Coach' });

    await api().post('/hr/employees').set(auth(ownerToken)).send({
      userId: trainer.userId, fullName: 'Existing Trainer', branchId: branchA, title: 'Coach', startsOn: '2026-01-01',
    }).expect(409);
  });

  // HR-EDIT-08: editing a staff account's name renames its employee profile in the same save.
  it('renames the linked employee profile when the staff account name is edited', async () => {
    const coach = await staffWithToken(app, prisma, '+249900009311', [{ role: 'TRAINER', branchId: branchA }]);
    const created = await api().post('/hr/employees').set(auth(ownerToken)).send({
      userId: coach.userId, fullName: 'Old Coach Name', branchId: branchA, title: 'Coach', startsOn: '2026-01-01',
    }).expect(201);

    await api().patch(`/staff/${coach.userId}`).set(auth(ownerToken)).send({ fullName: 'New Coach Name' }).expect(200);
    const profile = await api().get(`/hr/employees/${created.body.id}`).set(auth(ownerToken)).expect(200);
    expect(profile.body.fullName).toBe('New Coach Name');
    const audits = await prisma.auditLog.findMany({ where: { action: 'HR_EMPLOYEE_UPDATED', entityId: created.body.id } });
    expect(audits).toHaveLength(1);
    expect(JSON.stringify(audits)).not.toContain('Coach Name');
  });

  it('rejects a caller changing the requested branch id to escape their assignment', async () => {
    await api().post('/hr/employees').set(auth(branchManagerToken)).send({
      fullName: 'Cross Branch Attempt', branchId: branchB, title: 'Trainer', startsOn: '2026-01-01',
    }).expect(403);
  });

  it('closes placement and employment history once, then permits a separate rehire period', async () => {
    const created = await api().post('/hr/employees').set(auth(ownerToken)).send({
      fullName: 'HR-02D Rehire', branchId: branchA, title: 'Trainer', startsOn: '2026-01-01',
    }).expect(201);
    const period = created.body.employmentPeriods[0];
    const placement = period.placements[0];
    const placementClosures = await Promise.all([
      api().patch(`/hr/placements/${placement.id}/close`).set(auth(ownerToken)).send({ endsOn: '2026-01-31' }),
      api().patch(`/hr/placements/${placement.id}/close`).set(auth(ownerToken)).send({ endsOn: '2026-01-31' }),
    ]);
    expect(placementClosures.map(result => result.status).sort()).toEqual([200, 409]);
    await expectAuditOutbox('HR_EMPLOYMENT_PLACEMENT_CLOSED', 'employment_placement', placement.id, 'hr.employment.placement.closed');

    const periodClosures = await Promise.all([
      api().patch(`/hr/employment-periods/${period.id}/close`).set(auth(ownerToken)).send({ endsOn: '2026-01-31' }),
      api().patch(`/hr/employment-periods/${period.id}/close`).set(auth(ownerToken)).send({ endsOn: '2026-01-31' }),
    ]);
    expect(periodClosures.map(result => result.status).sort()).toEqual([200, 409]);
    await expectAuditOutbox('HR_EMPLOYMENT_PERIOD_CLOSED', 'employment_period', period.id, 'hr.employment.period.closed');
    await api().post('/hr/employment-periods').set(auth(ownerToken)).send({
      employeeProfileId: created.body.id, branchId: branchA, title: 'Senior Trainer', startsOn: '2026-02-01',
    }).expect(201);
    const rehirePeriod = await prisma.employmentPeriod.findFirstOrThrow({ where: { employeeProfileId: created.body.id, startsOn: new Date('2026-02-01T00:00:00.000Z') } });
    await expectAuditOutbox('HR_EMPLOYMENT_PERIOD_CREATED', 'employment_period', rehirePeriod.id, 'hr.employment.period.created');
    expect(await prisma.employmentPeriod.count({ where: { employeeProfileId: created.body.id } })).toBe(2);
    await api().patch(`/hr/employment-periods/${period.id}/close`).set(auth(ownerToken)).send({ endsOn: '2026-01-31' }).expect(409);
  });

  it('requires closing the current employment period before creating a rehire period', async () => {
    const created = await api().post('/hr/employees').set(auth(ownerToken)).send({
      fullName: 'HR-02D Active Period Guard', branchId: branchA, title: 'Trainer', startsOn: '2026-01-01',
    }).expect(201);

    await api().post('/hr/employment-periods').set(auth(ownerToken)).send({
      employeeProfileId: created.body.id, branchId: branchA, title: 'Senior Trainer', startsOn: '2026-02-01',
    }).expect(409);
    expect(await prisma.employmentPeriod.count({ where: { employeeProfileId: created.body.id } })).toBe(1);

    const initialPeriod = created.body.employmentPeriods[0];
    const initialPlacement = initialPeriod.placements[0];
    await api().patch(`/hr/placements/${initialPlacement.id}/close`).set(auth(ownerToken)).send({ endsOn: '2026-01-31' }).expect(200);
    await api().patch(`/hr/employment-periods/${initialPeriod.id}/close`).set(auth(ownerToken)).send({ endsOn: '2026-01-31' }).expect(200);

    const attempts = await Promise.all([
      api().post('/hr/employment-periods').set(auth(ownerToken)).send({
        employeeProfileId: created.body.id, branchId: branchA, title: 'Rehire A', startsOn: '2026-02-01',
      }),
      api().post('/hr/employment-periods').set(auth(ownerToken)).send({
        employeeProfileId: created.body.id, branchId: branchA, title: 'Rehire B', startsOn: '2026-02-01',
      }),
    ]);
    expect(attempts.map(result => result.status).sort()).toEqual([201, 409]);
    expect(await prisma.employmentPeriod.count({ where: { employeeProfileId: created.body.id } })).toBe(2);
  });

  it('does not allow a branch-scoped manager to close a period containing another branch placement', async () => {
    const created = await api().post('/hr/employees').set(auth(ownerToken)).send({
      fullName: 'HR-02D Cross Branch History', branchId: branchA, title: 'Trainer', startsOn: '2026-01-01',
    }).expect(201);
    const period = created.body.employmentPeriods[0];
    const placementCreated = await api().post('/hr/placements').set(auth(ownerToken)).send({
      employeeProfileId: created.body.id, employmentPeriodId: period.id, branchId: branchB,
      title: 'Support', startsOn: '2026-01-01', isPrimary: false,
    }).expect(201);
    await expectAuditOutbox('HR_EMPLOYMENT_PLACEMENT_CREATED', 'employment_placement', placementCreated.body.id, 'hr.employment.placement.created');
    await api().patch(`/hr/employment-periods/${period.id}/close`).set(auth(branchManagerToken)).send({ endsOn: '2026-06-30' }).expect(403);
  });

  it('rejects access without the required HR permission', async () => {
    const receptionist = await staffWithToken(app, prisma, '+249900009303', [{ role: 'RECEPTIONIST', branchId: branchA }]);
    await api().get('/hr/employees').set(auth(receptionist.token)).expect(403);
  });

  it('validates employeeProfileId as a UUID query parameter', async () => {
    await api().get('/hr/employment-periods?employeeProfileId=not-a-uuid').set(auth(ownerToken)).expect(400);
  });

  it('rejects a second overlapping primary placement, including concurrent requests', async () => {
    const created = await api().post('/hr/employees').set(auth(ownerToken)).send({
      fullName: 'HR-02D Primary Collision', branchId: branchA, title: 'Trainer', startsOn: '2026-01-01',
    }).expect(201);
    const period = created.body.employmentPeriods[0];
    const initialPlacement = period.placements[0];
    await api().patch(`/hr/placements/${initialPlacement.id}/close`).set(auth(ownerToken)).send({ endsOn: '2026-01-31' }).expect(200);
    const attempts = await Promise.all([
      api().post('/hr/placements').set(auth(ownerToken)).send({
        employeeProfileId: created.body.id, employmentPeriodId: period.id, branchId: branchB,
        title: 'Primary A', startsOn: '2026-02-01', isPrimary: true,
      }),
      api().post('/hr/placements').set(auth(ownerToken)).send({
        employeeProfileId: created.body.id, employmentPeriodId: period.id, branchId: branchB,
        title: 'Primary B', startsOn: '2026-02-01', isPrimary: true,
      }),
    ]);
    expect(attempts.map(result => result.status).sort()).toEqual([201, 409]);
    expect(await prisma.employmentPlacement.count({ where: { employeeProfileId: created.body.id, isPrimary: true, endsOn: null } })).toBe(1);
  });

  it('allows a historical placement inside a closed employment period and rejects out-of-bounds dates', async () => {
    const created = await api().post('/hr/employees').set(auth(ownerToken)).send({
      fullName: 'HR-02D Closed Period Backfill', branchId: branchA, title: 'Trainer', startsOn: '2026-01-01',
    }).expect(201);
    const period = created.body.employmentPeriods[0];
    const placement = period.placements[0];
    await api().patch(`/hr/placements/${placement.id}/close`).set(auth(ownerToken)).send({ endsOn: '2026-01-31' }).expect(200);
    await api().patch(`/hr/employment-periods/${period.id}/close`).set(auth(ownerToken)).send({ endsOn: '2026-01-31' }).expect(200);
    const historical = await api().post('/hr/placements').set(auth(ownerToken)).send({
      employeeProfileId: created.body.id, employmentPeriodId: period.id, branchId: branchB,
      title: 'Historical Addition', startsOn: '2026-01-10', endsOn: '2026-01-20', isPrimary: false,
    }).expect(201);
    expect(historical.body.endsOn).toBe('2026-01-20T00:00:00.000Z');
    await api().post('/hr/placements').set(auth(ownerToken)).send({
      employeeProfileId: created.body.id, employmentPeriodId: period.id, branchId: branchB,
      title: 'Out Of Bounds', startsOn: '2026-01-20', endsOn: '2026-02-01', isPrimary: false,
    }).expect(400);
    expect(await prisma.employmentPlacement.count({ where: { employmentPeriodId: period.id } })).toBe(2);
  });

  it('creates a closed historical period with its initial placement', async () => {
    const created = await api().post('/hr/employees').set(auth(ownerToken)).send({
      fullName: 'HR-02D Closed Period Creation', branchId: branchA, title: 'Trainer', startsOn: '2026-01-01',
    }).expect(201);
    const initialPeriod = created.body.employmentPeriods[0];
    const initialPlacement = initialPeriod.placements[0];
    await api().patch(`/hr/placements/${initialPlacement.id}/close`).set(auth(ownerToken)).send({ endsOn: '2026-01-31' }).expect(200);
    await api().patch(`/hr/employment-periods/${initialPeriod.id}/close`).set(auth(ownerToken)).send({ endsOn: '2026-01-31' }).expect(200);

    const historical = await api().post('/hr/employment-periods').set(auth(ownerToken)).send({
      employeeProfileId: created.body.id, branchId: branchA, title: 'Historical Trainer',
      startsOn: '2026-02-01', endsOn: '2026-02-28',
    }).expect(201);
    expect(historical.body.endsOn).toBe('2026-02-28T00:00:00.000Z');
    expect(historical.body.placements).toHaveLength(1);
    expect(historical.body.placements[0].endsOn).toBe('2026-02-28T00:00:00.000Z');

  });

  it('maps a database-enforced overlap with a closed historical period to HTTP 409', async () => {
    const created = await api().post('/hr/employees').set(auth(ownerToken)).send({
      fullName: 'HR-02D Historical Overlap', branchId: branchA, title: 'Trainer', startsOn: '2026-01-01',
    }).expect(201);
    const period = created.body.employmentPeriods[0];
    const placement = period.placements[0];
    await api().patch(`/hr/placements/${placement.id}/close`).set(auth(ownerToken)).send({ endsOn: '2026-01-31' }).expect(200);
    await api().patch(`/hr/employment-periods/${period.id}/close`).set(auth(ownerToken)).send({ endsOn: '2026-01-31' }).expect(200);
    await api().post('/hr/employment-periods').set(auth(ownerToken)).send({
      employeeProfileId: created.body.id, branchId: branchA, title: 'Overlapping Rehire',
      startsOn: '2026-01-15', endsOn: '2026-02-15',
    }).expect(409);
  });

});
