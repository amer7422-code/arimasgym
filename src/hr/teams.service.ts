import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { hasPermission, type StaffContext } from '../auth/staff-scope';
import { OutboxService } from '../events/outbox.service';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateStaffTeamDto, StaffTeamMemberDto, UpdateStaffTeamDto } from './teams.dto';

type Db = Prisma.TransactionClient;

export interface StaffTeamResponse {
  id: string;
  branchId: string;
  name: string;
  archived: boolean;
  members: { userId: string; fullName: string | null; isLead: boolean }[];
}

const TEAM_SELECT = {
  id: true,
  branchId: true,
  name: true,
  archivedAt: true,
  members: {
    select: { userId: true, isLead: true, user: { select: { fullName: true, phone: true } } },
    orderBy: { createdAt: 'asc' as const },
  },
} as const;

type TeamRow = Prisma.StaffTeamGetPayload<{ select: typeof TEAM_SELECT }>;

function toResponse(row: TeamRow): StaffTeamResponse {
  return {
    id: row.id,
    branchId: row.branchId,
    name: row.name,
    archived: row.archivedAt !== null,
    // Leads first, then members in the order they joined.
    members: [...row.members]
      .sort((a, b) => Number(b.isLead) - Number(a.isLead))
      .map((m) => ({ userId: m.userId, fullName: m.user.fullName ?? m.user.phone, isLead: m.isLead })),
  };
}

function inScope(actor: StaffContext, branchId: string): boolean {
  return actor.branchScope.kind === 'all' || actor.branchScope.branchIds.includes(branchId);
}

