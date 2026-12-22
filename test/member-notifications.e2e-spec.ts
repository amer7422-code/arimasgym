import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { TokensService } from '../src/auth/tokens.service';
import { OutboxDispatcher } from '../src/events/outbox.dispatcher';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, resetDatabase, staffWithToken } from './helpers';

describe('member notifications (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let memberAToken: string;
  let memberBToken: string;
  let staffToken: string;
  let branchId: string;
  let memberANotificationId: string;
  let memberBNotificationId: string;

  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);

    const activatedAt = new Date(Date.now() - 60_000);
    await prisma.featureActivation.create({
      data: { key: 'NOT-002', activatedAt },
    });
    await prisma.auditLog.create({
      data: {
        action: 'MEMBER_NOTIFICATIONS_ACTIVATED',
        entity: 'feature_activation',
        entityId: 'NOT-002',
        actorRoles: ['SYSTEM'],
        data: {
          consumerName: 'member-in-app-subscription-sold-v1',
          activatedAt: activatedAt.toISOString(),
          cutoffField: 'OutboxEvent.occurredAt',
          source: 'database_migration',
        },
      },
    });

    const branch = await prisma.branch.create({ data: { code: 'NTF1', name: 'Notifications Test' } });
    branchId = branch.id;
    const [userA, userB] = await Promise.all([
      prisma.user.create({ data: { phone: '+155500000101', fullName: 'Member A' } }),
      prisma.user.create({ data: { phone: '+155500000102', fullName: 'Member B' } }),
    ]);
    const [memberA, memberB] = await Promise.all([
      prisma.member.create({ data: { userId: userA.id, homeBranchId: branch.id, fullName: 'Member A', phone: '+155500000101' } }),
      prisma.member.create({ data: { userId: userB.id, homeBranchId: branch.id, fullName: 'Member B', phone: '+155500000102' } }),
    ]);

    const tokens = app.get(TokensService);
    memberAToken = (await tokens.issueForNewLogin(userA.id, 'MEMBER')).accessToken;
    memberBToken = (await tokens.issueForNewLogin(userB.id, 'MEMBER')).accessToken;
    staffToken = (await staffWithToken(app, prisma, '+155500000103', [{ role: 'OWNER' }])).token;

    const older = await prisma.memberNotification.create({
      data: {
        memberId: memberA.id,
        sourceEventId: randomUUID(),
        category: 'MEMBERSHIP',
        contentKey: 'membership.subscription.sold',
        branchId: branch.id,
        createdAt: new Date('2026-12-09T10:00:00.000Z'),
      },
    });
    const newer = await prisma.memberNotification.create({
      data: {
        memberId: memberA.id,
        sourceEventId: randomUUID(),
        category: 'MEMBERSHIP',
        contentKey: 'membership.subscription.sold',
        branchId: branch.id,
        createdAt: new Date('2026-12-10T10:00:00.000Z'),
      },
    });
    const forMemberB = await prisma.memberNotification.create({
      data: {
        memberId: memberB.id,
        sourceEventId: randomUUID(),
        category: 'MEMBERSHIP',
        contentKey: 'membership.subscription.sold',
        branchId: branch.id,
      },
    });
    memberANotificationId = older.id;
    memberBNotificationId = forMemberB.id;
    expect(newer.id).not.toBe(older.id);
  });

  afterAll(async () => {
    await app.close();
  });

  it('enforces MEMBER audience, member ownership, bounded cursor pagination and read isolation', async () => {
    await http().get('/member/notifications').expect(401);
    await http().get('/member/notifications').set('Authorization', `Bearer ${staffToken}`).expect(401);

    const firstPage = await http()
      .get('/member/notifications?limit=1')
      .set('Authorization', `Bearer ${memberAToken}`)
      .expect(200);
    expect(firstPage.body.items).toHaveLength(1);
    expect(firstPage.body.items[0]).toMatchObject({
      category: 'MEMBERSHIP',
      contentKey: 'membership.subscription.sold',
      readAt: null,
    });
    expect(firstPage.body.items[0].id).not.toBe(memberANotificationId);
    expect(firstPage.body.items[0]).not.toHaveProperty('sourceEventId');
    expect(firstPage.body.items[0]).not.toHaveProperty('subscriptionId');
    expect(firstPage.body.items[0]).not.toHaveProperty('amount');
    expect(typeof firstPage.body.nextCursor).toBe('string');

    const secondPage = await http()
      .get('/member/notifications')
      .query({ limit: 1, cursor: firstPage.body.nextCursor })
      .set('Authorization', `Bearer ${memberAToken}`)
      .expect(200);
    expect(secondPage.body.items).toHaveLength(1);
    expect(secondPage.body.items[0].id).toBe(memberANotificationId);
    expect(secondPage.body.nextCursor).toBeNull();

    const memberBList = await http()
      .get('/member/notifications')
      .set('Authorization', `Bearer ${memberBToken}`)
      .expect(200);
    expect(memberBList.body.items).toHaveLength(1);
    expect(memberBList.body.items[0].id).toBe(memberBNotificationId);

    await http()
      .get('/member/notifications/unread-count')
      .set('Authorization', `Bearer ${memberAToken}`)
      .expect(200)
      .expect(({ body }) => expect(body).toEqual({ count: 2 }));

    await http()
      .patch(`/member/notifications/${memberBNotificationId}/read`)
      .set('Authorization', `Bearer ${memberAToken}`)
      .expect(404);
    expect((await prisma.memberNotification.findUniqueOrThrow({ where: { id: memberBNotificationId } })).readAt).toBeNull();

    await http()
      .patch(`/member/notifications/${memberANotificationId}/read`)
      .set('Authorization', `Bearer ${memberAToken}`)
      .expect(200)
      .expect(({ body }) => expect(body.readAt).toEqual(expect.any(String)));

    await http()
      .patch('/member/notifications/read-all')
      .set('Authorization', `Bearer ${memberAToken}`)
      .expect(200)
      .expect(({ body }) => expect(body).toEqual({ updated: 1 }));
    await http()
      .patch('/member/notifications/read-all')
      .set('Authorization', `Bearer ${memberAToken}`)
      .expect(200)
      .expect(({ body }) => expect(body).toEqual({ updated: 0 }));

    await http()
      .get('/member/notifications/unread-count')
      .set('Authorization', `Bearer ${memberAToken}`)
      .expect(200)
      .expect(({ body }) => expect(body).toEqual({ count: 0 }));
    await http()
      .get('/member/notifications/unread-count')
      .set('Authorization', `Bearer ${memberBToken}`)
      .expect(200)
      .expect(({ body }) => expect(body).toEqual({ count: 1 }));
  });

  it('rejects member tokens immediately when the Member or linked User is disabled', async () => {
    const user = await prisma.user.create({
      data: { phone: '+155500000105', fullName: 'Status Test Member' },
    });
    const member = await prisma.member.create({
      data: { userId: user.id, homeBranchId: branchId, fullName: 'Status Test Member', phone: '+155500000105' },
    });
    const token = (await app.get(TokensService).issueForNewLogin(user.id, 'MEMBER')).accessToken;

    await http().get('/member/notifications').set('Authorization', 'Bearer ' + token).expect(200);

    await prisma.member.update({ where: { id: member.id }, data: { status: 'INACTIVE' } });
    await http().get('/member/notifications').set('Authorization', 'Bearer ' + token).expect(401);

    await prisma.member.update({ where: { id: member.id }, data: { status: 'ACTIVE' } });
    await http().get('/member/notifications').set('Authorization', 'Bearer ' + token).expect(200);

    await prisma.user.update({ where: { id: user.id }, data: { status: 'DISABLED' } });
    await http().get('/member/notifications').set('Authorization', 'Bearer ' + token).expect(401);
  });

  it('creates one durable notice for a Member without a linked User when the sale event is dispatched', async () => {
    const member = await prisma.member.create({
      data: { homeBranchId: branchId, fullName: 'Unlinked Member', phone: '+155500000104' },
    });
    expect(member.userId).toBeNull();

    const subscriptionId = randomUUID();
    const occurredAt = new Date(Date.now() + 60_000);
    const event = await prisma.outboxEvent.create({
      data: {
        eventType: 'membership.subscription.sold',
        schemaVersion: 1,
        occurredAt,
        aggregateType: 'subscription',
        aggregateId: subscriptionId,
        aggregateVersion: 1,
        branchId,
        currency: 'SDG',
        payload: {
          subscriptionId,
          memberId: member.id,
          branchId,
          invoiceId: null,
          amount: '0.00',
          currency: 'SDG',
        },
      },
    });

    const dispatcher = app.get(OutboxDispatcher);
    await expect(dispatcher.dispatchOnce('notifications-e2e-worker', 1, 60, 1, undefined, true)).resolves.toMatchObject({
      claimed: 1,
      delivered: 1,
      failed: 0,
    });

    const notice = await prisma.memberNotification.findUniqueOrThrow({
      where: {
        memberId_sourceEventId_category: {
          memberId: member.id,
          sourceEventId: event.id,
          category: 'MEMBERSHIP',
        },
      },
    });
    expect(notice).toMatchObject({
      memberId: member.id,
      sourceEventId: event.id,
      category: 'MEMBERSHIP',
      contentKey: 'membership.subscription.sold',
      branchId,
      createdAt: occurredAt,
      readAt: null,
    });
    expect(await prisma.consumerInbox.count({
      where: { consumerName: 'member-in-app-subscription-sold-v1', eventId: event.id },
    })).toBe(1);
    const activation = await prisma.featureActivation.findUniqueOrThrow({ where: { key: 'NOT-002' } });
    expect(activation.activatedAt).toEqual(expect.any(Date));
    expect(await prisma.auditLog.count({
      where: { action: 'MEMBER_NOTIFICATIONS_ACTIVATED', entityId: 'NOT-002' },
    })).toBe(1);

    await expect(dispatcher.dispatchOnce('notifications-e2e-worker', 1, 60, 1, undefined, true)).resolves.toMatchObject({
      claimed: 0,
      delivered: 0,
    });
    expect(await prisma.memberNotification.count({
      where: { memberId: member.id, sourceEventId: event.id },
    })).toBe(1);

    const linkedUser = await prisma.user.create({
      data: { phone: '+155500000104', fullName: 'Linked Member' },
    });
    await prisma.member.update({ where: { id: member.id }, data: { userId: linkedUser.id } });
    const linkedToken = (await app.get(TokensService).issueForNewLogin(linkedUser.id, 'MEMBER')).accessToken;
    const visibleAfterLink = await http()
      .get('/member/notifications')
      .set('Authorization', `Bearer ${linkedToken}`)
      .expect(200);
    expect(visibleAfterLink.body.items).toHaveLength(1);
    expect(visibleAfterLink.body.items[0].id).toBe(notice.id);
    expect(await prisma.memberNotification.count({
      where: { memberId: member.id, sourceEventId: event.id },
    })).toBe(1);
  });
  it('acknowledges pre-activation subscription events as SKIPPED without creating notices', async () => {
    const member = await prisma.member.create({
      data: { homeBranchId: branchId, fullName: 'Pre-activation Member', phone: '+155500000106' },
    });
    const subscriptionId = randomUUID();
    const event = await prisma.outboxEvent.create({
      data: {
        eventType: 'membership.subscription.sold',
        schemaVersion: 1,
        occurredAt: new Date('2026-12-10T11:59:59.999Z'),
        aggregateType: 'subscription',
        aggregateId: subscriptionId,
        aggregateVersion: 1,
        branchId,
        currency: 'SDG',
        payload: {
          subscriptionId,
          memberId: member.id,
          branchId,
          invoiceId: null,
          amount: '0.00',
          currency: 'SDG',
        },
      },
    });

    const dispatcher = app.get(OutboxDispatcher);
    await expect(dispatcher.dispatchOnce('notifications-cutoff-e2e-worker', 1, 60, 1, ['membership.subscription.sold'], true)).resolves.toMatchObject({
      claimed: 1,
      delivered: 1,
      failed: 0,
    });
    await expect(prisma.consumerInbox.findUniqueOrThrow({
      where: {
        consumerName_eventId: {
          consumerName: 'member-in-app-subscription-sold-v1',
          eventId: event.id,
        },
      },
    })).resolves.toMatchObject({ outcome: 'SKIPPED' });
    await expect(prisma.memberNotification.count({
      where: { memberId: member.id, sourceEventId: event.id },
    })).resolves.toBe(0);

    await expect(dispatcher.dispatchOnce('notifications-cutoff-e2e-worker', 1, 60, 1, ['membership.subscription.sold'], true)).resolves.toMatchObject({
      claimed: 0,
      delivered: 0,
      failed: 0,
    });
    await expect(prisma.consumerInbox.count({
      where: {
        consumerName: 'member-in-app-subscription-sold-v1',
        eventId: event.id,
        outcome: 'SKIPPED',
      },
    })).resolves.toBe(1);
  });

});
