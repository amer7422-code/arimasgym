import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, resetDatabase, staffWithToken } from './helpers';

describe('HR-02C employee contracts (PostgreSQL)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let ownerToken: string;
  let ownerId: string;
  let readOnlyHrToken: string;
  let readOnlyHrUserId: string;
  let branchOnlyToken: string;
  let employeeProfileId: string;
  let employmentPeriodId: string;

  const api = () => request(app.getHttpServer());
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const contractInput = (suffix: string, compensation = true) => ({
    contractNumber: `HR-${suffix.toUpperCase()}`,
    contractType: 'EMPLOYMENT',
    employeeProfileId,
    employmentPeriodId,
    initialVersion: {
      startsOn: '2026-01-01',
      employmentType: 'FULL_TIME',
      ...(compensation ? {
        compensationType: 'FIXED',
        compensationAmount: '12500.00',
        compensationCurrency: 'SDG',
        compensationFrequency: 'MONTHLY',
      } : {}),
      benefitsSnapshot: { transport: true },
      termsSnapshot: { probationDays: 90 },
    },
  });

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    const owner = await staffWithToken(app, prisma, '+249900009201', [{ role: 'OWNER' }]);
    ownerToken = owner.token;
    ownerId = owner.userId;
    const readOnly = await staffWithToken(app, prisma, '+249900009202', [{ role: 'BRANCH_MANAGER' }]);
    readOnlyHrToken = readOnly.token;
    readOnlyHrUserId = readOnly.userId;
    const branch = await prisma.branch.create({ data: { code: 'HR02C-TEST', name: 'HR-02C Test Branch' } });
    const branchOnly = await staffWithToken(app, prisma, '+249900009203', [{ role: 'BRANCH_MANAGER', branchId: branch.id }]);
    branchOnlyToken = branchOnly.token;
    await prisma.rolePermissionSetting.create({
      data: { role: 'BRANCH_MANAGER', branchId: null, permission: 'hr.contracts.read', granted: true, updatedById: ownerId },
    });
    await prisma.rolePermissionSetting.create({
      data: { role: 'BRANCH_MANAGER', branchId: null, permission: 'hr.contracts.submit', granted: true, updatedById: ownerId },
    });
    await prisma.rolePermissionSetting.create({
      data: { role: 'BRANCH_MANAGER', branchId: null, permission: 'hr.contracts.approve', granted: true, updatedById: ownerId },
    });
    const profile = await prisma.employeeProfile.create({ data: { fullName: 'HR-02C Contract Employee' } });
    employeeProfileId = profile.id;
    const period = await prisma.employmentPeriod.create({
      data: { employeeProfileId, startsOn: new Date('2026-01-01T00:00:00.000Z') },
    });
    employmentPeriodId = period.id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('creates a contract with an immutable version and never posts payroll or ledger activity', async () => {
    const journalEntriesBefore = await prisma.journalEntry.count();
    const created = await api().post('/hr/contracts').set(auth(ownerToken)).send(contractInput(randomUUID().slice(0, 8))).expect(201);
    expect(created.body.status).toBe('DRAFT');
    expect(created.body.currentVersion).toBe(1);
    expect(created.body.versions).toHaveLength(1);
    expect(created.body.versions[0]).toMatchObject({
      version: 1, status: 'DRAFT', compensationCurrency: 'SDG', compensationFrequency: 'MONTHLY',
    });
    expect(Number(created.body.versions[0].compensationAmount)).toBe(12500);
    expect(await prisma.journalEntry.count()).toBe(journalEntriesBefore);
    expect(await prisma.employeeContract.count()).toBe(1);
    expect(await prisma.employeeContractVersion.count()).toBe(1);
  });

  it('requires organization-level HR permission and redacts compensation without its dedicated read permission', async () => {
    const created = await api().post('/hr/contracts').set(auth(ownerToken)).send(contractInput(randomUUID().slice(0, 8))).expect(201);
    await api().get('/hr/contracts').set(auth(readOnlyHrToken)).expect(200);
    await api().get('/hr/contracts').set(auth(branchOnlyToken)).expect(403);
    const detail = await api().get(`/hr/contracts/${created.body.id}`).set(auth(readOnlyHrToken)).expect(200);
    expect(detail.body.versions[0]).not.toHaveProperty('compensationAmount');
    expect(detail.body.versions[0]).not.toHaveProperty('compensationCurrency');
    expect(detail.body.versions[0]).not.toHaveProperty('benefitsSnapshot');
    expect(detail.body.versions[0]).not.toHaveProperty('termsSnapshot');
    const ownerDetail = await api().get(`/hr/contracts/${created.body.id}`).set(auth(ownerToken)).expect(200);
    expect(ownerDetail.body.versions[0].benefitsSnapshot).toEqual({ transport: true });
    expect(ownerDetail.body.versions[0].termsSnapshot).toEqual({ probationDays: 90 });
    const history = await api().get(`/hr/contracts/${created.body.id}/history`).set(auth(readOnlyHrToken)).expect(200);
    expect(history.body[0]).not.toHaveProperty('compensationAmount');
    expect(history.body[0]).not.toHaveProperty('benefitsSnapshot');
    expect(history.body[0]).not.toHaveProperty('termsSnapshot');
    const draftId = detail.body.versions[0].id as string;
    const submitted = await api().post(`/hr/contracts/${created.body.id}/versions/${draftId}/submit`).set(auth(readOnlyHrToken)).expect(201);
    expect(submitted.body).not.toHaveProperty('compensationAmount');
    await api().post('/hr/contracts').set(auth(readOnlyHrToken)).send(contractInput(randomUUID().slice(0, 8))).expect(403);
    await api().get(`/hr/contracts/${created.body.id}`).set({ Authorization: 'Bearer invalid' }).expect(401);
  });

  it('submits and approves versions, supersedes the previous approval, and prevents mutation or deletion', async () => {
    const created = await api().post('/hr/contracts').set(auth(ownerToken)).send(contractInput(randomUUID().slice(0, 8), false)).expect(201);
    const first = created.body.versions[0];
    await api().post(`/hr/contracts/${created.body.id}/versions/${first.id}/submit`).set(auth(ownerToken)).expect(201);
    await api().post(`/hr/contracts/${created.body.id}/versions/${first.id}/approve`).set(auth(ownerToken)).expect(403);
    const approved = await api().post(`/hr/contracts/${created.body.id}/versions/${first.id}/approve`).set(auth(readOnlyHrToken)).expect(201);
    expect(approved.body.status).toBe('APPROVED');
    expect((await prisma.employeeContract.findUniqueOrThrow({ where: { id: created.body.id } })).status).toBe('ACTIVE');

    await expect(prisma.employeeContractVersion.update({
      where: { id: first.id }, data: { termsSnapshot: { tampered: true } },
    })).rejects.toThrow('approved contract version snapshots are immutable');
    await expect(prisma.employeeContractVersion.delete({ where: { id: first.id } }))
      .rejects.toThrow('contract versions are historical records and cannot be deleted');

    const next = await api().post(`/hr/contracts/${created.body.id}/versions`).set(auth(ownerToken)).send({
      startsOn: '2026-02-01', employmentType: 'FULL_TIME',
      termsSnapshot: { probationDays: 60 },
    }).expect(201);
    await api().post(`/hr/contracts/${created.body.id}/versions/${next.body.id}/submit`).set(auth(ownerToken)).expect(201);
    await api().post(`/hr/contracts/${created.body.id}/versions/${next.body.id}/approve`).set(auth(readOnlyHrToken)).expect(201);
    expect((await prisma.employeeContractVersion.findUniqueOrThrow({ where: { id: first.id } })).status).toBe('SUPERSEDED');
  });

  it('refuses to let an approver approve their own contract (HR-RBAC-01)', async () => {
    const ownProfile = await prisma.employeeProfile.create({ data: { fullName: 'Approver As Employee', userId: readOnlyHrUserId } });
    const ownPeriod = await prisma.employmentPeriod.create({
      data: { employeeProfileId: ownProfile.id, startsOn: new Date('2026-01-01T00:00:00.000Z') },
    });
    const input = { ...contractInput(randomUUID().slice(0, 8), false), employeeProfileId: ownProfile.id, employmentPeriodId: ownPeriod.id };
    const created = await api().post('/hr/contracts').set(auth(ownerToken)).send(input).expect(201);
    const first = created.body.versions[0];
    await api().post(`/hr/contracts/${created.body.id}/versions/${first.id}/submit`).set(auth(ownerToken)).expect(201);
    const refused = await api().post(`/hr/contracts/${created.body.id}/versions/${first.id}/approve`).set(auth(readOnlyHrToken)).expect(403);
    expect(JSON.stringify(refused.body)).toContain('You cannot approve your own contract');
    const version = await prisma.employeeContractVersion.findUniqueOrThrow({ where: { id: first.id } });
    expect(version.status).toBe('UNDER_REVIEW');
    expect(version.approvedById).toBeNull();
  });

  it('rejects contract versions outside the employment period and prevents shortening the period past them', async () => {
    const created = await api().post('/hr/contracts').set(auth(ownerToken)).send(contractInput(randomUUID().slice(0, 8), false)).expect(201);
    await expect(prisma.employmentPeriod.update({
      where: { id: employmentPeriodId }, data: { endsOn: new Date('2026-01-31T00:00:00.000Z') },
    })).rejects.toThrow('employment period dates cannot exclude an existing contract version');
    await api().post(`/hr/contracts/${created.body.id}/versions`).set(auth(ownerToken)).send({
      startsOn: '2025-12-31', employmentType: 'FULL_TIME',
    }).expect(400);
  });

  it('terminates a contract once and blocks further version creation or lifecycle transitions', async () => {
    const created = await api().post('/hr/contracts').set(auth(ownerToken)).send(contractInput(randomUUID().slice(0, 8), false)).expect(201);
    await api().post(`/hr/contracts/${created.body.id}/terminate`).set(auth(ownerToken)).send({ reason: 'Employment ended' }).expect(201);
    const terminated = await prisma.employeeContract.findUniqueOrThrow({ where: { id: created.body.id } });
    expect(terminated.status).toBe('TERMINATED');
    await expect(prisma.employeeContract.update({
      where: { id: created.body.id }, data: { terminationReason: 'Tampered reason' },
    })).rejects.toThrow('termination metadata is immutable after contract termination');
    await expect(prisma.employeeContract.update({
      where: { id: created.body.id }, data: { terminatedAt: new Date(terminated.terminatedAt!.getTime() + 1000) },
    })).rejects.toThrow('termination metadata is immutable after contract termination');
    await expect(prisma.employeeContract.update({
      where: { id: created.body.id }, data: { terminatedById: readOnlyHrUserId },
    })).rejects.toThrow('termination metadata is immutable after contract termination');
    await api().post(`/hr/contracts/${created.body.id}/versions`).set(auth(ownerToken)).send({
      startsOn: '2026-02-01', employmentType: 'FULL_TIME',
    }).expect(409);
    await expect(prisma.employeeContract.delete({ where: { id: created.body.id } }))
      .rejects.toThrow('employee contracts are historical records and cannot be deleted');
  });

  it('accepts bounded JSON arrays but rejects credential-like snapshot fields', async () => {
    const arrayBase = contractInput(randomUUID().slice(0, 8), false);
    const arrayContract = { ...arrayBase, initialVersion: { ...arrayBase.initialVersion, termsSnapshot: ['First clause', 'Second clause'], benefitsSnapshot: { paymentMethod: 'bank transfer' } } };
    const created = await api().post('/hr/contracts').set(auth(ownerToken)).send(arrayContract).expect(201);
    expect(created.body.versions[0].termsSnapshot).toEqual(['First clause', 'Second clause']);
    expect(created.body.versions[0].benefitsSnapshot).toEqual({ paymentMethod: 'bank transfer' });

    const unsafeBase = contractInput(randomUUID().slice(0, 8), false);
    const unsafe = { ...unsafeBase, initialVersion: { ...unsafeBase.initialVersion, termsSnapshot: { attachments: [{ refreshToken: 'must-not-be-stored' }] } } };
    await api().post('/hr/contracts').set(auth(ownerToken)).send(unsafe).expect(400);
  });

  it('serializes concurrent version allocation and keeps audit metadata free of compensation values', async () => {
    const created = await api().post('/hr/contracts').set(auth(ownerToken)).send(contractInput(randomUUID().slice(0, 8), false)).expect(201);
    const [first, second] = await Promise.all([
      api().post(`/hr/contracts/${created.body.id}/versions`).set(auth(ownerToken)).send({ startsOn: '2026-02-01', employmentType: 'FULL_TIME' }),
      api().post(`/hr/contracts/${created.body.id}/versions`).set(auth(ownerToken)).send({ startsOn: '2026-03-01', employmentType: 'PART_TIME' }),
    ]);
    expect([first.status, second.status]).toEqual([201, 201]);
    const versions = await prisma.employeeContractVersion.findMany({ where: { contractId: created.body.id }, orderBy: { version: 'asc' } });
    expect(versions.map((version) => version.version)).toEqual([1, 2, 3]);
    expect((await prisma.employeeContract.findUniqueOrThrow({ where: { id: created.body.id } })).currentVersion).toBe(3);
    const events = await prisma.auditLog.findMany({ where: { entity: { in: ['employee_contract', 'employee_contract_version'] } } });
    expect(JSON.stringify(events)).not.toContain('12500');
  });
});
