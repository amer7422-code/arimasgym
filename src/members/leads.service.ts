import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { OutboxService } from '../events/outbox.service';
import { normalizePhone } from '../auth/identity';
import { assertBranch, canAccessBranch, type StaffContext } from '../auth/staff-scope';
import { PrismaService } from '../prisma/prisma.service';
import { pageResult, pageWindow } from '../common/pagination';
import type { ConvertLeadDto, CreateLeadDto, FollowUpDto, ListLeadsDto, UpdateLeadDto } from './members.dto';
import { MembersService } from './members.service';
import type { LeadConversionResponse, LeadPageResponse, LeadResponse, LeadWithFollowUpsResponse } from './leads.response';

@Injectable()
export class LeadsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly members: MembersService,
    private readonly outbox: OutboxService,
  ) {}

  async create(staff: StaffContext, dto: CreateLeadDto): Promise<LeadResponse> {
    assertBranch(staff, dto.branchId);
    const phone = normalizePhone(dto.phone);
    if (!phone) throw new BadRequestException('phone must be in international format, e.g. +249912345678');
    return this.prisma.$transaction(async (tx) => {
      if (dto.referredByMemberId) {
        const inviter = await tx.member.findUnique({ where: { id: dto.referredByMemberId }, select: { homeBranchId: true } });
        if (!inviter || !canAccessBranch(staff, inviter.homeBranchId)) throw new BadRequestException('The inviting member was not found');
      }
      const lead = await tx.lead.create({
        data: {
          branchId: dto.branchId,
          referredByMemberId: dto.referredByMemberId ?? null,
          fullName: dto.fullName.trim(),
          phone,
          source: dto.source,
          nextFollowUpAt: dto.nextFollowUpAt ? new Date(dto.nextFollowUpAt) : null,
          notes: dto.notes,
          createdById: staff.userId,
        },
      });
      await this.audit.record({
        action: 'LEAD_CREATED', entity: 'lead', entityId: lead.id, branchId: lead.branchId,
        ...(lead.referredByMemberId ? { data: { referredByMemberId: lead.referredByMemberId } } : {}),
      }, tx);
      await this.outbox.append(tx, {
        eventType: 'crm.lead.created', aggregateType: 'lead', aggregateId: lead.id,
        branchId: lead.branchId, payload: { leadId: lead.id, branchId: lead.branchId, status: lead.status, referredByMemberId: lead.referredByMemberId },
      });
      return lead;
    });
  }

  async list(staff: StaffContext, dto: ListLeadsDto): Promise<LeadPageResponse> {
    if (dto.branchId) assertBranch(staff, dto.branchId);
    const { page, pageSize, skip, take } = pageWindow(dto);
    const where: Prisma.LeadWhereInput = {
      ...(dto.branchId ? { branchId: dto.branchId } : staff.branchScope.kind === 'all' ? {} : { branchId: { in: staff.branchScope.branchIds } }),
      ...(dto.status ? { status: dto.status } : {}),
      ...(dto.due === 'true' ? { nextFollowUpAt: { lte: new Date() }, status: { in: ['NEW', 'CONTACTED', 'TRIAL'] } } : {}),
    };
    const [total, items] = await Promise.all([
      this.prisma.lead.count({ where }),
      this.prisma.lead.findMany({
        where,
        orderBy: [{ nextFollowUpAt: { sort: 'asc', nulls: 'last' } }, { createdAt: 'desc' }],
        skip,
        take,
        include: { followUps: { orderBy: { createdAt: 'desc' }, take: 5 } },
      }),
    ]);
    return pageResult(items, total, page, pageSize);
  }

  private async load(staff: StaffContext, id: string) {
    const lead = await this.prisma.lead.findUnique({ where: { id } });
    if (!lead || !canAccessBranch(staff, lead.branchId)) throw new NotFoundException();
    return lead;
  }

  async update(staff: StaffContext, id: string, dto: UpdateLeadDto): Promise<LeadResponse> {
    return this.prisma.$transaction(async (tx) => {
      const lead = await tx.lead.findUnique({ where: { id } });
      if (!lead || !canAccessBranch(staff, lead.branchId)) throw new NotFoundException();
      if (lead.status === 'CONVERTED') throw new ConflictException('Lead is already converted');
      const updated = await tx.lead.update({
        where: { id },
        data: { status: dto.status, notes: dto.notes, nextFollowUpAt: dto.nextFollowUpAt ? new Date(dto.nextFollowUpAt) : undefined },
      });
      const changedFieldNames = Object.keys(dto);
      await this.audit.record({
        action: 'LEAD_UPDATED',
        entity: 'lead',
        entityId: id,
        branchId: lead.branchId,
        data: { before: { status: lead.status, nextFollowUpAt: lead.nextFollowUpAt?.toISOString() ?? null }, after: { status: updated.status, nextFollowUpAt: updated.nextFollowUpAt?.toISOString() ?? null }, changed: changedFieldNames },
      }, tx);
      if (changedFieldNames.length > 0) {
        await this.outbox.append(tx, {
          eventType: 'crm.lead.updated', aggregateType: 'lead', aggregateId: id,
          branchId: lead.branchId,
          payload: { leadId: id, branchId: lead.branchId, previousStatus: lead.status, status: updated.status, changedFieldNames },
        });
      }
      return updated;
    });
  }

  async followUp(staff: StaffContext, id: string, dto: FollowUpDto): Promise<LeadWithFollowUpsResponse> {
    return this.prisma.$transaction(async (tx) => {
      const lead = await tx.lead.findUnique({ where: { id } });
      if (!lead || !canAccessBranch(staff, lead.branchId)) throw new NotFoundException();
      if (lead.status === 'CONVERTED' || lead.status === 'LOST') throw new ConflictException('Lead is closed');
      const followUp = await tx.leadFollowUp.create({ data: { leadId: id, note: dto.note, createdById: staff.userId } });
      const updated = await tx.lead.update({
        where: { id },
        data: { status: lead.status === 'NEW' ? 'CONTACTED' : lead.status, nextFollowUpAt: dto.nextFollowUpAt ? new Date(dto.nextFollowUpAt) : null },
      });
      await this.audit.record({
        action: 'LEAD_FOLLOW_UP_RECORDED',
        entity: 'lead_follow_up',
        entityId: followUp.id,
        branchId: lead.branchId,
        data: { leadId: id, previousStatus: lead.status, status: updated.status, nextFollowUpAt: updated.nextFollowUpAt?.toISOString() ?? null },
      }, tx);
      await this.outbox.append(tx, {
        eventType: 'crm.lead.follow_up_recorded', aggregateType: 'lead', aggregateId: id,
        branchId: lead.branchId,
        payload: {
          leadId: id, followUpId: followUp.id, branchId: lead.branchId,
          previousStatus: lead.status, status: updated.status,
          nextFollowUpAt: updated.nextFollowUpAt?.toISOString() ?? null,
        },
      });
      return tx.lead.findUniqueOrThrow({ where: { id }, include: { followUps: { orderBy: { createdAt: 'desc' } } } });
    });
  }

  // Creates the member and closes the lead in one transaction.
  async convert(staff: StaffContext, id: string, dto: ConvertLeadDto): Promise<LeadConversionResponse> {
    const lead = await this.load(staff, id);
    if (lead.status === 'CONVERTED') throw new ConflictException('Lead is already converted');
    const member = await this.prisma.$transaction(async (tx) => {
      const created = await this.members.create(
        staff,
        { fullName: lead.fullName, phone: lead.phone, homeBranchId: dto.homeBranchId ?? lead.branchId, gender: dto.gender },
        tx,
      );
      const closed = await tx.lead.updateMany({
        where: { id, status: { not: 'CONVERTED' } },
        data: { status: 'CONVERTED', convertedMemberId: created.id, nextFollowUpAt: null },
      });
      if (closed.count !== 1) throw new ConflictException('Lead is already converted');
      await this.audit.record({ action: 'LEAD_CONVERTED', entity: 'lead', entityId: id, branchId: lead.branchId, data: { memberId: created.id } }, tx);
      await this.outbox.append(tx, {
        eventType: 'crm.lead.converted', aggregateType: 'lead', aggregateId: id,
        branchId: lead.branchId, payload: { leadId: id, memberId: created.id, branchId: lead.branchId },
      });
      return created;
    }).catch((error: unknown) => {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('A member with this phone already exists');
      }
      throw error;
    });
    return member;
  }
}
