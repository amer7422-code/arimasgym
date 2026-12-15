import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { MembershipPolicyStatus, Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { assertBranch, assertOrganizationLevel, type StaffContext } from '../auth/staff-scope';
import { pageResult, pageWindow } from '../common/pagination';
import { PrismaService } from '../prisma/prisma.service';
import { validateMembershipPolicyDefinition } from './membership-policy-definition';
import type { CreateMembershipPolicyDto, CreateMembershipPolicyVersionDto, MembershipPolicyListQueryDto } from './membership-policies.dto';
import type { MembershipPolicyListItem, MembershipPolicyPageResponse, MembershipPolicyResponse, MembershipPolicyVersionResponse } from './membership-policies.response';

const DEFINITION_SCHEMA_VERSION = 1;

@Injectable()
export class MembershipPoliciesService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  async list(staff: StaffContext, query: MembershipPolicyListQueryDto): Promise<MembershipPolicyPageResponse> {
    if (query.branchId) assertBranch(staff, query.branchId);
    const branchWhere = query.branchId
      ? { OR: [{ branchId: null }, { branchId: query.branchId }] }
      : staff.branchScope.kind === 'all'
        ? {}
        : { OR: [{ branchId: null }, { branchId: { in: staff.branchScope.branchIds } }] };
    const where: Prisma.MembershipPolicyWhereInput = {
      ...branchWhere,
      ...(query.kind ? { kind: query.kind } : {}),
      ...(query.status ? { status: query.status } : {}),
    };
    const { page, pageSize, skip, take } = pageWindow(query);
    const [rows, total] = await Promise.all([
      this.prisma.membershipPolicy.findMany({
        where,
        orderBy: [{ updatedAt: 'desc' }, { code: 'asc' }],
        skip,
        take,
        select: {
          id: true, code: true, name: true, kind: true, branchId: true, status: true,
          currentVersion: true, createdById: true, createdAt: true, updatedAt: true,
        },
      }),
      this.prisma.membershipPolicy.count({ where }),
    ]);
    return pageResult(rows.map((row) => this.listItem(row)), total, page, pageSize);
  }

  async listVersions(staff: StaffContext, id: string): Promise<MembershipPolicyVersionResponse[]> {
    const policy = await this.prisma.membershipPolicy.findUnique({ where: { id }, select: { id: true, branchId: true } });
    if (!policy) throw new NotFoundException('Membership policy not found');
    this.assertPolicyScope(staff, policy.branchId);
    const versions = await this.prisma.membershipPolicyVersion.findMany({
      where: { policyId: id },
      orderBy: { version: 'desc' },
    });
    return versions.map((version) => this.versionResponse(version));
  }

  async get(staff: StaffContext, id: string): Promise<MembershipPolicyResponse> {
    const policy = await this.prisma.membershipPolicy.findUnique({ where: { id } });
    if (!policy) throw new NotFoundException('Membership policy not found');
    this.assertPolicyScope(staff, policy.branchId);
    const current = await this.prisma.membershipPolicyVersion.findUnique({
      where: { policyId_version: { policyId: policy.id, version: policy.currentVersion } },
    });
    if (!current) throw new ConflictException('Membership policy current version is missing');
    return { ...this.listItem(policy), current: this.versionResponse(current) };
  }

  async create(staff: StaffContext, dto: CreateMembershipPolicyDto): Promise<MembershipPolicyResponse> {
    const branchId = dto.branchId ?? null;
    this.assertPolicyWrite(staff, branchId);
    if (branchId) {
      assertBranch(staff, branchId);
      const branch = await this.prisma.branch.findUnique({ where: { id: branchId }, select: { id: true } });
      if (!branch) throw new BadRequestException('Unknown branchId');
    }
    const definition = validateMembershipPolicyDefinition(dto.kind, dto.definition);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const policy = await tx.membershipPolicy.create({
          data: {
            code: dto.code.trim().toUpperCase(),
            name: dto.name.trim(),
            kind: dto.kind,
            branchId,
            status: MembershipPolicyStatus.DRAFT,
            currentVersion: 1,
            createdById: staff.userId,
            versions: {
              create: {
                version: 1,
                schemaVersion: DEFINITION_SCHEMA_VERSION,
                definition,
                createdById: staff.userId,
              },
            },
          },
        });
        const version = await tx.membershipPolicyVersion.findUniqueOrThrow({
          where: { policyId_version: { policyId: policy.id, version: 1 } },
        });
        await this.audit.record({
          action: 'MEMBERSHIP_POLICY_CREATED',
          entity: 'membership_policy',
          entityId: policy.id,
          actorUserId: staff.userId,
          actorRoles: staff.roles,
          branchId,
          data: { code: policy.code, kind: policy.kind, status: policy.status, version: 1, schemaVersion: DEFINITION_SCHEMA_VERSION },
        }, tx);
        return { ...this.listItem(policy), current: this.versionResponse(version) };
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Membership policy code already exists');
      }
      throw error;
    }
  }

  async createVersion(staff: StaffContext, id: string, dto: CreateMembershipPolicyVersionDto): Promise<MembershipPolicyResponse> {
    return this.prisma.$transaction(async (tx) => {
      const policy = await tx.membershipPolicy.findUnique({ where: { id } });
      if (!policy) throw new NotFoundException('Membership policy not found');
      this.assertPolicyWrite(staff, policy.branchId);
      if (policy.status !== MembershipPolicyStatus.DRAFT) throw new ConflictException('Only DRAFT policies can receive a new draft version');
      if (policy.currentVersion !== dto.expectedCurrentVersion) {
        throw new ConflictException('Membership policy version is stale; reload before creating a new version');
      }
      const definition = validateMembershipPolicyDefinition(policy.kind, dto.definition);
      const nextVersion = dto.expectedCurrentVersion + 1;
      const changed = await tx.membershipPolicy.updateMany({
        where: { id, status: MembershipPolicyStatus.DRAFT, currentVersion: dto.expectedCurrentVersion },
        data: { currentVersion: nextVersion },
      });
      if (changed.count !== 1) throw new ConflictException('Membership policy was changed concurrently; reload and retry');
      const version = await tx.membershipPolicyVersion.create({
        data: { policyId: id, version: nextVersion, schemaVersion: DEFINITION_SCHEMA_VERSION, definition, createdById: staff.userId },
      });
      await this.audit.record({
        action: 'MEMBERSHIP_POLICY_VERSION_CREATED',
        entity: 'membership_policy',
        entityId: id,
        actorUserId: staff.userId,
        actorRoles: staff.roles,
        branchId: policy.branchId,
        data: { code: policy.code, version: nextVersion, previousVersion: dto.expectedCurrentVersion, schemaVersion: DEFINITION_SCHEMA_VERSION },
      }, tx);
      const updated = { ...policy, currentVersion: nextVersion, updatedAt: new Date() };
      return { ...this.listItem(updated), current: this.versionResponse(version) };
    });
  }

  private assertPolicyScope(staff: StaffContext, branchId: string | null): void {
    if (branchId !== null) assertBranch(staff, branchId);
  }

  // membership.policy.manage is MIXED (SEC-RBAC-01 §5.1): an organization-wide policy (no branch) is written only
  // by a holder at organization level; a branch policy needs the permission at that branch.
  private assertPolicyWrite(staff: StaffContext, branchId: string | null): void {
    if (branchId === null) assertOrganizationLevel(staff, 'membership.policy.manage');
    else assertBranch(staff, branchId);
  }

  private listItem(policy: {
    id: string; code: string; name: string; kind: MembershipPolicyListItem['kind'];
    branchId: string | null; status: MembershipPolicyListItem['status']; currentVersion: number;
    createdById: string; createdAt: Date; updatedAt: Date;
  }): MembershipPolicyListItem {
    return {
      id: policy.id, code: policy.code, name: policy.name, kind: policy.kind,
      branchId: policy.branchId, status: policy.status, currentVersion: policy.currentVersion,
      createdById: policy.createdById, createdAt: policy.createdAt.toISOString(), updatedAt: policy.updatedAt.toISOString(),
    };
  }

  private versionResponse(version: {
    id: string; version: number; schemaVersion: number; definition: Prisma.JsonValue; createdById: string; createdAt: Date;
  }): MembershipPolicyVersionResponse {
    return {
      id: version.id, version: version.version, schemaVersion: version.schemaVersion,
      definition: version.definition, createdById: version.createdById, createdAt: version.createdAt.toISOString(),
    };
  }
}
