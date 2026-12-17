import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, WhatsappConsentKind, WhatsappConsentSource, WhatsappConsentStatus, type WhatsappConsent } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import type { StaffContext } from '../auth/staff-scope';
import { PrismaService } from '../prisma/prisma.service';
import { toE164 } from './phone';
import type { SetWhatsappConsentDto, WhatsappConsentQueryDto } from './whatsapp.dto';
import type { WhatsappConsentEntryResponse, WhatsappConsentResponse } from './whatsapp.response';

// WA-002: service and marketing consent per phone number, kept apart (NOT-001). A stop keyword from the
// contact withdraws both. Every change is in the audit log; the table keeps the current state.
//
// WA-005: the owner decided on 2026-12-15 that registering at the club is consent: a member's own phone number
// counts as GRANTED for both kinds unless a row for it says otherwise. A stop keyword still writes REVOKED rows,
// and those win. Numbers that are not a member's (leads, others) still need a GRANTED row.

// PrismaService or a transaction client.
type Db = Prisma.TransactionClient;

function entry(row: WhatsappConsent | undefined): WhatsappConsentEntryResponse | null {
  if (!row) return null;
  return { id: row.id, kind: row.kind, status: row.status, source: row.source, note: row.note, recordedAt: row.recordedAt.toISOString() };
}

@Injectable()
export class WhatsappConsentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async defaultCountryCode(db: Db = this.prisma): Promise<string> {
    const settings = await db.whatsappSettings.findUnique({ where: { id: 1 }, select: { defaultCountryCode: true } });
    return settings?.defaultCountryCode ?? '249';
  }

  async normalize(raw: string, db: Db = this.prisma): Promise<string> {
    const phone = toE164(raw, await this.defaultCountryCode(db));
    if (!phone) throw new BadRequestException({ message: ['phone must be a valid phone number'], error: 'Bad Request' });
    return phone;
  }

  async get(query: WhatsappConsentQueryDto): Promise<WhatsappConsentResponse> {
    const target = await this.resolveTarget(this.prisma, query.phone, query.memberId);
    return this.view(this.prisma, target.phone, target.memberId, target.memberName);
  }

  async set(staff: StaffContext, dto: SetWhatsappConsentDto): Promise<WhatsappConsentResponse> {
    return this.prisma.$transaction(async (tx) => {
      const target = await this.resolveTarget(tx, dto.phone, dto.memberId);
      const row = await tx.whatsappConsent.upsert({
        where: { phone_kind: { phone: target.phone, kind: dto.kind } },
        create: {
          phone: target.phone,
          kind: dto.kind,
          status: dto.status,
          source: WhatsappConsentSource.STAFF,
          memberId: target.memberId,
          note: dto.note ?? null,
          recordedById: staff.userId,
        },
        update: {
          status: dto.status,
          source: WhatsappConsentSource.STAFF,
          memberId: target.memberId,
          note: dto.note ?? null,
          recordedById: staff.userId,
          recordedAt: new Date(),
        },
      });
      await this.audit.record(
        {
          action: 'WHATSAPP_CONSENT_CHANGED',
          entity: 'whatsapp_consent',
          entityId: row.id,
          actorUserId: staff.userId,
          actorRoles: staff.roles,
          branchId: null,
          data: { kind: row.kind, status: row.status, source: row.source, memberId: row.memberId },
        },
        tx,
      );
      return this.view(tx, target.phone, target.memberId, target.memberName);
    });
  }

  // A stop keyword from the contact: both consents become REVOKED, recorded even when none was given before.
  async withdrawAllFromStopWord(phone: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const member = await tx.member.findUnique({ where: { phone }, select: { id: true } });
      for (const kind of [WhatsappConsentKind.SERVICE, WhatsappConsentKind.MARKETING]) {
        const before = await tx.whatsappConsent.findUnique({ where: { phone_kind: { phone, kind } } });
        if (before?.status === WhatsappConsentStatus.REVOKED) continue;
        const row = await tx.whatsappConsent.upsert({
          where: { phone_kind: { phone, kind } },
          create: { phone, kind, status: WhatsappConsentStatus.REVOKED, source: WhatsappConsentSource.STOP_WORD, memberId: member?.id ?? null },
          update: { status: WhatsappConsentStatus.REVOKED, source: WhatsappConsentSource.STOP_WORD, note: null, recordedById: null, recordedAt: new Date() },
        });
        await this.audit.record(
          {
            action: 'WHATSAPP_CONSENT_CHANGED',
            entity: 'whatsapp_consent',
            entityId: row.id,
            branchId: null,
            data: { kind, status: row.status, source: row.source, memberId: row.memberId },
          },
          tx,
        );
      }
    });
  }

  async hasConsent(phone: string, kind: WhatsappConsentKind, db: Db = this.prisma): Promise<{ granted: boolean; consentId: string | null }> {
    const row = await db.whatsappConsent.findUnique({ where: { phone_kind: { phone, kind } }, select: { id: true, status: true } });
    if (row) return { granted: row.status === WhatsappConsentStatus.GRANTED, consentId: row.id };
    const member = await db.member.findUnique({ where: { phone }, select: { id: true } });
    return { granted: member !== null, consentId: null };
  }

  private async resolveTarget(
    db: Db,
    rawPhone: string | undefined,
    memberId: string | undefined,
  ): Promise<{ phone: string; memberId: string | null; memberName: string | null }> {
    if (memberId) {
      const member = await db.member.findUnique({ where: { id: memberId }, select: { id: true, phone: true, fullName: true } });
      if (!member) throw new NotFoundException('Member not found');
      // MEM-ADD-005: a member may be saved without a phone.
      if (!member.phone) throw new BadRequestException('This member has no phone number');
      return { phone: member.phone, memberId: member.id, memberName: member.fullName };
    }
    if (!rawPhone) throw new BadRequestException({ message: ['phone or memberId is required'], error: 'Bad Request' });
    const phone = await this.normalize(rawPhone, db);
    const member = await db.member.findUnique({ where: { phone }, select: { id: true, fullName: true } });
    return { phone, memberId: member?.id ?? null, memberName: member?.fullName ?? null };
  }

  private async view(db: Db, phone: string, memberId: string | null, memberName: string | null): Promise<WhatsappConsentResponse> {
    const rows = await db.whatsappConsent.findMany({ where: { phone } });
    return {
      phone,
      memberId,
      memberName,
      service: entry(rows.find((row) => row.kind === WhatsappConsentKind.SERVICE)),
      marketing: entry(rows.find((row) => row.kind === WhatsappConsentKind.MARKETING)),
    };
  }
}
