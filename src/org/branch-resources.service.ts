import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type BranchResource } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { assertBranch, type StaffContext } from '../auth/staff-scope';
import { PrismaService } from '../prisma/prisma.service';
import { resourceNameKey, validateResource, type ResourceInput } from './branch-resources';
import type { CreateBranchResourceDto, UpdateBranchResourceDto } from './org.dto';
import type { BranchResourceResponse } from './org.response';

// F-54: owns branch_resources. Other modules (scheduling, later) read through this service.
@Injectable()
export class BranchResourcesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(staff: StaffContext, branchId: string, includeInactive: boolean): Promise<BranchResourceResponse[]> {
    assertBranch(staff, branchId);
    await this.requireBranch(branchId);
    const rows = await this.prisma.branchResource.findMany({
      where: { branchId, ...(includeInactive ? {} : { isActive: true }) },
      orderBy: [{ type: 'asc' }, { nameKey: 'asc' }],
    });
    return rows.map(view);
  }

  async create(staff: StaffContext, branchId: string, dto: CreateBranchResourceDto): Promise<BranchResourceResponse> {
    assertBranch(staff, branchId);
    const input = clean({ name: dto.name, type: dto.type, capacity: dto.capacity ?? null, notes: dto.notes ?? null });
    return this.write(async (tx) => {
      await this.requireBranch(branchId, tx);
      const row = await tx.branchResource.create({ data: { branchId, ...input, nameKey: resourceNameKey(input.name) } });
      await this.audit.record({ action: 'BRANCH_RESOURCE_CREATED', entity: 'branch_resource', entityId: row.id, branchId, data: { ...view(row) } }, tx);
      return view(row);
    });
  }

  async update(staff: StaffContext, branchId: string, resourceId: string, dto: UpdateBranchResourceDto): Promise<BranchResourceResponse> {
    assertBranch(staff, branchId);
    return this.write(async (tx) => {
      const before = await this.find(branchId, resourceId, tx);
      const input = clean({
        name: dto.name ?? before.name,
        type: dto.type ?? before.type,
        capacity: dto.capacity === undefined ? before.capacity : dto.capacity,
        notes: dto.notes === undefined ? before.notes : dto.notes,
      });
      const row = await tx.branchResource.update({ where: { id: resourceId }, data: { ...input, nameKey: resourceNameKey(input.name) } });
      await this.audit.record({ action: 'BRANCH_RESOURCE_UPDATED', entity: 'branch_resource', entityId: resourceId, branchId, data: { before: { ...view(before) }, after: { ...view(row) } } }, tx);
      return view(row);
    });
  }

  async setActive(staff: StaffContext, branchId: string, resourceId: string, isActive: boolean): Promise<BranchResourceResponse> {
    assertBranch(staff, branchId);
    return this.write(async (tx) => {
      const before = await this.find(branchId, resourceId, tx);
      if (before.isActive === isActive) return view(before);
      const row = await tx.branchResource.update({ where: { id: resourceId }, data: { isActive } });
      await this.audit.record({ action: isActive ? 'BRANCH_RESOURCE_REACTIVATED' : 'BRANCH_RESOURCE_DEACTIVATED', entity: 'branch_resource', entityId: resourceId, branchId, data: { name: row.name } }, tx);
      return view(row);
    });
  }

  private async write<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    try {
      return await this.prisma.$transaction(fn);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('A resource with this name already exists in this branch');
      }
      throw error;
    }
  }

  private async requireBranch(branchId: string, db: Pick<Prisma.TransactionClient, 'branch'> = this.prisma): Promise<void> {
    if (!(await db.branch.findUnique({ where: { id: branchId }, select: { id: true } }))) throw new NotFoundException();
  }

  // Looked up with its branch, so an id from another branch is simply not found.
  private async find(branchId: string, resourceId: string, tx: Prisma.TransactionClient): Promise<BranchResource> {
    const row = await tx.branchResource.findFirst({ where: { id: resourceId, branchId } });
    if (!row) throw new NotFoundException();
    return row;
  }
}

function clean(input: ResourceInput): ResourceInput {
  const problem = validateResource(input);
  if (problem) throw new BadRequestException(problem);
  const notes = input.notes?.trim() || null;
  return { name: input.name.trim(), type: input.type, capacity: input.capacity, notes };
}

function view(r: BranchResource): BranchResourceResponse {
  return { id: r.id, branchId: r.branchId, name: r.name, type: r.type, capacity: r.capacity, notes: r.notes, isActive: r.isActive };
}
