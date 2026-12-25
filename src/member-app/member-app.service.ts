import { ForbiddenException, Inject, Injectable, NotFoundException, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { AttendanceService } from '../attendance/attendance.service';
import { AuditService } from '../audit/audit.service';
import { normalizePhone } from '../auth/identity';
import { TokensService, type TokenPair } from '../auth/tokens.service';
import { APP_ENV } from '../config/env.module';
import type { AppEnv } from '../config/env';
import { fromDbDate, todayIn } from '../common/dates';
import { fmt } from '../common/money';
import { LedgerService } from '../finance/ledger.service';
import { PrismaService } from '../prisma/prisma.service';
import { subscriptionState } from '../subscriptions/state';
import { readActiveVisitDays } from '../entitlements/visit-days.store';
import { OTP_SENDER, type OtpSender } from './otp-sender';
import type { MemberAppPackageCard, MemberAppPhotoResponse, MemberAppProfileResponse, MemberQrResponse, MemberVisitResponse } from './member-app.response';

const OTP_TTL_MS = 5 * 60_000;
const OTP_MAX_ATTEMPTS = 5;
const OTP_PER_PHONE_PER_HOUR = 5;

@Injectable()
export class MemberAppService {
  private readonly pepper: Buffer;

  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokensService,
    private readonly audit: AuditService,
    private readonly ledger: LedgerService,
    private readonly attendance: AttendanceService,
    @Inject(OTP_SENDER) private readonly sender: OtpSender,
    @Inject(APP_ENV) env: AppEnv,
  ) {
    this.pepper = createHmac('sha256', env.jwtAccessSecret).update('arimas-otp-v1').digest();
  }

  private hash(phone: string, code: string): string {
    return createHmac('sha256', this.pepper).update(`${phone}:${code}`).digest('hex');
  }

  // Always answers the same way, so the endpoint does not reveal who is a member.
  async requestCode(rawPhone: string): Promise<void> {
    if (!this.sender.enabled) throw new ServiceUnavailableException('Member login is not enabled yet');
    const phone = normalizePhone(rawPhone);
    if (!phone) return;
    const member = await this.prisma.member.findUnique({ where: { phone }, select: { status: true } });
    if (member?.status !== 'ACTIVE') return;
    const recent = await this.prisma.otpChallenge.count({ where: { phone, createdAt: { gte: new Date(Date.now() - 3600_000) } } });
    if (recent >= OTP_PER_PHONE_PER_HOUR) return;
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    await this.prisma.otpChallenge.create({ data: { phone, codeHash: this.hash(phone, code), expiresAt: new Date(Date.now() + OTP_TTL_MS) } });
    await this.sender.send(phone, code);
  }

  async verifyCode(rawPhone: string, code: string): Promise<TokenPair> {
    const phone = normalizePhone(rawPhone);
    if (!phone || !/^\d{6}$/.test(code)) throw new UnauthorizedException();
    const challenge = await this.prisma.otpChallenge.findFirst({
      where: { phone, consumedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    if (!challenge || challenge.attempts >= OTP_MAX_ATTEMPTS) throw new UnauthorizedException();
    const expected = Buffer.from(challenge.codeHash, 'hex');
    const actual = Buffer.from(this.hash(phone, code), 'hex');
    if (!timingSafeEqual(expected, actual)) {
      await this.prisma.otpChallenge.update({ where: { id: challenge.id }, data: { attempts: { increment: 1 } } });
      throw new UnauthorizedException();
    }
    return this.prisma.$transaction(async (tx) => {
      const consumed = await tx.otpChallenge.updateMany({
        where: { id: challenge.id, consumedAt: null, expiresAt: { gt: new Date() }, attempts: { lt: OTP_MAX_ATTEMPTS } },
        data: { consumedAt: new Date() },
      });
      if (consumed.count !== 1) throw new UnauthorizedException();

      const member = await tx.member.findUnique({ where: { phone } });
      if (!member || member.status !== 'ACTIVE') throw new UnauthorizedException();
      // One login account per person: reuse the user with this phone (a staff member can also be a member).
      const user = member.userId
        ? await tx.user.findUniqueOrThrow({ where: { id: member.userId }, select: { id: true, status: true } })
        : await tx.user.upsert({
            where: { phone },
            update: {},
            create: { phone, fullName: member.fullName },
            select: { id: true, status: true },
          });
      if (user.status !== 'ACTIVE') throw new UnauthorizedException();
      if (!member.userId) await tx.member.update({ where: { id: member.id }, data: { userId: user.id } });
      await this.audit.record({ action: 'MEMBER_LOGIN_SUCCEEDED', entity: 'member', entityId: member.id, actorUserId: user.id, actorRoles: ['MEMBER'], branchId: member.homeBranchId }, tx);
      return this.tokens.issueForNewLogin(user.id, 'MEMBER', tx);
    });
  }

  refresh(token: string): Promise<TokenPair> {
    return this.tokens.rotate(token, 'MEMBER');
  }

  logout(token: string): Promise<void> {
    return this.tokens.revokeByToken(token);
  }

  async profile(memberId: string): Promise<MemberAppProfileResponse> {
    const member = await this.prisma.member.findUniqueOrThrow({
      where: { id: memberId },
      include: {
        homeBranch: { select: { name: true, timezone: true, currency: true } },
        subscriptions: { where: { status: { not: 'CANCELLED' } }, include: { plan: { select: { name: true } } }, orderBy: { endDate: 'desc' }, take: 10 },
      },
    });
    const today = todayIn(member.homeBranch.timezone);
    const [visitDays, balance, photo, canChangePhoto] = await Promise.all([
      readActiveVisitDays(this.prisma, member.subscriptions, today),
      this.ledger.memberBalance(memberId, member.homeBranch.currency),
      this.prisma.memberPhoto.findUnique({ where: { memberId }, select: { memberId: true } }),
      this.photoSelfService(),
    ]);
    return {
      memberNo: member.memberNo,
      fullName: member.fullName,
      phone: member.phone,
      homeBranch: member.homeBranch.name,
      balance: fmt(balance),
      balanceCurrency: member.homeBranch.currency,
      subscriptions: member.subscriptions.map((s) => ({
        planName: s.plan.name,
        startDate: fromDbDate(s.startDate),
        endDate: fromDbDate(s.endDate),
        state: subscriptionState(s, today),
        remainingSessions: s.remainingSessions,
        visitDays: visitDays.get(s.id) ?? null,
        access: s.access,
      })),
      hasPhoto: photo !== null,
      canChangePhoto,
    };
  }

  // ---------- MEM-APP-PHOTO: the member's own photo ----------

  private async photoSelfService(): Promise<boolean> {
    const row = await this.prisma.subscriptionSettings.findUnique({ where: { id: 1 }, select: { memberPhotoSelfService: true } });
    return row?.memberPhotoSelfService ?? false;
  }

  async photo(memberId: string): Promise<MemberAppPhotoResponse> {
    const photo = await this.prisma.memberPhoto.findUnique({ where: { memberId } });
    if (!photo) throw new NotFoundException('No photo on file');
    return { image: photo.image, updatedAt: photo.updatedAt.toISOString() };
  }

  // The same photo staff see on the member's profile and at the door. Staff are not named as the changer, and the
  // audit row says the member changed it from the app; the picture itself is not copied into the audit.
  async setPhoto(memberId: string, image: string): Promise<MemberAppPhotoResponse> {
    if (!(await this.photoSelfService())) throw new ForbiddenException('The club does not allow changing the photo from the app');
    return this.prisma.$transaction(async (tx) => {
      const member = await tx.member.findUniqueOrThrow({ where: { id: memberId }, select: { homeBranchId: true, status: true, userId: true } });
      if (member.status !== 'ACTIVE') throw new ForbiddenException('The membership is not active');
      const saved = await tx.memberPhoto.upsert({
        where: { memberId },
        create: { memberId, image, updatedById: null },
        update: { image, updatedById: null },
      });
      await this.audit.record({
        action: 'MEMBER_PHOTO_UPDATED', entity: 'member', entityId: memberId, branchId: member.homeBranchId,
        actorUserId: member.userId, actorRoles: ['MEMBER'],
        data: { source: 'member_app' },
      }, tx);
      return { image: saved.image, updatedAt: saved.updatedAt.toISOString() };
    });
  }

  async packages(memberId: string): Promise<MemberAppPackageCard[]> {
    const member = await this.prisma.member.findUnique({
      where: { id: memberId },
      include: { homeBranch: { select: { id: true, timezone: true, currency: true } } },
    });
    if (!member) return [];
    const today = todayIn(member.homeBranch.timezone);
    const plans = await this.prisma.plan.findMany({
      where: {
        isActive: true,
        archivedAt: null,
        showInApp: true,
        OR: [{ branchId: null }, { branchId: member.homeBranch.id }],
      },
      include: {
        type: { select: { name: true } },
        branchPrices: { where: { branchId: member.homeBranch.id } },
        allowedBranches: { select: { branchId: true } },
      },
      orderBy: [{ price: 'asc' }, { name: 'asc' }],
    });
    const cards: MemberAppPackageCard[] = [];
    for (const plan of plans) {
      if (plan.access === 'SELECTED_BRANCHES' && !plan.allowedBranches.some((item) => item.branchId === member.homeBranch.id)) continue;
      const startsOn = plan.saleStartsOn?.toISOString().slice(0, 10);
      const endsOn = plan.saleEndsOn?.toISOString().slice(0, 10);
      if ((startsOn && today < startsOn) || (endsOn && today > endsOn)) continue;
      if (plan.maxSales !== null) {
        const sold = await this.prisma.subscription.count({ where: { planId: plan.id, status: { not: 'CANCELLED' } } });
        if (sold >= plan.maxSales) continue;
      }
      const override = plan.branchPrices[0];
      const price = override?.price ?? (plan.currency === member.homeBranch.currency ? plan.price : null);
      const currency = override?.currency ?? (price ? plan.currency : null);
      if (!price || !currency) continue;
      cards.push({
        id: plan.id,
        name: plan.name,
        typeName: plan.type?.name ?? null,
        durationDays: plan.durationDays,
        sessions: plan.sessions,
        price: fmt(price),
        currency,
      });
    }
    return cards;
  }

  qr(memberId: string): MemberQrResponse {
    return this.attendance.issueMemberQr(memberId);
  }

  async visits(memberId: string): Promise<MemberVisitResponse[]> {
    const visits = await this.prisma.accessDecision.findMany({
      where: { memberId, result: 'ALLOWED', reason: 'OK' },
      include: { branch: { select: { name: true } } },
      orderBy: { decidedAt: 'desc' },
      take: 50,
    });
    return visits.map((v) => ({ at: v.decidedAt, branch: v.branch.name }));
  }
}
