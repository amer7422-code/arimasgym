import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { TokensService } from '../src/auth/tokens.service';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, resetDatabase, staffWithToken } from './helpers';

describe('member notifications (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let memberAToken: string;
  let memberBToken: string;
  let staffToken: string;
  let memberANotificationId: string;
  let memberBNotificationId: string;

  const http = () => request(app.getHttpServer());
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);

    const branch = await prisma.branch.create({ data: { code: 'NTF1', name: 'Notifications Test' } });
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
});
