import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma, StaffClassification } from "@prisma/client";
import { AuditService } from "../../audit/audit.service";
import {
  assertBranch,
  assertOrganizationLevel,
  canAccessBranch,
  holdsAtOrganizationLevel,
  type StaffContext,
} from "../../auth/staff-scope";
import { fromDbDate, toDbDate, todayIn } from "../../common/dates";
import { pageWindow, type PaginationDto } from "../../common/pagination";
import { PrismaService } from "../../prisma/prisma.service";
import {
  branchToday,
  dayOrNull,
  refuseKiosk,
  staffNames,
  type Tx,
} from "./people.common";
import type { PublishAnnouncementDto } from "./people.dto";
import type {
  AnnouncementReader,
  AnnouncementResponse,
  MyRecordsResponse,
} from "./people.response";

// HR-PEOPLE-09: news from the club to its staff, for one branch or every branch, and for everybody or some
// classifications (trainers, sales and so on). An announcement can be marked as one everybody must read; the app then
// asks each person to confirm. It is never edited after it is out: it is archived and written again.

const INCLUDE = {
  branch: { select: { id: true, name: true } },
} satisfies Prisma.StaffAnnouncementInclude;
type AnnouncementRecord = Prisma.StaffAnnouncementGetPayload<{
  include: typeof INCLUDE;
}>;

interface StaffRow {
  id: string;
  name: string;
  classifications: StaffClassification[];
}

export function reachesPerson(
  audience: readonly StaffClassification[],
  own: readonly StaffClassification[],
): boolean {
  return audience.length === 0 || audience.some((c) => own.includes(c));
}

