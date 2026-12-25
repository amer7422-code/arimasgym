import { Injectable } from "@nestjs/common";
import type { StaffContext } from "../../auth/staff-scope";
import { todayIn } from "../../common/dates";
import { PrismaService } from "../../prisma/prisma.service";
import { AnnouncementsService } from "./announcements.service";
import { ownProfileId, refuseKiosk } from "./people.common";
import type { MyRecordsResponse } from "./people.response";
import { StaffDocumentsService } from "./staff-documents.service";
import { TrainingService } from "./training.service";
import { WarningsService } from "./warnings.service";

// HR-PEOPLE-09: what a staff member sees about themself: news to read, their warnings, their training and the last days
// of their own papers. Any staff account may ask, and only ever gets its own; a staff app can use it as it is.
@Injectable()
export class MyRecordsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly announcements: AnnouncementsService,
    private readonly warnings: WarningsService,
    private readonly training: TrainingService,
    private readonly documents: StaffDocumentsService,
  ) {}

  async get(actor: StaffContext, now = new Date()): Promise<MyRecordsResponse> {
    refuseKiosk(actor);
    const today = todayIn("UTC", now);
    const profileId = await ownProfileId(this.prisma, actor);
    const [announcements, warnings, training, documents] = await Promise.all([
      this.announcements.mine(actor, today),
      profileId
        ? this.warnings.forEmployee(actor, profileId, "all", today)
        : [],
      profileId
        ? this.training.forEmployee(actor, profileId, "all", today)
        : [],
      profileId ? this.documents.forEmployee(profileId, today) : [],
    ]);
    return {
      employeeProfileId: profileId,
      today,
      announcements,
      warnings: warnings.map((w) => ({
        id: w.id,
        employee: w.employee,
        branchId: w.branchId,
        branchName: w.branchName,
        level: w.level,
        happenedOn: w.happenedOn,
        reason: w.reason,
        requiredAction: w.requiredAction,
        endsOn: w.endsOn,
        status: w.status,
        counts: w.counts,
        issuedBy: w.issuedBy,
        issuedAt: w.issuedAt,
        acknowledgedAt: w.acknowledgedAt,
        employeeReply: w.employeeReply,
        withdrawnAt: w.withdrawnAt,
        withdrawnReason: w.withdrawnReason,
      })),
      training: training.map((t) => ({
        id: t.id,
        course: t.course,
        employee: t.employee,
        branchId: t.branchId,
        dueOn: t.dueOn,
        state: t.state,
        assignedBy: t.assignedBy,
        assignedAt: t.assignedAt,
        reportedAt: t.reportedAt,
        completedOn: t.completedOn,
        score: t.score,
        note: t.note,
        validUntil: t.validUntil,
      })),
      documents: documents.map((d) => ({
        id: d.id,
        type: d.type,
        issuedOn: d.issuedOn,
        expiresOn: d.expiresOn,
        state: d.state,
      })),
      waiting: {
        announcements: announcements.filter((a) => a.mustRead && !a.readAt)
          .length,
        warnings: warnings.filter(
          (w) => w.status === "ISSUED" && !w.acknowledgedAt,
        ).length,
        training: training.filter((t) => t.state === "OVERDUE").length,
      },
    };
  }
}
