import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, resetDatabase, staffWithToken } from './helpers';

describe('membership policy registry (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let ownerToken: string;
  let managerToken: string;
  let branchId: string;

  const api = () => request(app.getHttpServer());
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    const owner = await staffWithToken(app, prisma, '+249900000801', [{ role: 'OWNER' }]);
    ownerToken = owner.token;
    const branch = await api().post('/branches').set(auth(ownerToken)).send({ code: 'POL1', name: 'Policy Branch' }).expect(201);
    branchId = branch.body.id;
    managerToken = (await staffWithToken(app, prisma, '+249900000802', [{ role: 'BRANCH_MANAGER', branchId }])).token;
  });

  afterAll(async () => {
    await app.close();
  });

  it('creates an inert organization-wide draft and exposes its immutable version snapshot', async () => {
    const created = await api().post('/membership-policies').set(auth(ownerToken)).send({
      code: 'GENERAL_TERMS',
      name: 'General Membership Terms',
      kind: 'TERMS_AND_CONDITIONS',
      definition: { title: 'Terms v1', localizedContent: { ar: 'الشروط', en: 'Terms' } },
    }).expect(201);
    expect(created.body.status).toBe('DRAFT');
    expect(created.body.branchId).toBeNull();
    expect(created.body.currentVersion).toBe(1);
    expect(created.body.current.definition.title).toBe('Terms v1');

    const listed = await api().get('/membership-policies').set(auth(ownerToken)).expect(200);
    expect(listed.body.items.map((item: { code: string }) => item.code)).toContain('GENERAL_TERMS');

    const detail = await api().get(`/membership-policies/${created.body.id}`).set(auth(ownerToken)).expect(200);
    expect(detail.body.current.id).toBe(created.body.current.id);
  });

  it('enforces OWNER-only policy access and validates branch-scoped drafts', async () => {
    await api().get('/membership-policies').set(auth(managerToken)).expect(403);
    await api().post('/membership-policies').set(auth(managerToken)).send({
      code: 'MANAGER_POLICY', name: 'Manager policy', kind: 'RESTRICTIONS', definition: { title: 'Limits' },
    }).expect(403);

    const created = await api().post('/membership-policies').set(auth(ownerToken)).send({
      code: 'BRANCH_RULES', name: 'Branch Rules', kind: 'RESTRICTIONS', branchId,
      definition: { title: 'Branch rules' },
    }).expect(201);
    expect(created.body.branchId).toBe(branchId);
    await api().get(`/membership-policies/${created.body.id}`).set(auth(managerToken)).expect(403);
  });

  it('creates a new version with compare-and-swap and rejects stale revisions', async () => {
    const created = await api().post('/membership-policies').set(auth(ownerToken)).send({
      code: 'VERSIONED_POLICY', name: 'Versioned Policy', kind: 'ELIGIBILITY', definition: { title: 'Version 1' },
    }).expect(201);

    const next = await api().post(`/membership-policies/${created.body.id}/versions`).set(auth(ownerToken)).send({
      expectedCurrentVersion: 1, definition: { title: 'Version 2', summary: 'Revised draft' },
    }).expect(201);
    expect(next.body.currentVersion).toBe(2);
    expect(next.body.current.definition.title).toBe('Version 2');
    const history = await api().get(`/membership-policies/${created.body.id}/versions`).set(auth(ownerToken)).expect(200);
    expect(history.body.map((item: { version: number }) => item.version)).toEqual([2, 1]);

    await api().post(`/membership-policies/${created.body.id}/versions`).set(auth(ownerToken)).send({
      expectedCurrentVersion: 1, definition: { title: 'Stale edit' },
    }).expect(409);
    const old = await prisma.membershipPolicyVersion.findUniqueOrThrow({
      where: { policyId_version: { policyId: created.body.id, version: 1 } },
    });
    expect(old.definition).toMatchObject({ title: 'Version 1' });
  });

  it('preserves structured terms clauses across immutable versions and keeps clause text out of audit data', async () => {
    const created = await api().post('/membership-policies').set(auth(ownerToken)).send({
      code: 'STRUCTURED_TERMS',
      name: 'Structured Terms',
      kind: 'TERMS_AND_CONDITIONS',
      definition: {
        title: 'Terms version 1',
        clauses: [
          { key: 'renewal', title: 'Renewal', body: 'Renewal text must remain in the version snapshot.', requiredAcknowledgement: true },
          { key: 'privacy', title: 'Privacy', body: 'Privacy text has no acknowledgement choice yet.' },
        ],
      },
    }).expect(201);

    const next = await api().post(`/membership-policies/${created.body.id}/versions`).set(auth(ownerToken)).send({
      expectedCurrentVersion: 1,
      definition: {
        title: 'Terms version 2',
        clauses: [
          { key: 'renewal', title: 'Renewal', body: 'Updated renewal text.', requiredAcknowledgement: false },
          { key: 'privacy', title: 'Privacy', body: 'Privacy text has no acknowledgement choice yet.' },
        ],
      },
    }).expect(201);

    expect(next.body.current.definition.clauses).toEqual([
      { key: 'renewal', title: 'Renewal', body: 'Updated renewal text.', requiredAcknowledgement: false },
      { key: 'privacy', title: 'Privacy', body: 'Privacy text has no acknowledgement choice yet.' },
    ]);
    const history = await api().get(`/membership-policies/${created.body.id}/versions`).set(auth(ownerToken)).expect(200);
    expect(history.body[1].definition.clauses[0].requiredAcknowledgement).toBe(true);
    expect(history.body[1].definition.clauses[1]).not.toHaveProperty('requiredAcknowledgement');

    const events = await prisma.auditLog.findMany({
      where: { entity: 'membership_policy', entityId: created.body.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(events.map((event) => event.action)).toEqual(['MEMBERSHIP_POLICY_CREATED', 'MEMBERSHIP_POLICY_VERSION_CREATED']);
    expect(JSON.stringify(events)).not.toContain('Renewal text must remain in the version snapshot.');
    expect(JSON.stringify(events)).not.toContain('Updated renewal text.');
  });

  it('rejects mutation or deletion of persisted policy version snapshots at database level', async () => {
    const created = await api().post('/membership-policies').set(auth(ownerToken)).send({
      code: 'IMMUTABLE_POLICY', name: 'Immutable Policy', kind: 'COMPLIANCE', definition: { title: 'Immutable' },
    }).expect(201);
    const versionId = created.body.current.id as string;
    await expect(prisma.membershipPolicyVersion.update({
      where: { id: versionId }, data: { definition: { title: 'tampered' } },
    })).rejects.toThrow();
    await expect(prisma.membershipPolicyVersion.delete({ where: { id: versionId } })).rejects.toThrow();
    const persisted = await prisma.membershipPolicyVersion.findUniqueOrThrow({ where: { id: versionId } });
    expect(persisted.definition).toMatchObject({ title: 'Immutable' });
  });

  it('audits policy creation and version changes without copying policy text into audit payloads', async () => {
    const created = await api().post('/membership-policies').set(auth(ownerToken)).send({
      code: 'AUDITED_POLICY', name: 'Audited Policy', kind: 'TERMS_AND_CONDITIONS',
      definition: { title: 'Private policy body', localizedContent: { en: 'Do not duplicate this into audit.' } },
    }).expect(201);
    await api().post(`/membership-policies/${created.body.id}/versions`).set(auth(ownerToken)).send({
      expectedCurrentVersion: 1, definition: { title: 'Updated policy body' },
    }).expect(201);
    const events = await prisma.auditLog.findMany({
      where: { entity: 'membership_policy', entityId: created.body.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(events.map((event) => event.action)).toEqual(['MEMBERSHIP_POLICY_CREATED', 'MEMBERSHIP_POLICY_VERSION_CREATED']);
    expect(JSON.stringify(events)).not.toContain('Private policy body');
  });

  it('rejects unknown definition fields instead of storing arbitrary executable expressions', async () => {
    await api().post('/membership-policies').set(auth(ownerToken)).send({
      code: 'UNSAFE_POLICY', name: 'Unsafe Policy', kind: 'ELIGIBILITY',
      definition: { title: 'Unsafe', expression: 'grantAccess()' },
    }).expect(400);
  });

  it('stores independent organization and branch capability settings with immutable versions and atomic audit', async () => {
    const created=await api().put('/membership-policies/capabilities/approval.routing').set(auth(ownerToken)).send({scopeType:'ORGANIZATION',expectedVersion:0,enabled:true,config:{mode:'SEQUENTIAL'}}).expect(200);
    expect(created.body.effectiveState).toBe('NOT_IMPLEMENTED');
    const branch=await api().put('/membership-policies/capabilities/approval.routing').set(auth(ownerToken)).send({scopeType:'BRANCH',branchId,expectedVersion:0,enabled:false,config:{mode:'PARALLEL'}}).expect(200);
    expect(branch.body.effectiveState).toBe('DISABLED');
    expect((await api().get('/membership-policies/capabilities/approval.routing').query({scopeType:'ORGANIZATION'}).set(auth(ownerToken)).expect(200)).body.config.mode).toBe('SEQUENTIAL');
    expect((await api().get('/membership-policies/capabilities/approval.routing').query({scopeType:'BRANCH',branchId}).set(auth(ownerToken)).expect(200)).body.config.mode).toBe('PARALLEL');
    const events=await prisma.auditLog.findMany({where:{entity:'membership_policy_capability_setting',entityId:created.body.id}});
    expect(events).toHaveLength(1);expect(JSON.stringify(events)).not.toContain('SEQUENTIAL');
  });
  it('enforces OWNER-only access, branch scope, strict config validation, CAS and immutable history', async () => {
    await api().get('/membership-policies/capabilities').query({scopeType:'ORGANIZATION'}).set(auth(managerToken)).expect(403);
    await api().put('/membership-policies/capabilities/approval.routing').set(auth(managerToken)).send({scopeType:'ORGANIZATION',expectedVersion:0,enabled:true,config:{mode:'SEQUENTIAL'}}).expect(403);
    await api().put('/membership-policies/capabilities/approval.routing').set(auth(ownerToken)).send({scopeType:'BRANCH',branchId:'00000000-0000-4000-8000-000000000099',expectedVersion:0,enabled:true,config:{mode:'SEQUENTIAL'}}).expect(400);
    await api().put('/membership-policies/capabilities/approval.routing').set(auth(ownerToken)).send({scopeType:'ORGANIZATION',expectedVersion:0,enabled:true,config:{mode:'UNKNOWN'}}).expect(400);
    const created=await api().put('/membership-policies/capabilities/approval.quorum').set(auth(ownerToken)).send({scopeType:'ORGANIZATION',expectedVersion:0,enabled:true,config:{requiredApproverCount:2}}).expect(200);
    const updated=await api().put('/membership-policies/capabilities/approval.quorum').set(auth(ownerToken)).send({scopeType:'ORGANIZATION',expectedVersion:1,enabled:false,config:{requiredApproverCount:3}}).expect(200);
    expect(updated.body.currentVersion).toBe(2);
    await api().put('/membership-policies/capabilities/approval.quorum').set(auth(ownerToken)).send({scopeType:'ORGANIZATION',expectedVersion:1,enabled:true,config:{requiredApproverCount:4}}).expect(409);
    const first=await prisma.membershipPolicyCapabilitySettingVersion.findUniqueOrThrow({where:{settingId_version:{settingId:created.body.id,version:1}}});
    await expect(prisma.membershipPolicyCapabilitySettingVersion.update({where:{id:first.id},data:{enabled:false}})).rejects.toThrow();
    await expect(prisma.membershipPolicyCapabilitySettingVersion.delete({where:{id:first.id}})).rejects.toThrow();
  });

});
