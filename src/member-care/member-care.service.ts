import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type MemberFollowUpStatus, type MemberHealthProfile } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { assertBranch, canAccessBranch, hasPermission, type StaffContext } from '../auth/staff-scope';
import { addDays, localMidnightUtc, todayIn } from '../common/dates';
import { assertContactFields } from '../follow-up/contact-fields';
import { nextForMember } from '../follow-up/follow-up-runs';
import { readSteps } from '../follow-up/follow-up.rules';
import { PrismaService } from '../prisma/prisma.service';
import { staffAtBranch } from '../subscriptions/sale-rules';
import type { CreateFollowUpDto, HealthProfileDto, ListFollowUpsDto, RecordContactDto, UpdateFollowUpDto } from './member-care.dto';
import { memberCodePng } from '../whatsapp/member-code';
import type { FollowUpPageResponse, FollowUpResponse, HealthProfileResponse, MemberCodeResponse } from './member-care.response';
import { cleanText, HEALTH_FIELDS, healthCompletion } from './health-profile';

type Db = Prisma.TransactionClient | PrismaService;

const PAGE_SIZE = 50;
const FOLLOW_UP_INCLUDE = {
  member: { select: { memberNo: true, fullName: true, phone: true } },
  assignedTo: { select: { id: true, fullName: true, phone: true } },
  doneBy: { select: { id: true, fullName: true, phone: true } },
  createdBy: { select: { id: true, fullName: true, phone: true } },
  // FOLLOW-UP-01: the steps that opened it.
  run: { select: { steps: true, sequence: { select: { name: true } } } },
} as const;
type FollowUpRow = Prisma.MemberFollowUpGetPayload<{ include: typeof FOLLOW_UP_INCLUDE }>;

function person(user: { id: string; fullName: string | null; phone: string } | null): { id: string; name: string } | null {
  return user ? { id: user.id, name: user.fullName ?? user.phone } : null;
}

function stepOf(row: FollowUpRow): FollowUpResponse['step'] {
  if (!row.run || row.runStep === null) return null;
  const steps = readSteps(row.run.steps);
  return { name: row.run.sequence.name, number: row.runStep + 1, of: steps.length, templateId: steps[row.runStep]?.templateId ?? null };
}

function followUpView(staff: StaffContext, row: FollowUpRow): FollowUpResponse {
  return {
    id: row.id,
    memberId: row.memberId,
    memberNo: row.member.memberNo,
    memberName: row.member.fullName,
    branchId: row.branchId,
    dueAt: row.dueAt.toISOString(),
    channel: row.channel,
    note: row.note,
    assignedTo: person(row.assignedTo),
    status: row.status,
    outcome: row.outcome,
    doneAt: row.doneAt?.toISOString() ?? null,
    doneBy: person(row.doneBy),
    createdBy: person(row.createdBy)!,
    createdAt: row.createdAt.toISOString(),
    result: row.result,
    planned: row.planned,
    memberPhone: hasPermission(staff, 'member.contact.read', row.branchId) ? row.member.phone : null,
    step: stepOf(row),
  };
}

function healthView(memberId: string, row: MemberHealthProfile | null): HealthProfileResponse {
  const answers = {
    goal: row?.goal ?? null,
    fitnessLevel: row?.fitnessLevel ?? null,
    preferredTime: row?.preferredTime ?? null,
    daysPerWeek: row?.daysPerWeek ?? null,
    heightCm: row?.heightCm ?? null,
    weightKg: row?.weightKg ? row.weightKg.toFixed(1) : null,
    injuries: row?.injuries ?? null,
    medicalConditions: row?.medicalConditions ?? null,
    medications: row?.medications ?? null,
    allergies: row?.allergies ?? null,
    doctorClearance: row?.doctorClearance ?? null,
  };
  return { memberId, ...answers, ...healthCompletion(answers), updatedAt: row?.updatedAt.toISOString() ?? null };
}

