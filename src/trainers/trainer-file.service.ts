import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { AuditService } from "../audit/audit.service";
import {
  assertBranch,
  hasPermission,
  type StaffContext,
} from "../auth/staff-scope";
import {
  fromDbDate,
  isDateString,
  localMidnightUtc,
  toDbDate,
  todayIn,
} from "../common/dates";
import { PrismaService } from "../prisma/prisma.service";
import {
  TrainerAccessService,
  type TrainerBranch,
} from "./trainer-access.service";
import type {
  SaveTrainerCertificateDto,
  SaveTrainerProfileDto,
} from "./trainer-file.dto";
import type {
  TrainerCertificateResponse,
  TrainerFileResponse,
  TrainerReportResponse,
} from "./trainer-file.response";
import {
  branchClock,
  certificateState,
  isMonth,
  monthRange,
  monthsBack,
  percent,
} from "./trainer-rules";

// TRN-FILE-01: one trainer's file: what the club writes about them, their certificates, their members of today and the
// report of one month. The report holds no money: what a trainer earns is payroll's and the commissions page's.

const COMPLETED = "TRAINING_COMPLETED";
const REVERSAL = "REVERSAL";
const SERIES_MONTHS = 6;
const MAX_CERTIFICATES = 40;

@Injectable()
export class TrainerFileService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly access: TrainerAccessService,
  ) {}

  async file(
    staff: StaffContext,
    branchId: string,
    trainerId: string,
  ): Promise<TrainerFileResponse> {
    const branch = await this.access.branch(staff, branchId);
    const trainer = await this.access.trainer(staff, branch, trainerId);
    const today = todayIn(branch.timezone);
    const manageProfile = hasPermission(
      staff,
      "trainer.profile.manage",
      branchId,
    );
    const [profile, certificates, settings, active, here, profiles] =
      await Promise.all([
        this.prisma.trainerProfile.findUnique({ where: { userId: trainerId } }),
        this.prisma.trainerCertificate.findMany({
          where: { userId: trainerId },
          orderBy: [
            { issuedOn: { sort: "desc", nulls: "last" } },
            { createdAt: "desc" },
          ],
        }),
        this.prisma.subscriptionSettings.findUnique({
          where: { id: 1 },
          select: { trainerCapacity: true },
        }),
        this.prisma.subscription.count({
          where: {
            trainerId,
            status: "ACTIVE",
            endDate: { gte: toDbDate(today) },
          },
        }),
        this.prisma.subscription.findMany({
          where: { ...this.access.running(branchId, today), trainerId },
          select: { remainingTrainerSessions: true },
        }),
        manageProfile
          ? this.prisma.trainerProfile.findMany({
              select: { specialities: true },
            })
          : Promise.resolve<{ specialities: string[] }[]>([]),
      ]);
    return {
      branchId,
      trainer,
      profile: {
        specialities: profile?.specialities ?? [],
        bio: profile?.bio ?? null,
        experienceSince: profile?.experienceSince ?? null,
        updatedAt: profile?.updatedAt.toISOString() ?? null,
      },
      certificates: certificates.map((row) => this.certificate(row, today)),
      load: {
        capacity: settings?.trainerCapacity ?? 40,
        activeMembers: active,
        branchMembers: here.length,
        sessionsLeft: here.reduce(
          (sum, sub) => sum + (sub.remainingTrainerSessions ?? 0),
          0,
        ),
      },
      knownSpecialities: [
        ...new Set(profiles.flatMap((row) => row.specialities)),
      ].sort((a, b) => a.localeCompare(b)),
      can: {
        manageProfile,
        plan: this.access.mayPlan(staff, branchId, trainerId),
      },
    };
  }

  private certificate(
    row: {
      id: string;
      title: string;
      issuer: string | null;
      issuedOn: Date | null;
      expiresOn: Date | null;
    },
    today: string,
  ): TrainerCertificateResponse {
    const expiresOn = row.expiresOn ? fromDbDate(row.expiresOn) : null;
    return {
      id: row.id,
      title: row.title,
      issuer: row.issuer,
      issuedOn: row.issuedOn ? fromDbDate(row.issuedOn) : null,
      expiresOn,
      state: certificateState(expiresOn, today),
    };
  }

  async saveProfile(
    staff: StaffContext,
    trainerId: string,
    dto: SaveTrainerProfileDto,
  ): Promise<TrainerFileResponse["profile"]> {
    const branch = await this.access.branch(staff, dto.branchId);
    await this.access.trainer(staff, branch, trainerId);
    const since = dto.experienceSince ?? null;
    if (since !== null && since > Number(todayIn(branch.timezone).slice(0, 4)))
      throw new BadRequestException("experienceSince cannot be in the future");
    const data = {
      specialities: [...new Set(dto.specialities)],
      bio: dto.bio ?? null,
      experienceSince: since,
      updatedById: staff.userId,
    };
    return this.prisma.$transaction(async (tx) => {
      const saved = await tx.trainerProfile.upsert({
        where: { userId: trainerId },
        create: { userId: trainerId, ...data },
        update: data,
      });
      await this.audit.record(
        {
          action: "TRAINER_PROFILE_SAVED",
          entity: "trainer_profile",
          entityId: trainerId,
          branchId: dto.branchId,
          data: {
            specialities: data.specialities,
            experienceSince: since,
            hasBio: data.bio !== null,
          },
        },
        tx,
      );
      return {
        specialities: saved.specialities,
        bio: saved.bio,
        experienceSince: saved.experienceSince,
        updatedAt: saved.updatedAt.toISOString(),
      };
    });
  }

  private certificateData(dto: SaveTrainerCertificateDto) {
    for (const day of [dto.issuedOn, dto.expiresOn])
      if (day && !isDateString(day))
        throw new BadRequestException(
          "The certificate's dates must be real dates",
        );
    if (dto.issuedOn && dto.expiresOn && dto.expiresOn < dto.issuedOn)
      throw new BadRequestException("The certificate ends before it was given");
    return {
      title: dto.title,
      issuer: dto.issuer ?? null,
      issuedOn: dto.issuedOn ? toDbDate(dto.issuedOn) : null,
      expiresOn: dto.expiresOn ? toDbDate(dto.expiresOn) : null,
    };
  }

  async addCertificate(
    staff: StaffContext,
    trainerId: string,
    dto: SaveTrainerCertificateDto,
  ): Promise<TrainerCertificateResponse> {
    const branch = await this.access.branch(staff, dto.branchId);
    await this.access.trainer(staff, branch, trainerId);
    const data = this.certificateData(dto);
    return this.prisma.$transaction(async (tx) => {
      if (
        (await tx.trainerCertificate.count({ where: { userId: trainerId } })) >=
        MAX_CERTIFICATES
      )
        throw new ConflictException(
          `TOO_MANY_CERTIFICATES: a trainer's file takes ${MAX_CERTIFICATES} certificates at most`,
        );
      const row = await tx.trainerCertificate.create({
        data: {
          userId: trainerId,
          ...data,
          createdById: staff.userId,
          updatedById: staff.userId,
        },
      });
      await this.record(
        tx,
        "TRAINER_CERTIFICATE_ADDED",
        row.id,
        dto.branchId,
        trainerId,
        row.title,
      );
      return this.certificate(row, todayIn(branch.timezone));
    });
  }

  async updateCertificate(
    staff: StaffContext,
    trainerId: string,
    id: string,
    dto: SaveTrainerCertificateDto,
  ): Promise<TrainerCertificateResponse> {
    const branch = await this.access.branch(staff, dto.branchId);
    await this.access.trainer(staff, branch, trainerId);
    const data = this.certificateData(dto);
    return this.prisma.$transaction(async (tx) => {
      const changed = await tx.trainerCertificate.updateMany({
        where: { id, userId: trainerId },
        data: { ...data, updatedById: staff.userId },
      });
      if (changed.count !== 1)
        throw new NotFoundException("Certificate not found");
      await this.record(
        tx,
        "TRAINER_CERTIFICATE_CHANGED",
        id,
        dto.branchId,
        trainerId,
        data.title,
      );
      return this.certificate({ id, ...data }, todayIn(branch.timezone));
    });
  }

  async removeCertificate(
    staff: StaffContext,
    trainerId: string,
    id: string,
    branchId: string,
  ): Promise<void> {
    const branch = await this.access.branch(staff, branchId);
    await this.access.trainer(staff, branch, trainerId);
    await this.prisma.$transaction(async (tx) => {
      const row = await tx.trainerCertificate.findFirst({
        where: { id, userId: trainerId },
        select: { title: true },
      });
      const removed = await tx.trainerCertificate.deleteMany({
        where: { id, userId: trainerId },
      });
      if (!row || removed.count !== 1)
        throw new NotFoundException("Certificate not found");
      await this.record(
        tx,
        "TRAINER_CERTIFICATE_REMOVED",
        id,
        branchId,
        trainerId,
        row.title,
      );
    });
  }

  private record(
    tx: Prisma.TransactionClient,
    action: string,
    entityId: string,
    branchId: string,
    trainerId: string,
    title: string,
  ) {
    return this.audit.record(
      {
        action,
        entity: "trainer_certificate",
        entityId,
        branchId,
        data: { trainerId, title },
      },
      tx,
    );
  }

  // ---------- the month ----------

  /** Every trainer session of this trainer at the branch: recorded under their name, or taken by the door for their member. */
  private async sessionsOf(
    branch: TrainerBranch,
    trainerId: string,
    from: string,
    before: string,
  ) {
    const rows = await this.prisma.trainerSessionConsumption.findMany({
      where: {
        branchId: branch.id,
        createdAt: {
          gte: localMidnightUtc(from, branch.timezone),
          lt: localMidnightUtc(before, branch.timezone),
        },
        OR: [
          { sourceType: COMPLETED, sourceReference: trainerId },
          {
            sourceType: { notIn: [COMPLETED, REVERSAL] },
            sourceReference: trainerId,
          },
          // Taken by the door before the trainer was written on it.
          {
            sourceType: { notIn: [COMPLETED, REVERSAL] },
            sourceReference: null,
            subscription: { trainerId },
          },
        ],
      },
      select: {
        id: true,
        createdAt: true,
        subscription: {
          select: {
            member: { select: { id: true, memberNo: true, fullName: true } },
          },
        },
      },
    });
    const undone = await this.access.takenBack(
      this.prisma,
      rows.map((row) => row.id),
    );
    return rows.map((row) => ({
      member: row.subscription.member,
      date: branchClock(row.createdAt, branch.timezone).date,
      takenBack: undone.has(row.id),
    }));
  }

  async report(
    staff: StaffContext,
    branchId: string,
    trainerId: string,
    month: string,
  ): Promise<TrainerReportResponse> {
    assertBranch(staff, branchId);
    if (!isMonth(month)) throw new BadRequestException("month must be YYYY-MM");
    const branch = await this.access.branch(staff, branchId);
    const trainer = await this.access.trainer(staff, branch, trainerId);
    const { first, next } = monthRange(month);
    const months = monthsBack(month, SERIES_MONTHS);
    const within = {
      gte: localMidnightUtc(first, branch.timezone),
      lt: localMidnightUtc(next, branch.timezone),
    };
    const today = todayIn(branch.timezone);
    // A subscription has ended once its last day has passed.
    const endedBefore = next < today ? next : today;
    const [all, appointments, bookings, sales, ended] = await Promise.all([
      this.sessionsOf(branch, trainerId, `${months[0]}-01`, next),
      this.prisma.trainerAppointment.findMany({
        where: { branchId, trainerId, startsAt: within },
        select: {
          status: true,
          member: { select: { id: true, memberNo: true, fullName: true } },
        },
      }),
      this.prisma.serviceBooking.count({
        where: {
          branchId,
          specialistId: trainerId,
          status: "COMPLETED",
          startsAt: within,
        },
      }),
      this.prisma.subscription.findMany({
        where: {
          soldAtBranchId: branchId,
          trainerId,
          status: { not: "CANCELLED" },
          createdAt: within,
        },
        select: { isRenewal: true },
      }),
      this.prisma.subscription.findMany({
        where: {
          member: { homeBranchId: branchId },
          trainerId,
          status: { not: "CANCELLED" },
          endDate: { gte: toDbDate(first), lt: toDbDate(endedBefore) },
        },
        select: { id: true, memberId: true, endDate: true },
      }),
    ]);
    const later = ended.length
      ? await this.prisma.subscription.findMany({
          where: {
            memberId: { in: ended.map((sub) => sub.memberId) },
            status: { not: "CANCELLED" },
            endDate: { gt: toDbDate(first) },
          },
          select: { memberId: true, endDate: true },
        })
      : [];
    const endedRenewed = ended.filter((sub) =>
      later.some(
        (other) =>
          other.memberId === sub.memberId && other.endDate > sub.endDate,
      ),
    ).length;

    const people = new Map<string, TrainerReportResponse["rows"][number]>();
    const rowOf = (member: TrainerReportResponse["rows"][number]["member"]) => {
      const found = people.get(member.id) ?? {
        member,
        sessions: 0,
        done: 0,
        missed: 0,
        lastOn: null,
      };
      people.set(member.id, found);
      return found;
    };
    const monthly = all.filter((row) => row.date >= first);
    for (const row of monthly) {
      if (row.takenBack) continue;
      const person = rowOf(row.member);
      person.sessions += 1;
      if (!person.lastOn || row.date > person.lastOn) person.lastOn = row.date;
    }
    const count = { PLANNED: 0, DONE: 0, MISSED: 0, CANCELLED: 0 };
    for (const row of appointments) {
      count[row.status as keyof typeof count] += 1;
      if (row.status === "DONE") rowOf(row.member).done += 1;
      if (row.status === "MISSED") rowOf(row.member).missed += 1;
    }
    const standing = monthly.filter((row) => !row.takenBack);
    return {
      branchId,
      month,
      trainer: { id: trainer.id, name: trainer.name },
      sessions: standing.length,
      takenBack: monthly.length - standing.length,
      members: new Set(standing.map((row) => row.member.id)).size,
      planned: count.PLANNED,
      done: count.DONE,
      missed: count.MISSED,
      cancelled: count.CANCELLED,
      attendanceRate: percent(count.DONE, count.DONE + count.MISSED),
      bookings,
      newSubscriptions: sales.filter((sale) => !sale.isRenewal).length,
      renewals: sales.filter((sale) => sale.isRenewal).length,
      ended: ended.length,
      endedRenewed,
      renewalRate: percent(endedRenewed, ended.length),
      series: months.map((key) => ({
        month: key,
        sessions: all.filter(
          (row) => !row.takenBack && row.date.startsWith(key),
        ).length,
      })),
      rows: [...people.values()].sort(
        (a, b) =>
          b.sessions - a.sessions ||
          b.done - a.done ||
          a.member.fullName.localeCompare(b.member.fullName),
      ),
    };
  }
}
