import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Guide, Prisma } from "@prisma/client";
import { AuditService } from "../audit/audit.service";
import { holdsAtOrganizationLevel, type StaffContext } from "../auth/staff-scope";
import { PrismaService } from "../prisma/prisma.service";
import type { SaveGuideDto } from "./guides.dto";
import type { GuideResponse, GuidesResponse } from "./guides.response";

// SMALL-01: articles and video links the owner writes and the team reads.

/** An https address of a real host, without a user name or password in it; anything else is refused. */
export function videoLink(raw: string): string | null {
  try {
    const url = new URL(raw);
    return url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      url.hostname.includes(".") &&
      url.href.length <= 500
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}

function view(row: Guide): GuideResponse {
  return {
    id: row.id,
    title: row.title,
    section: row.section,
    body: row.body,
    videoUrl: row.videoUrl,
    sortOrder: row.sortOrder,
    isPublished: row.isPublished,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

@Injectable()
export class GuidesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(staff: StaffContext): Promise<GuidesResponse> {
    const manage = holdsAtOrganizationLevel(staff, "guide.manage");
    const guides = await this.prisma.guide.findMany({
      where: manage ? {} : { isPublished: true },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    });
    return { guides: guides.map(view), actions: { manage } };
  }

  async create(staff: StaffContext, dto: SaveGuideDto): Promise<GuideResponse> {
    const data = this.clean(dto);
    return this.prisma.$transaction(async (tx) => {
      const guide = await tx.guide.create({
        data: { ...data, createdById: staff.userId, updatedById: staff.userId },
      });
      await this.record(tx, "GUIDE_CREATED", guide);
      return view(guide);
    });
  }

  async update(
    staff: StaffContext,
    id: string,
    dto: SaveGuideDto,
  ): Promise<GuideResponse> {
    const data = this.clean(dto);
    return this.prisma.$transaction(async (tx) => {
      const found = await tx.guide.count({ where: { id } });
      if (found === 0) throw new NotFoundException("Guide not found");
      const guide = await tx.guide.update({
        where: { id },
        data: { ...data, updatedById: staff.userId },
      });
      await this.record(tx, "GUIDE_UPDATED", guide);
      return view(guide);
    });
  }

  async remove(id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const guide = await tx.guide.findUnique({ where: { id } });
      if (!guide) throw new NotFoundException("Guide not found");
      await tx.guide.delete({ where: { id } });
      await this.record(tx, "GUIDE_DELETED", guide);
    });
  }

  private clean(dto: SaveGuideDto) {
    const videoUrl = dto.videoUrl ? videoLink(dto.videoUrl) : null;
    if (dto.videoUrl && !videoUrl)
      throw new BadRequestException("The video link must start with https://");
    if (!dto.body && !videoUrl)
      throw new BadRequestException("Write the article or add a video link");
    return {
      title: dto.title,
      section: dto.section ?? null,
      body: dto.body ?? null,
      videoUrl,
      sortOrder: dto.sortOrder ?? 0,
      isPublished: dto.isPublished ?? true,
    };
  }

  private async record(
    tx: Prisma.TransactionClient,
    action: string,
    guide: Guide,
  ): Promise<void> {
    await this.audit.record(
      {
        action,
        entity: "guide",
        entityId: guide.id,
        data: { title: guide.title, isPublished: guide.isPublished },
      },
      tx,
    );
  }
}