// MEM-ADD-002. Follow-ups belong to the member's home branch. Health data is read and written only through
// this service, with member.health.read / member.health.write; the audit rows name the changed fields only.
@Injectable()
export class MemberCareService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private async memberInScope(db: Db, staff: StaffContext, memberId: string) {
    const member = await db.member.findUnique({ where: { id: memberId }, select: { id: true, homeBranchId: true } });
    if (!member || !canAccessBranch(staff, member.homeBranchId)) throw new NotFoundException();
    return member;
  }

  // ---------- follow-ups ----------

  async listForBranch(staff: StaffContext, query: ListFollowUpsDto): Promise<FollowUpPageResponse> {
    assertBranch(staff, query.branchId);
    const branch = await this.prisma.branch.findUnique({ where: { id: query.branchId }, select: { timezone: true } });
    if (!branch) throw new NotFoundException('Branch not found');
    const today = todayIn(branch.timezone);
    const startOfToday = localMidnightUtc(today, branch.timezone);
    const startOfTomorrow = localMidnightUtc(addDays(today, 1), branch.timezone);
    const view = query.view ?? 'open';
    const where: Prisma.MemberFollowUpWhereInput = {
      branchId: query.branchId,
      ...(query.mine ? { assignedToId: staff.userId } : {}),
      ...(view === 'closed' ? { status: { in: ['DONE', 'CANCELLED'] } } : { status: 'OPEN' }),
      ...(view === 'overdue' ? { dueAt: { lt: startOfToday } } : {}),
      ...(view === 'today' ? { dueAt: { gte: startOfToday, lt: startOfTomorrow } } : {}),
      ...(view === 'upcoming' ? { dueAt: { gte: startOfTomorrow } } : {}),
    };
    const page = query.page ?? 1;
    const [rows, total] = await Promise.all([
      this.prisma.memberFollowUp.findMany({
        where,
        include: FOLLOW_UP_INCLUDE,
        orderBy: view === 'closed' ? [{ doneAt: 'desc' }] : [{ dueAt: 'asc' }],
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
      }),
      this.prisma.memberFollowUp.count({ where }),
    ]);
    return { items: rows.map((row) => followUpView(staff, row)), page, pageSize: PAGE_SIZE, total };
  }

  async listForMember(staff: StaffContext, memberId: string): Promise<FollowUpResponse[]> {
    await this.memberInScope(this.prisma, staff, memberId);
    const rows = await this.prisma.memberFollowUp.findMany({
      where: { memberId },
      include: FOLLOW_UP_INCLUDE,
      orderBy: [{ status: 'asc' }, { dueAt: 'desc' }],
      take: 100,
    });
    return rows.map((row) => followUpView(staff, row));
  }

  async create(staff: StaffContext, memberId: string, dto: CreateFollowUpDto, db: Db = this.prisma): Promise<FollowUpResponse> {
    const run = async (tx: Prisma.TransactionClient) => {
      const member = await this.memberInScope(tx, staff, memberId);
      if (dto.assignedToId && !(await staffAtBranch(tx, dto.assignedToId, member.homeBranchId))) {
        throw new BadRequestException('The follow-up can only be given to active staff at this branch');
      }
      const row = await tx.memberFollowUp.create({
        data: {
          memberId,
          branchId: member.homeBranchId,
          dueAt: new Date(dto.dueAt),
          channel: dto.channel,
          note: cleanText(dto.note) ?? null,
          assignedToId: dto.assignedToId ?? null,
          createdById: staff.userId,
        },
        include: FOLLOW_UP_INCLUDE,
      });
      await this.audit.record({
        action: 'MEMBER_FOLLOW_UP_CREATED',
        entity: 'member_follow_up',
        entityId: row.id,
        branchId: member.homeBranchId,
        data: { memberId, channel: dto.channel, assignedToId: dto.assignedToId ?? null },
      }, tx);
      return followUpView(staff, row);
    };
    return db === this.prisma ? this.prisma.$transaction(run) : run(db as Prisma.TransactionClient);
  }

  // FOLLOW-UP-01: a contact that nobody had planned, kept beside the planned ones as done. It never counts as one made on
  // time or late, since nobody had set it a day.
  async recordContact(staff: StaffContext, memberId: string, dto: RecordContactDto): Promise<FollowUpResponse> {
    return this.prisma.$transaction(async (tx) => {
      const member = await this.memberInScope(tx, staff, memberId);
      await assertContactFields(tx, { result: dto.result, note: dto.note });
      const now = new Date();
      const row = await tx.memberFollowUp.create({
        data: {
          memberId,
          branchId: member.homeBranchId,
          dueAt: now,
          channel: dto.channel,
          assignedToId: staff.userId,
          status: 'DONE',
          result: dto.result ?? null,
          outcome: cleanText(dto.note) ?? null,
          planned: false,
          doneAt: now,
          doneById: staff.userId,
          createdById: staff.userId,
        },
        include: FOLLOW_UP_INCLUDE,
      });
      await this.audit.record({
        action: 'MEMBER_CONTACT_RECORDED',
        entity: 'member_follow_up',
        entityId: row.id,
        branchId: member.homeBranchId,
        data: { memberId, channel: dto.channel, result: dto.result ?? null },
      }, tx);
      if (dto.nextDueAt) await this.create(staff, memberId, { dueAt: dto.nextDueAt, channel: dto.channel, assignedToId: staff.userId }, tx);
      return followUpView(staff, row);
    });
  }

  async update(staff: StaffContext, id: string, dto: UpdateFollowUpDto): Promise<FollowUpResponse> {
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.memberFollowUp.findUnique({ where: { id } });
      if (!before || !canAccessBranch(staff, before.branchId)) throw new NotFoundException();
      if (dto.assignedToId && !(await staffAtBranch(tx, dto.assignedToId, before.branchId))) {
        throw new BadRequestException('The follow-up can only be given to active staff at this branch');
      }
      const status: MemberFollowUpStatus = dto.status ?? before.status;
      const closing = status !== 'OPEN' && before.status === 'OPEN';
      const reopening = status === 'OPEN' && before.status !== 'OPEN';
      if (closing && status === 'DONE') await assertContactFields(tx, { result: dto.result, note: dto.outcome });
      const now = new Date();
      const row = await tx.memberFollowUp.update({
        where: { id },
        data: {
          status,
          ...(dto.dueAt !== undefined ? { dueAt: new Date(dto.dueAt) } : {}),
          ...(dto.channel !== undefined ? { channel: dto.channel } : {}),
          ...(dto.note !== undefined ? { note: cleanText(dto.note) ?? null } : {}),
          ...(dto.assignedToId !== undefined ? { assignedToId: dto.assignedToId } : {}),
          ...(dto.outcome !== undefined ? { outcome: cleanText(dto.outcome) ?? null } : {}),
          ...(dto.result !== undefined ? { result: dto.result } : {}),
          ...(closing ? { doneAt: now, doneById: staff.userId } : {}),
          ...(reopening ? { doneAt: null, doneById: null, result: null } : {}),
        },
        include: FOLLOW_UP_INCLUDE,
      });
      await this.audit.record({
        action: closing ? `MEMBER_FOLLOW_UP_${status}` : 'MEMBER_FOLLOW_UP_UPDATED',
        entity: 'member_follow_up',
        entityId: id,
        branchId: before.branchId,
        data: { memberId: before.memberId, changedFieldNames: Object.keys(dto), from: before.status, to: status, ...(dto.result ? { result: dto.result } : {}) },
      }, tx);
      // FOLLOW-UP-01: what comes after it: the next of the member's steps, or the date staff chose.
      if (closing) {
        const nextDueAt = status === 'DONE' && dto.nextDueAt ? new Date(dto.nextDueAt) : null;
        const opened = await nextForMember(tx, this.audit, before, nextDueAt, staff.userId, now);
        if (!opened && nextDueAt) {
          // It stays with whoever had this one, unless they no longer work here.
          const stays = row.assignedToId !== null && (await staffAtBranch(tx, row.assignedToId, row.branchId));
          const assignedToId = stays && row.assignedToId ? row.assignedToId : staff.userId;
          await this.create(staff, before.memberId, { dueAt: nextDueAt.toISOString(), channel: row.channel as CreateFollowUpDto['channel'], assignedToId }, tx);
        }
      }
      return followUpView(staff, row);
    });
  }

  // ---------- member code ----------

  // The member's permanent code: the membership number given at registration. The database sequence never
  // gives a number twice, and it does not change while the member exists. The card shows it as a QR code and a
  // Code 128 barcode, the same card the WhatsApp welcome sends; reception scans either one to check the member in.
  async memberCode(staff: StaffContext, memberId: string): Promise<MemberCodeResponse> {
    await this.memberInScope(this.prisma, staff, memberId);
    const member = await this.prisma.member.findUniqueOrThrow({ where: { id: memberId }, select: { memberNo: true } });
    const code = String(member.memberNo);
    const png = await memberCodePng(code);
    return { memberNo: member.memberNo, code, imageDataUrl: `data:image/png;base64,${png.toString('base64')}` };
  }

  // ---------- sport and health profile ----------

  async getHealth(staff: StaffContext, memberId: string): Promise<HealthProfileResponse> {
    await this.memberInScope(this.prisma, staff, memberId);
    const row = await this.prisma.memberHealthProfile.findUnique({ where: { memberId } });
    return healthView(memberId, row);
  }

  async saveHealth(staff: StaffContext, memberId: string, dto: HealthProfileDto, db: Db = this.prisma): Promise<HealthProfileResponse> {
    const run = async (tx: Prisma.TransactionClient) => {
      const member = await this.memberInScope(tx, staff, memberId);
      const data: Prisma.MemberHealthProfileUncheckedUpdateInput = {
        ...(dto.goal !== undefined ? { goal: dto.goal } : {}),
        ...(dto.fitnessLevel !== undefined ? { fitnessLevel: dto.fitnessLevel } : {}),
        ...(dto.preferredTime !== undefined ? { preferredTime: dto.preferredTime } : {}),
        ...(dto.daysPerWeek !== undefined ? { daysPerWeek: dto.daysPerWeek } : {}),
        ...(dto.heightCm !== undefined ? { heightCm: dto.heightCm } : {}),
        ...(dto.weightKg !== undefined ? { weightKg: dto.weightKg === null ? null : new Prisma.Decimal(dto.weightKg) } : {}),
        ...(dto.injuries !== undefined ? { injuries: cleanText(dto.injuries) } : {}),
        ...(dto.medicalConditions !== undefined ? { medicalConditions: cleanText(dto.medicalConditions) } : {}),
        ...(dto.medications !== undefined ? { medications: cleanText(dto.medications) } : {}),
        ...(dto.allergies !== undefined ? { allergies: cleanText(dto.allergies) } : {}),
        ...(dto.doctorClearance !== undefined ? { doctorClearance: dto.doctorClearance } : {}),
        updatedById: staff.userId,
      };
      const row = await tx.memberHealthProfile.upsert({
        where: { memberId },
        create: { ...(data as Prisma.MemberHealthProfileUncheckedCreateInput), memberId },
        update: data,
      });
      // Field names only: the answers are health data and stay out of the audit log.
      await this.audit.record({
        action: 'MEMBER_HEALTH_PROFILE_UPDATED',
        entity: 'member',
        entityId: memberId,
        branchId: member.homeBranchId,
        data: { changedFieldNames: HEALTH_FIELDS.filter((field) => dto[field] !== undefined) },
      }, tx);
      return healthView(memberId, row);
    };
    return db === this.prisma ? this.prisma.$transaction(run) : run(db as Prisma.TransactionClient);
  }
}