// HR-STAFF-02: teams of staff inside one branch. The guard narrows the caller's scope to the branches where they hold
// the route's permission, so every read and write here stays inside that scope.
@Injectable()
export class StaffTeamsService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService, private readonly outbox: OutboxService) {}

  async list(actor: StaffContext, includeArchived: boolean): Promise<StaffTeamResponse[]> {
    const rows = await this.prisma.staffTeam.findMany({
      where: {
        ...(actor.branchScope.kind === 'all' ? {} : { branchId: { in: actor.branchScope.branchIds } }),
        ...(includeArchived ? {} : { archivedAt: null }),
      },
      select: TEAM_SELECT,
      orderBy: [{ archivedAt: { sort: 'asc', nulls: 'first' } }, { name: 'asc' }],
    });
    return rows.map(toResponse);
  }

  async create(actor: StaffContext, dto: CreateStaffTeamDto): Promise<StaffTeamResponse> {
    if (!inScope(actor, dto.branchId)) throw new ForbiddenException('Branch is outside your assigned scope');
    return this.prisma.$transaction(async (tx) => {
      const branch = await tx.branch.findFirst({ where: { id: dto.branchId, isActive: true }, select: { id: true } });
      if (!branch) throw new BadRequestException('Unknown or inactive branch');
      await this.ensureNameFree(tx, dto.branchId, dto.name, null);
      const team = await tx.staffTeam.create({ data: { branchId: dto.branchId, name: dto.name }, select: TEAM_SELECT });
      await this.audit.record({ action: 'HR_TEAM_CREATED', entity: 'staff_team', entityId: team.id, branchId: team.branchId, data: { name: team.name } }, tx);
      await this.outbox.append(tx, {
        eventType: 'hr.team.created', aggregateType: 'staff_team', aggregateId: team.id, branchId: team.branchId,
        payload: { teamId: team.id, branchId: team.branchId },
      });
      return toResponse(team);
    });
  }

  async update(actor: StaffContext, id: string, dto: UpdateStaffTeamDto): Promise<StaffTeamResponse> {
    if (dto.name === undefined && dto.archived === undefined) throw new BadRequestException('At least one field is required');
    return this.prisma.$transaction(async (tx) => {
      const before = await this.findVisible(tx, actor, id);
      if (dto.name !== undefined && dto.name !== before.name) await this.ensureNameFree(tx, before.branchId, dto.name, id);
      const archivedAt = dto.archived === undefined ? undefined : dto.archived ? (before.archivedAt ?? new Date()) : null;
      const after = await tx.staffTeam.update({ where: { id }, data: { name: dto.name, archivedAt }, select: TEAM_SELECT });
      await this.audit.record({
        action: 'HR_TEAM_UPDATED', entity: 'staff_team', entityId: id, branchId: after.branchId,
        data: { before: { name: before.name, archived: before.archivedAt !== null }, after: { name: after.name, archived: after.archivedAt !== null } },
      }, tx);
      await this.outbox.append(tx, {
        eventType: 'hr.team.updated', aggregateType: 'staff_team', aggregateId: id, branchId: after.branchId,
        payload: { teamId: id, archived: after.archivedAt !== null },
      });
      return toResponse(after);
    });
  }

  async setMembers(actor: StaffContext, id: string, members: StaffTeamMemberDto[]): Promise<StaffTeamResponse> {
    const ids = members.map((m) => m.userId);
    if (new Set(ids).size !== ids.length) throw new BadRequestException('A staff member is listed twice');
    return this.prisma.$transaction(async (tx) => {
      const team = await this.findVisible(tx, actor, id);
      if (team.archivedAt) throw new ConflictException('Bring the team back from the archive before changing its members');
      await this.checkMembers(tx, team.branchId, members);
      const before = await tx.staffTeamMember.findMany({ where: { teamId: id }, select: { userId: true, isLead: true } });
      await tx.staffTeamMember.deleteMany({ where: { teamId: id } });
      if (members.length > 0) {
        await tx.staffTeamMember.createMany({ data: members.map((m) => ({ teamId: id, userId: m.userId, isLead: m.isLead ?? false })) });
      }
      const after = await tx.staffTeam.findUniqueOrThrow({ where: { id }, select: TEAM_SELECT });
      await this.audit.record({
        action: 'HR_TEAM_MEMBERS_CHANGED', entity: 'staff_team', entityId: id, branchId: team.branchId,
        data: { before, after: after.members.map((m) => ({ userId: m.userId, isLead: m.isLead })) },
      }, tx);
      await this.outbox.append(tx, {
        eventType: 'hr.team.members_changed', aggregateType: 'staff_team', aggregateId: id, branchId: team.branchId,
        payload: { teamId: id, memberCount: after.members.length },
      });
      return toResponse(after);
    });
  }

  // Used by the add-staff screen's single save (OrgService.createStaff), inside its transaction. The caller passes
  // its own live staff context; the team must be in a branch where it holds hr.teams.manage.
  async addMemberInTransaction(tx: Db, actor: StaffContext, input: { teamId: string; userId: string; isLead: boolean }): Promise<void> {
    const team = await tx.staffTeam.findUnique({ where: { id: input.teamId }, select: { id: true, branchId: true, archivedAt: true } });
    if (!team || !hasPermission(actor, 'hr.teams.manage', team.branchId)) throw new NotFoundException('Team not found');
    if (team.archivedAt) throw new ConflictException('The team is archived');
    await this.checkMembers(tx, team.branchId, [{ userId: input.userId, isLead: input.isLead }]);
    await tx.staffTeamMember.create({ data: { teamId: team.id, userId: input.userId, isLead: input.isLead } });
    await this.audit.record({
      action: 'HR_TEAM_MEMBERS_CHANGED', entity: 'staff_team', entityId: team.id, branchId: team.branchId,
      data: { added: { userId: input.userId, isLead: input.isLead } },
    }, tx);
    await this.outbox.append(tx, {
      eventType: 'hr.team.members_changed', aggregateType: 'staff_team', aggregateId: team.id, branchId: team.branchId,
      payload: { teamId: team.id, addedUserId: input.userId },
    });
  }

  // When a staff member stops being classified as team lead, they stop leading any team (they stay a member).
  async clearLeadInTransaction(tx: Db, userId: string): Promise<void> {
    const led = await tx.staffTeamMember.findMany({ where: { userId, isLead: true }, select: { teamId: true, team: { select: { branchId: true } } } });
    if (led.length === 0) return;
    await tx.staffTeamMember.updateMany({ where: { userId, isLead: true }, data: { isLead: false } });
    for (const row of led) {
      await this.audit.record({
        action: 'HR_TEAM_MEMBERS_CHANGED', entity: 'staff_team', entityId: row.teamId, branchId: row.team.branchId,
        data: { leadRemoved: userId, reason: 'no longer classified as team lead' },
      }, tx);
    }
  }

  // Every member works at the team's branch (a non-kiosk assignment there or for every branch). Only staff
  // classified as team lead can lead it.
  private async checkMembers(tx: Db, branchId: string, members: { userId: string; isLead?: boolean }[]): Promise<void> {
    if (members.length === 0) return;
    const users = await tx.user.findMany({
      where: {
        id: { in: members.map((m) => m.userId) },
        staffAssignments: { some: { role: { not: 'KIOSK' }, OR: [{ branchId }, { branchId: null }] } },
      },
      select: { id: true, staffClassifications: true },
    });
    const found = new Map(users.map((u) => [u.id, u.staffClassifications]));
    for (const m of members) {
      const classifications = found.get(m.userId);
      if (!classifications) throw new BadRequestException('Every team member must work at the team\'s branch');
      if (m.isLead && !classifications.includes('TEAM_LEAD')) {
        throw new BadRequestException('Only staff classified as team lead can lead a team');
      }
    }
  }

  private async ensureNameFree(tx: Db, branchId: string, name: string, exceptId: string | null): Promise<void> {
    const clash = await tx.staffTeam.findFirst({
      where: { branchId, archivedAt: null, name: { equals: name, mode: 'insensitive' }, ...(exceptId ? { id: { not: exceptId } } : {}) },
      select: { id: true },
    });
    if (clash) throw new ConflictException('The branch already has a team with this name');
  }

  private async findVisible(tx: Db, actor: StaffContext, id: string) {
    const team = await tx.staffTeam.findUnique({ where: { id }, select: { id: true, branchId: true, name: true, archivedAt: true } });
    if (!team || !inScope(actor, team.branchId)) throw new NotFoundException('Team not found');
    return team;
  }
}