@Injectable()
export class AnnouncementsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // The branch's own announcements and the ones for every branch, counted over this branch's staff.
  async list(actor: StaffContext, branchId: string, paging: PaginationDto) {
    assertBranch(actor, branchId);
    const { page, pageSize, skip, take } = pageWindow(paging);
    const where: Prisma.StaffAnnouncementWhereInput = {
      OR: [{ branchId }, { branchId: null }],
    };
    const [total, rows, staff] = await Promise.all([
      this.prisma.staffAnnouncement.count({ where }),
      this.prisma.staffAnnouncement.findMany({
        where,
        include: INCLUDE,
        orderBy: [{ status: "desc" }, { createdAt: "desc" }, { id: "asc" }],
        skip,
        take,
      }),
      this.staffAt(this.prisma, branchId),
    ]);
    return {
      items: await this.views(this.prisma, actor, rows, staff),
      total,
      page,
      pageSize,
    };
  }

  async readers(
    actor: StaffContext,
    id: string,
    branchId: string,
  ): Promise<AnnouncementReader[]> {
    assertBranch(actor, branchId);
    const row = await this.prisma.staffAnnouncement.findFirst({
      where: { id, OR: [{ branchId }, { branchId: null }] },
      include: { reads: true },
    });
    if (!row) throw new NotFoundException("Announcement not found");
    const readAt = new Map(row.reads.map((r) => [r.userId, r.readAt]));
    const staff = await this.staffAt(this.prisma, branchId);
    return staff
      .filter(
        (s) =>
          s.id !== row.createdById &&
          reachesPerson(row.audience, s.classifications),
      )
      .map((s) => ({
        userId: s.id,
        name: s.name,
        readAt: readAt.get(s.id)?.toISOString() ?? null,
      }));
  }

  async publish(
    actor: StaffContext,
    dto: PublishAnnouncementDto,
    now = new Date(),
  ): Promise<AnnouncementResponse> {
    const branchId = dto.branchId ?? null;
    if (branchId) assertBranch(actor, branchId);
    else assertOrganizationLevel(actor, "hr.announcements.manage");
    return this.prisma.$transaction(async (tx) => {
      const today = branchId
        ? (await branchToday(tx, branchId, now, true)).today
        : todayIn("UTC", now);
      if (dto.endsOn && dto.endsOn < today)
        throw new BadRequestException("The last day has already passed");
      const row = await tx.staffAnnouncement.create({
        data: {
          branchId,
          title: dto.title,
          body: dto.body,
          audience: dto.audience,
          mustRead: dto.mustRead,
          endsOn: dayOrNull(dto.endsOn),
          createdById: actor.userId,
        },
        include: INCLUDE,
      });
      await this.audit.record(
        {
          action: "HR_ANNOUNCEMENT_PUBLISHED",
          entity: "staff_announcement",
          entityId: row.id,
          branchId,
          data: {
            title: row.title,
            audience: row.audience,
            mustRead: row.mustRead,
          },
        },
        tx,
      );
      return (
        await this.views(tx, actor, [row], await this.staffAt(tx, branchId))
      )[0] as AnnouncementResponse;
    });
  }

  async archive(actor: StaffContext, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM staff_announcements WHERE id = ${id}::uuid FOR UPDATE`;
      const row = await tx.staffAnnouncement.findUnique({ where: { id } });
      if (!row || (row.branchId && !canAccessBranch(actor, row.branchId)))
        throw new NotFoundException("Announcement not found");
      if (!row.branchId)
        assertOrganizationLevel(actor, "hr.announcements.manage");
      if (row.status !== "PUBLISHED")
        throw new ConflictException("This announcement is already archived");
      await tx.staffAnnouncement.update({
        where: { id },
        data: {
          status: "ARCHIVED",
          archivedById: actor.userId,
          archivedAt: new Date(),
        },
      });
      await this.audit.record(
        {
          action: "HR_ANNOUNCEMENT_ARCHIVED",
          entity: "staff_announcement",
          entityId: id,
          branchId: row.branchId,
          data: { title: row.title },
        },
        tx,
      );
    });
  }

  // What this person should see now. `actor` holds all their branches, since the route asks for no permission.
  async mine(
    actor: StaffContext,
    today: string,
  ): Promise<MyRecordsResponse["announcements"]> {
    const own = await this.prisma.user.findUnique({
      where: { id: actor.userId },
      select: { staffClassifications: true },
    });
    const rows = await this.prisma.staffAnnouncement.findMany({
      where: {
        status: "PUBLISHED",
        createdById: { not: actor.userId },
        AND: [
          { OR: [{ endsOn: null }, { endsOn: { gte: toDbDate(today) } }] },
          ...(actor.branchScope.kind === "all"
            ? []
            : [
                {
                  OR: [
                    { branchId: null },
                    { branchId: { in: actor.branchScope.branchIds } },
                  ],
                },
              ]),
        ],
      },
      include: {
        ...INCLUDE,
        reads: { where: { userId: actor.userId }, select: { readAt: true } },
      },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      take: 50,
    });
    return rows
      .filter((r) => reachesPerson(r.audience, own?.staffClassifications ?? []))
      .map((r) => ({
        id: r.id,
        branchName: r.branch?.name ?? null,
        title: r.title,
        body: r.body,
        mustRead: r.mustRead,
        createdAt: r.createdAt.toISOString(),
        readAt: r.reads[0]?.readAt.toISOString() ?? null,
      }));
  }

  async markRead(
    actor: StaffContext,
    id: string,
    now = new Date(),
  ): Promise<void> {
    refuseKiosk(actor);
    const seen = await this.mine(actor, todayIn("UTC", now));
    if (!seen.some((a) => a.id === id))
      throw new NotFoundException("Announcement not found");
    // Reading it again keeps the first time.
    await this.prisma.staffAnnouncementRead.createMany({
      data: [{ announcementId: id, userId: actor.userId, readAt: now }],
      skipDuplicates: true,
    });
  }

  // Active accounts that work at the branch (or at every branch); without a branch, all of them. Never the kiosk.
  private async staffAt(
    db: Tx | PrismaService,
    branchId: string | null,
  ): Promise<StaffRow[]> {
    const rows = await db.user.findMany({
      where: {
        status: "ACTIVE",
        staffAssignments: {
          some: {
            role: { not: "KIOSK" },
            ...(branchId ? { OR: [{ branchId }, { branchId: null }] } : {}),
          },
        },
      },
      select: {
        id: true,
        fullName: true,
        phone: true,
        staffClassifications: true,
      },
      orderBy: [{ fullName: "asc" }, { id: "asc" }],
    });
    return rows.map((r) => ({
      id: r.id,
      name: r.fullName ?? r.phone,
      classifications: r.staffClassifications,
    }));
  }

  private async views(
    db: Tx | PrismaService,
    actor: StaffContext,
    rows: AnnouncementRecord[],
    staff: StaffRow[],
  ): Promise<AnnouncementResponse[]> {
    const [person, reads] = await Promise.all([
      staffNames(
        db,
        rows.map((r) => r.createdById),
      ),
      db.staffAnnouncementRead.findMany({
        where: { announcementId: { in: rows.map((r) => r.id) } },
        select: { announcementId: true, userId: true },
      }),
    ]);
    return rows.map((r) => {
      const reached = staff.filter(
        (s) =>
          s.id !== r.createdById &&
          reachesPerson(r.audience, s.classifications),
      );
      const readBy = new Set(
        reads.filter((x) => x.announcementId === r.id).map((x) => x.userId),
      );
      return {
        id: r.id,
        branch: r.branch,
        title: r.title,
        body: r.body,
        audience: r.audience,
        mustRead: r.mustRead,
        endsOn: r.endsOn ? fromDbDate(r.endsOn) : null,
        status: r.status as AnnouncementResponse["status"],
        createdBy: person(r.createdById),
        createdAt: r.createdAt.toISOString(),
        readers: {
          read: reached.filter((s) => readBy.has(s.id)).length,
          total: reached.length,
        },
        canArchive:
          r.status === "PUBLISHED" &&
          (r.branchId
            ? canAccessBranch(actor, r.branchId)
            : holdsAtOrganizationLevel(actor, "hr.announcements.manage")),
      };
    });
  }
}
