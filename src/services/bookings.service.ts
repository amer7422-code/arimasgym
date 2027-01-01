import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type ServiceBookingStatus } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { assertBranch, canAccessBranch, hasPermission, type StaffContext } from '../auth/staff-scope';
import { todayIn } from '../common/dates';
import { fmt, toMoney, ZERO } from '../common/money';
import { evaluateServiceUse } from '../entitlements/evaluate';
import { OutboxService } from '../events/outbox.service';
import { FinanceService } from '../finance/finance.service';
import { InvoicesService } from '../finance/invoices.service';
import { LeadsService } from '../members/leads.service';
import type { OpeningInterval } from '../org/branch-schedule';
import { PrismaService } from '../prisma/prisma.service';
import { bookingBlockProblem } from '../subscriptions/instalment-rules';
import { clock, localParts, localTimeUtc, overlaps, weekdayOf } from './booking-time';
import type {
  AvailabilityQueryDto, BookingPaymentDto, BookingsQueryDto, BookingsReportQueryDto, ConfirmBookingDto,
  MemberAvailabilityQueryDto, MemberBookingDto, MemberCancelBookingDto, CancelBookingDto, CompleteBookingDto, CreateBookingDto, PayBookingDto,
} from './bookings.dto';
import { slotStarts } from './service-layout';
import { servicePriceAt, ServicesService } from './services.service';

// SRV-02: bookings of a service at a branch. Owner decisions of 2026-12-17 ("اعتمد التوصيات"):
//  1. Payment at arrival by default (a booking may wait unpaid); Settings can require payment at booking.
//  2. A free unit from a package is held at booking, used at completion or no-show, given back on cancel.
//  3. Cancelling a paid booking issues a credit note and is the manager's (service.booking.refund).
//  5. Member-app bookings wait for reception (PENDING); the app endpoints come in phase 4.
//  6. Reception sees, makes, confirms, cancels and completes; a specialist sees and completes their own.
//  7. A walk-in is recorded as a lead.
//  8. Money goes to service revenue (4200).
// Overlaps are checked under a per-branch advisory lock, so two bookings cannot take the last place together.

const BOOKING_INCLUDE = {
  service: { select: { id: true, name: true, kind: true, branchId: true, capacity: true } },
  member: { select: { id: true, memberNo: true, fullName: true, phone: true } },
  lead: { select: { id: true, fullName: true, phone: true } },
  specialist: { select: { id: true, fullName: true } },
  invoice: {
    select: {
      id: true, invoiceNo: true, total: true,
      allocations: { where: { reversedAt: null }, select: { amount: true } },
      creditNotes: { select: { total: true } },
    },
  },
  subscription: { select: { id: true, plan: { select: { name: true } } } },
} as const;
type BookingRow = Prisma.ServiceBookingGetPayload<{ include: typeof BOOKING_INCLUDE }>;

// SRV-04: how far ahead and how many upcoming bookings a member may make in the app.
const LIVE: ServiceBookingStatus[] = ['PENDING', 'CONFIRMED', 'COMPLETED', 'NO_SHOW'];
const OPEN: ServiceBookingStatus[] = ['PENDING', 'CONFIRMED'];

export interface BookingResponse {
  id: string;
  bookingNo: string;
  branchId: string;
  service: { id: string; name: string };
  member: { id: string; memberNo: number; fullName: string; phone: string | null } | null;
  lead: { id: string; fullName: string; phone: string } | null;
  specialist: { id: string; fullName: string | null } | null;
  date: string;
  start: string;
  end: string;
  startsAt: string;
  endsAt: string;
  status: ServiceBookingStatus;
  source: string;
  freeUnit: { subscriptionId: string; planName: string } | null;
  price: string;
  discount: string;
  total: string;
  paid: string;
  due: string;
  credited: string;
  currency: string;
  invoiceNo: string | null;
  note: string | null;
  cancelReason: string | null;
  createdAt: string;
}

export interface SlotResponse {
  start: string;
  end: string;
  startsAt: string;
  available: boolean;
  placesLeft: number;
  reason: 'PAST' | 'FULL' | 'SPECIALIST_BUSY' | 'SPECIALIST_AWAY' | null;
}

export interface MemberAppServiceResponse {
  id: string;
  name: string;
  description: string | null;
  image: string | null;
  category: { name: string; color: string } | null;
  sessionMinutes: number;
  price: string | null;
  currency: string;
  freeUnits: { subscriptionId: string; planName: string; remaining: number }[];
}

export interface BookingsReportResponse {
  from: string;
  to: string;
  currency: string;
  byStatus: Record<ServiceBookingStatus, number>;
  byService: { serviceId: string; name: string; bookings: number; completed: number; revenue: string }[];
  bySpecialist: { specialistId: string; name: string | null; completed: number }[];
  revenue: string;
  freeUnitsUsed: number;
  freezeSales: { count: number; days: number; total: string };
}

export interface AvailabilityResponse {
  date: string;
  open: boolean;
  closedReason: 'CLOSURE' | 'OUTSIDE_HOURS' | null;
  slots: SlotResponse[];
}

@Injectable()
export class BookingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    private readonly services: ServicesService,
    private readonly finance: FinanceService,
    private readonly invoices: InvoicesService,
    private readonly leads: LeadsService,
  ) {}

  // ---------- reading ----------

  private canReadAll(actor: StaffContext, branchId: string): boolean {
    return hasPermission(actor, 'service.booking.read', branchId);
  }

  private assertCanSee(actor: StaffContext, row: { branchId: string; specialistId: string | null }): void {
    if (!canAccessBranch(actor, row.branchId)) throw new NotFoundException('Booking not found');
    if (this.canReadAll(actor, row.branchId)) return;
    if (hasPermission(actor, 'service.booking.own', row.branchId) && row.specialistId === actor.userId) return;
    throw new NotFoundException('Booking not found');
  }

  private async branchOf(db: Prisma.TransactionClient | PrismaService, branchId: string) {
    const branch = await db.branch.findUnique({ where: { id: branchId }, select: { id: true, code: true, currency: true, timezone: true, isActive: true } });
    if (!branch?.isActive) throw new BadRequestException('Unknown or inactive branch');
    return branch;
  }

  private view(row: BookingRow, timeZone: string): BookingResponse {
    const start = localParts(row.startsAt, timeZone);
    const end = localParts(row.endsAt, timeZone);
    const paid = row.invoice ? row.invoice.allocations.reduce((s, a) => s.plus(a.amount), ZERO) : ZERO;
    const credited = row.invoice ? row.invoice.creditNotes.reduce((s, c) => s.plus(c.total), ZERO) : ZERO;
    const due = row.invoice ? Prisma.Decimal.max(row.invoice.total.minus(credited).minus(paid), ZERO) : ZERO;
    return {
      id: row.id,
      bookingNo: row.bookingNo,
      branchId: row.branchId,
      service: { id: row.service.id, name: row.service.name },
      member: row.member ? { id: row.member.id, memberNo: row.member.memberNo, fullName: row.member.fullName, phone: row.member.phone } : null,
      lead: row.lead ? { id: row.lead.id, fullName: row.lead.fullName, phone: row.lead.phone } : null,
      specialist: row.specialist ? { id: row.specialist.id, fullName: row.specialist.fullName } : null,
      date: start.date,
      start: clock(start.minute),
      end: clock(end.minute),
      startsAt: row.startsAt.toISOString(),
      endsAt: row.endsAt.toISOString(),
      status: row.status,
      source: row.source,
      freeUnit: row.subscription ? { subscriptionId: row.subscription.id, planName: row.subscription.plan.name } : null,
      price: fmt(row.price),
      discount: fmt(row.discount),
      total: fmt(row.total),
      paid: fmt(paid),
      due: fmt(due),
      credited: fmt(credited),
      currency: row.currency,
      invoiceNo: row.invoice?.invoiceNo ?? null,
      note: row.note,
      cancelReason: row.cancelReason,
      createdAt: row.createdAt.toISOString(),
    };
  }

  async list(actor: StaffContext, q: BookingsQueryDto): Promise<BookingResponse[]> {
    assertBranch(actor, q.branchId);
    const all = this.canReadAll(actor, q.branchId);
    if (!all && !hasPermission(actor, 'service.booking.own', q.branchId)) throw new ForbiddenException('You may not see bookings at this branch');
    const branch = await this.branchOf(this.prisma, q.branchId);
    const from = localTimeUtc(q.date, 0, branch.timezone);
    const to = localTimeUtc(q.date, 1440, branch.timezone);
    const rows = await this.prisma.serviceBooking.findMany({
      where: {
        branchId: q.branchId,
        startsAt: { gte: from, lt: to },
        ...(q.status ? { status: q.status } : {}),
        ...(q.serviceId ? { serviceId: q.serviceId } : {}),
        ...(all ? (q.specialistId ? { specialistId: q.specialistId } : {}) : { specialistId: actor.userId }),
      },
      include: BOOKING_INCLUDE,
      orderBy: [{ startsAt: 'asc' }, { bookingNo: 'asc' }],
      take: 500,
    });
    return rows.map((r) => this.view(r, branch.timezone));
  }

  async get(actor: StaffContext, id: string): Promise<BookingResponse> {
    const row = await this.prisma.serviceBooking.findUnique({ where: { id }, include: { ...BOOKING_INCLUDE, branch: { select: { timezone: true } } } });
    if (!row) throw new NotFoundException('Booking not found');
    this.assertCanSee(actor, row);
    return this.view(row, row.branch.timezone);
  }

  // A member's upcoming and recent bookings, for the member file.
  async forMember(actor: StaffContext, memberId: string, branchId: string): Promise<BookingResponse[]> {
    assertBranch(actor, branchId);
    if (!this.canReadAll(actor, branchId)) throw new ForbiddenException('You may not see bookings at this branch');
    const member = await this.prisma.member.findUnique({ where: { id: memberId }, select: { homeBranchId: true } });
    if (!member || !canAccessBranch(actor, member.homeBranchId)) throw new NotFoundException('Member not found');
    const rows = await this.prisma.serviceBooking.findMany({
      where: { memberId, ...(actor.branchScope.kind === 'all' ? {} : { branchId: { in: actor.branchScope.branchIds } }) },
      include: { ...BOOKING_INCLUDE, branch: { select: { timezone: true } } },
      orderBy: { startsAt: 'desc' },
      take: 30,
    });
    return rows.map((r) => this.view(r, r.branch.timezone));
  }

  // Staff who may be chosen for a service at a branch: its listed specialists, or, when none are listed, every active
  // staff member working at the branch (or at all branches).
  async specialists(actor: StaffContext, serviceId: string, branchId: string): Promise<{ id: string; fullName: string | null }[]> {
    assertBranch(actor, branchId);
    return this.specialistsOf(this.prisma, serviceId, branchId);
  }

  private async specialistsOf(db: Prisma.TransactionClient | PrismaService, serviceId: string, branchId: string) {
    const listed = await db.serviceSpecialist.findMany({ where: { serviceId }, select: { userId: true } });
    const users = await db.user.findMany({
      where: {
        status: 'ACTIVE',
        staffAssignments: { some: { role: { not: 'KIOSK' }, OR: [{ branchId }, { branchId: null }] } },
        ...(listed.length ? { id: { in: listed.map((l) => l.userId) } } : {}),
      },
      select: { id: true, fullName: true },
      orderBy: { fullName: 'asc' },
      take: 200,
    });
    return users;
  }

  // Owner or branch manager (service.manage): who performs a service. Empty means anyone at the branch.
  async setSpecialists(actor: StaffContext, serviceId: string, userIds: string[]): Promise<{ serviceId: string; userIds: string[] }> {
    const service = await this.prisma.service.findUnique({ where: { id: serviceId }, select: { branchId: true } });
    if (!service) throw new NotFoundException('Service not found');
    if (service.branchId) assertBranch(actor, service.branchId);
    else if (!actor.roles.includes('OWNER')) throw new ForbiddenException('Specialists of a service for every branch are set by the owner');
    const unique = [...new Set(userIds)];
    return this.prisma.$transaction(async (tx) => {
      await this.services.assertEnabled(tx);
      if (unique.length) {
        const found = await tx.user.count({ where: { id: { in: unique }, status: 'ACTIVE', staffAssignments: { some: {} } } });
        if (found !== unique.length) throw new BadRequestException('Every specialist must be an active staff member');
      }
      await tx.serviceSpecialist.deleteMany({ where: { serviceId } });
      if (unique.length) await tx.serviceSpecialist.createMany({ data: unique.map((userId) => ({ serviceId, userId })) });
      await this.audit.record({ action: 'SERVICE_SPECIALISTS_SET', entity: 'service', entityId: serviceId, branchId: service.branchId, data: { userIds: unique } }, tx);
      return { serviceId, userIds: unique };
    });
  }

  // For the editor: who is linked now, and the active staff who could be (at the service's branch, or anywhere for a
  // service of every branch).
  async getSpecialists(actor: StaffContext, serviceId: string): Promise<{ serviceId: string; userIds: string[]; candidates: { id: string; fullName: string | null }[] }> {
    const service = await this.prisma.service.findUnique({ where: { id: serviceId }, select: { branchId: true } });
    if (!service || (service.branchId && !canAccessBranch(actor, service.branchId))) throw new NotFoundException('Service not found');
    const [rows, candidates] = await Promise.all([
      this.prisma.serviceSpecialist.findMany({ where: { serviceId }, select: { userId: true } }),
      this.prisma.user.findMany({
        where: {
          status: 'ACTIVE',
          staffAssignments: { some: { role: { not: 'KIOSK' }, ...(service.branchId ? { OR: [{ branchId: service.branchId }, { branchId: null }] } : {}) } },
        },
        select: { id: true, fullName: true },
        orderBy: { fullName: 'asc' },
        take: 300,
      }),
    ]);
    return { serviceId, userIds: rows.map((r) => r.userId), candidates };
  }

  // ---------- availability ----------

  private async loadService(db: Prisma.TransactionClient | PrismaService, serviceId: string, branchId: string) {
    const service = await db.service.findUnique({ where: { id: serviceId }, include: { branchPrices: true } });
    if (!service || (service.branchId !== null && service.branchId !== branchId)) throw new NotFoundException('Service not found at this branch');
    if (!service.isActive) throw new ConflictException('This service is turned off');
    if (service.kind !== 'SESSION' || !service.bookable) throw new ConflictException('This service is not taken by appointment');
    return service;
  }

  private async computeSlots(
    db: Prisma.TransactionClient | PrismaService,
    input: {
      branch: { id: string; timezone: string };
      service: { id: string; slotIntervalMinutes: number; sessionMinutes: number | null; bufferMinutes: number; capacity: number };
      date: string;
      specialistId?: string | null;
      ignoreBookingId?: string;
    },
  ): Promise<AvailabilityResponse> {
    const { branch, service, date } = input;
    const [hours, closures] = await Promise.all([
      db.branchOpeningHours.findMany({ where: { branchId: branch.id }, select: { weekday: true, openMinute: true, closeMinute: true } }),
      db.branchClosure.findMany({ where: { branchId: branch.id, startsOn: { lte: new Date(`${date}T00:00:00Z`) }, endsOn: { gte: new Date(`${date}T00:00:00Z`) } }, select: { id: true } }),
    ]);
    const weekday = weekdayOf(date);
    if (closures.length) return { date, open: false, closedReason: 'CLOSURE', slots: [] };
    const windows: OpeningInterval[] = hours.length ? hours.filter((h) => h.weekday === weekday) : [{ weekday, openMinute: 0, closeMinute: 1440 }];
    if (!windows.length) return { date, open: false, closedReason: 'OUTSIDE_HOURS', slots: [] };
    const session = service.sessionMinutes ?? service.slotIntervalMinutes;
    const dayStart = localTimeUtc(date, 0, branch.timezone);
    const dayEnd = localTimeUtc(date, 1440 + 240, branch.timezone);
    const taken = await db.serviceBooking.findMany({
      where: {
        status: { in: LIVE },
        startsAt: { lt: dayEnd },
        blockedUntil: { gt: dayStart },
        ...(input.ignoreBookingId ? { id: { not: input.ignoreBookingId } } : {}),
        OR: [{ serviceId: service.id, branchId: branch.id }, ...(input.specialistId ? [{ specialistId: input.specialistId }] : [])],
      },
      select: { serviceId: true, branchId: true, specialistId: true, startsAt: true, blockedUntil: true },
    });
    // TRN-FILE-01: a planned training session keeps the trainer busy, in any branch.
    const training = input.specialistId
      ? await db.trainerAppointment.findMany({
          where: { trainerId: input.specialistId, status: { in: ['PLANNED', 'DONE'] }, startsAt: { lt: dayEnd }, endsAt: { gt: dayStart } },
          select: { startsAt: true, endsAt: true },
        })
      : [];
    // SRV-03: a specialist on approved leave that day takes no bookings.
    const away = input.specialistId ? await db.leaveRequest.count({
      where: {
        status: 'APPROVED', employeeProfile: { userId: input.specialistId },
        startsOn: { lte: new Date(`${date}T00:00:00Z`) }, endsOn: { gte: new Date(`${date}T00:00:00Z`) },
      },
    }) > 0 : false;
    const now = Date.now();
    const slots: SlotResponse[] = [];
    for (const w of windows.sort((a, b) => a.openMinute - b.openMinute)) {
      for (const s of slotStarts(w.openMinute, w.closeMinute, service.slotIntervalMinutes, session)) {
        const startsAt = localTimeUtc(date, s.start, branch.timezone);
        const endsAt = localTimeUtc(date, s.end, branch.timezone);
        const blockedUntil = new Date(endsAt.getTime() + service.bufferMinutes * 60_000);
        const same = taken.filter((t) => t.serviceId === service.id && t.branchId === branch.id && overlaps(startsAt, blockedUntil, t.startsAt, t.blockedUntil)).length;
        const placesLeft = Math.max(service.capacity - same, 0);
        const busy = input.specialistId ? taken.some((t) => t.specialistId === input.specialistId && overlaps(startsAt, blockedUntil, t.startsAt, t.blockedUntil)) || training.some((t) => overlaps(startsAt, blockedUntil, t.startsAt, t.endsAt)) : false;
        const reason = startsAt.getTime() < now ? 'PAST' : placesLeft === 0 ? 'FULL' : away ? 'SPECIALIST_AWAY' : busy ? 'SPECIALIST_BUSY' : null;
        slots.push({ start: clock(s.start), end: clock(s.end), startsAt: startsAt.toISOString(), available: reason === null, placesLeft, reason });
      }
    }
    return { date, open: true, closedReason: null, slots };
  }

  async availability(actor: StaffContext, q: AvailabilityQueryDto): Promise<AvailabilityResponse> {
    assertBranch(actor, q.branchId);
    const branch = await this.branchOf(this.prisma, q.branchId);
    const service = await this.loadService(this.prisma, q.serviceId, q.branchId);
    return this.computeSlots(this.prisma, { branch, service, date: q.date, specialistId: q.specialistId ?? null });
  }

  // ---------- making a booking ----------

  private async nextBookingNo(tx: Prisma.TransactionClient, branchId: string, branchCode: string): Promise<string> {
    const rows = await tx.$queryRaw<{ n: number }[]>`
      INSERT INTO "branch_counters" ("branch_id", "kind", "next")
      VALUES (${branchId}::uuid, 'service_booking', 2)
      ON CONFLICT ("branch_id", "kind") DO UPDATE SET "next" = "branch_counters"."next" + 1
      RETURNING "next" - 1 AS n`;
    return `BK-${branchCode}-${String(rows[0].n).padStart(6, '0')}`;
  }

  private async lockBranch(tx: Prisma.TransactionClient, branchId: string): Promise<void> {
    await tx.$queryRaw`SELECT 1 AS "locked" FROM (SELECT pg_advisory_xact_lock(hashtextextended(${`service-booking:${branchId}`}, 0))) AS "booking_lock"`;
  }

  private async lockMember(tx: Prisma.TransactionClient, memberId: string): Promise<void> {
    await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "members" WHERE "id" = CAST(${memberId} AS uuid) FOR UPDATE`);
  }

  private paymentsTotal(payments: BookingPaymentDto[] | undefined): Prisma.Decimal {
    return (payments ?? []).reduce((sum, p) => sum.plus(toMoney(p.amount)), ZERO);
  }

  private async takePayments(
    tx: Prisma.TransactionClient,
    actor: StaffContext,
    booking: { id: string; bookingNo: string; memberId: string | null },
    branch: { id: string; code: string; currency: string },
    invoiceId: string,
    payments: BookingPaymentDto[],
  ): Promise<void> {
    for (const p of payments) {
      const amount = toMoney(p.amount);
      if (!amount.greaterThan(0)) throw new BadRequestException('Each payment needs an amount');
      await this.finance.recordBookingPayment(tx, actor, {
        bookingId: booking.id, bookingNo: booking.bookingNo, branch, memberId: booking.memberId, invoiceId,
        amount, method: p.method, reference: p.reference,
      });
    }
  }

  async create(actor: StaffContext, dto: CreateBookingDto): Promise<BookingResponse> {
    assertBranch(actor, dto.branchId);
    if (Boolean(dto.memberId) === Boolean(dto.walkIn)) throw new BadRequestException('Choose a member or enter a walk-in, not both');
    if (dto.subscriptionId && !dto.memberId) throw new BadRequestException('A free unit is a member\'s');
    const [hh, mm] = dto.start.split(':').map(Number);
    const startMinute = hh * 60 + mm;
    return this.prisma.$transaction(async (tx) => {
      const layout = await this.services.assertEnabled(tx);
      const note = dto.note?.trim() || null;
      if (layout.fields.bookingNote === 'HIDDEN' && note) throw new BadRequestException('Booking notes are turned off');
      if (layout.fields.bookingNote === 'REQUIRED' && !note) throw new BadRequestException('A note is required for a booking');
      if (layout.fields.bookingSpecialist === 'HIDDEN' && dto.specialistId) throw new BadRequestException('Choosing a specialist is turned off');
      if (layout.fields.bookingSpecialist === 'REQUIRED' && !dto.specialistId) throw new BadRequestException('Choose a specialist');
      if (layout.buttons.bookingWalkIn === 'HIDDEN' && dto.walkIn) throw new BadRequestException('Walk-in bookings are turned off');
      if (layout.buttons.bookingFreeUnit === 'HIDDEN' && dto.subscriptionId) throw new BadRequestException('Free units from packages are turned off on bookings');
      if (layout.buttons.bookingDiscount === 'HIDDEN' && dto.discount && toMoney(dto.discount).greaterThan(0)) throw new BadRequestException('Discounts on bookings are turned off');
      if (layout.buttons.bookingSplitPayment === 'HIDDEN' && (dto.payments?.length ?? 0) > 1) throw new BadRequestException('Split payments are turned off');

      await this.lockBranch(tx, dto.branchId);
      const branch = await this.branchOf(tx, dto.branchId);
      // SUB-INST-02: with the booking block on, a member whose instalment is late by its days waits to book until it
      // is paid, unless the staff member may override it.
      const blocked = dto.memberId ? await bookingBlockProblem(tx, dto.memberId, todayIn(branch.timezone)) : null;
      if (blocked && !hasPermission(actor, 'subscription.instalment.override', dto.branchId)) throw new ConflictException(blocked);
      const service = await this.loadService(tx, dto.serviceId, dto.branchId);

      // The slot must be one the service offers that day, still free.
      const day = await this.computeSlots(tx, { branch, service, date: dto.date, specialistId: dto.specialistId ?? null });
      if (!day.open) throw new ConflictException(`${day.closedReason}: the branch is closed on that day`);
      const slot = day.slots.find((s) => s.start === clock(startMinute));
      if (!slot) throw new BadRequestException('That time is not one of the service\'s appointment times');
      if (!slot.available) throw new ConflictException(`${slot.reason}: that time cannot be booked`);
      const startsAt = new Date(slot.startsAt);
      const endsAt = localTimeUtc(dto.date, startMinute + (service.sessionMinutes ?? service.slotIntervalMinutes), branch.timezone);
      const blockedUntil = new Date(endsAt.getTime() + service.bufferMinutes * 60_000);

      if (dto.specialistId) {
        const allowed = await this.specialistsOf(tx, service.id, branch.id);
        if (!allowed.some((u) => u.id === dto.specialistId)) throw new BadRequestException('That staff member does not perform this service here');
      }

      // Who: a member in scope, or a walk-in recorded as a lead.
      let memberId: string | null = null;
      let leadId: string | null = null;
      if (dto.memberId) {
        const member = await tx.member.findUnique({ where: { id: dto.memberId }, select: { id: true, homeBranchId: true, gender: true, status: true } });
        if (!member || !canAccessBranch(actor, member.homeBranchId)) throw new NotFoundException('Member not found');
        if (service.eligibleGender && member.gender && member.gender !== service.eligibleGender) throw new ConflictException('GENDER: this service is not offered to this member');
        memberId = member.id;
        await this.lockMember(tx, member.id);
      } else if (dto.walkIn) {
        const lead = await this.leads.findOrCreateWalkIn(tx, actor, { branchId: branch.id, fullName: dto.walkIn.fullName, phone: dto.walkIn.phone });
        leadId = lead.id;
      }

      // Money: a free unit, or the price at this branch less a discount.
      const at = servicePriceAt(service, branch);
      let price: Prisma.Decimal;
      let discount = ZERO;
      let subscriptionId: string | null = null;
      if (dto.subscriptionId) {
        const sub = await tx.subscription.findUnique({ where: { id: dto.subscriptionId } });
        if (!sub || sub.memberId !== memberId) throw new BadRequestException('That subscription is not the member\'s');
        const decision = evaluateServiceUse(sub, { today: dto.date, branchId: branch.id });
        if (!decision.granted) throw new ConflictException(`${decision.reason}: the subscription cannot use services on that day`);
        const held = await tx.$executeRaw`
          UPDATE "subscription_service_balances" SET "reserved" = "reserved" + 1
          WHERE "subscription_id" = ${sub.id}::uuid AND "service_id" = ${service.id}::uuid AND "used" + "reserved" < "total"`;
        if (held === 0) throw new ConflictException('NO_UNITS_LEFT: the package has no free unit of this service left');
        subscriptionId = sub.id;
        price = at?.price ?? ZERO;
        discount = price;
      } else {
        if (!at) throw new ConflictException('NO_PRICE: this service has no price in this branch\'s currency');
        price = at.price;
        if (dto.discount) {
          discount = toMoney(dto.discount);
          if (discount.greaterThan(price)) throw new BadRequestException('The discount is more than the price');
          if (discount.greaterThan(0) && !hasPermission(actor, 'discount.apply', branch.id)) throw new ForbiddenException('You may not give discounts');
        }
      }
      const total = price.minus(discount);
      const paying = this.paymentsTotal(dto.payments);
      if (subscriptionId && (dto.payments?.length ?? 0) > 0) throw new BadRequestException('A free unit needs no payment');
      if (layout.rules.paymentAtBooking && total.greaterThan(0) && !paying.equals(total)) throw new BadRequestException('Payment is taken when booking: pay the whole amount');
      if (paying.greaterThan(0) && !paying.equals(total)) throw new BadRequestException('The payments must add up to the whole amount');

      const bookingNo = await this.nextBookingNo(tx, branch.id, branch.code);
      const booking = await tx.serviceBooking.create({
        data: {
          bookingNo, branchId: branch.id, serviceId: service.id, memberId, leadId, specialistId: dto.specialistId ?? null,
          startsAt, endsAt, blockedUntil, status: 'CONFIRMED', source: 'RECEPTION', subscriptionId,
          price, discount, total, currency: branch.currency, note,
          confirmedAt: new Date(), confirmedById: actor.userId, createdById: actor.userId,
        },
      });
      let invoiceId: string | null = null;
      if (total.greaterThan(0)) {
        const invoice = await this.invoices.issueServiceBookingInvoice(tx, {
          bookingId: booking.id, branchId: branch.id, branchCode: branch.code, memberId, currency: branch.currency,
          issueDate: todayIn(branch.timezone), description: `${service.name} ${dto.date} ${dto.start}`,
          price, discount, total, createdById: actor.userId,
        });
        invoiceId = invoice.id;
        if (dto.payments?.length) await this.takePayments(tx, actor, { id: booking.id, bookingNo, memberId }, branch, invoice.id, dto.payments);
      }
      await this.audit.record({
        action: 'SERVICE_BOOKING_CREATED', entity: 'service_booking', entityId: booking.id, branchId: branch.id,
        data: { bookingNo, serviceId: service.id, memberId, leadId, specialistId: booking.specialistId, startsAt: startsAt.toISOString(), freeUnit: Boolean(subscriptionId), total: fmt(total), invoiceId },
      }, tx);
      await this.outbox.append(tx, {
        eventType: 'services.booking.created', aggregateType: 'service_booking', aggregateId: booking.id, branchId: branch.id,
        payload: { bookingId: booking.id, bookingNo, branchId: branch.id, serviceId: service.id, memberId, leadId, specialistId: booking.specialistId, startsAt: startsAt.toISOString() },
      });
      // SRV-03: a confirmed booking (WhatsApp confirmation, when the owner turns it on).
      await this.outbox.append(tx, {
        eventType: 'services.booking.confirmed', aggregateType: 'service_booking', aggregateId: booking.id, branchId: branch.id,
        payload: { bookingId: booking.id, bookingNo, memberId, leadId, serviceId: service.id },
      });
      const row = await tx.serviceBooking.findUniqueOrThrow({ where: { id: booking.id }, include: BOOKING_INCLUDE });
      return this.view(row, branch.timezone);
    });
  }

  // ---------- after booking ----------

  private async lockBooking(tx: Prisma.TransactionClient, id: string) {
    await tx.$queryRaw`SELECT 1 FROM "service_bookings" WHERE "id" = ${id}::uuid FOR UPDATE`;
    const row = await tx.serviceBooking.findUnique({ where: { id }, include: { ...BOOKING_INCLUDE, branch: { select: { id: true, code: true, currency: true, timezone: true } } } });
    if (!row) throw new NotFoundException('Booking not found');
    return row;
  }

  private dueOf(row: BookingRow): Prisma.Decimal {
    if (!row.invoice) return ZERO;
    const paid = row.invoice.allocations.reduce((s, a) => s.plus(a.amount), ZERO);
    const credited = row.invoice.creditNotes.reduce((s, c) => s.plus(c.total), ZERO);
    return Prisma.Decimal.max(row.invoice.total.minus(credited).minus(paid), ZERO);
  }

  private async finish(tx: Prisma.TransactionClient, id: string, timeZone: string): Promise<BookingResponse> {
    const row = await tx.serviceBooking.findUniqueOrThrow({ where: { id }, include: BOOKING_INCLUDE });
    return this.view(row, timeZone);
  }

  // Decision 5: a booking made in the member app waits for reception.
  // SRV-04: an app booking gets its invoice here; with the pay-when-booking rule on, the payment comes with it.
  async confirm(actor: StaffContext, id: string, dto: ConfirmBookingDto = {}): Promise<BookingResponse> {
    return this.prisma.$transaction(async (tx) => {
      const layout = await this.services.assertEnabled(tx);
      if (layout.buttons.bookingSplitPayment === 'HIDDEN' && (dto.payments?.length ?? 0) > 1) throw new BadRequestException('Split payments are turned off');
      const row = await this.lockBooking(tx, id);
      assertBranch(actor, row.branchId);
      if (row.status !== 'PENDING') throw new ConflictException('Only a booking waiting for confirmation can be confirmed');
      const paying = this.paymentsTotal(dto.payments);
      if ((dto.payments?.length ?? 0) > 0 && !row.total.greaterThan(0)) throw new BadRequestException('This booking costs nothing');
      if (layout.rules.paymentAtBooking && row.total.greaterThan(0) && !paying.equals(row.total)) throw new BadRequestException('Payment is taken when booking: pay the whole amount');
      if (paying.greaterThan(0) && !paying.equals(row.total)) throw new BadRequestException('The payments must add up to the whole amount');
      if (row.total.greaterThan(0) && !row.invoice) {
        const service = await tx.service.findUniqueOrThrow({ where: { id: row.serviceId }, select: { name: true } });
        const when = localParts(row.startsAt, row.branch.timezone);
        const invoice = await this.invoices.issueServiceBookingInvoice(tx, {
          bookingId: row.id, branchId: row.branchId, branchCode: row.branch.code, memberId: row.memberId, currency: row.currency,
          issueDate: todayIn(row.branch.timezone), description: `${service.name} ${when.date} ${clock(when.minute)}`,
          price: row.price, discount: row.discount, total: row.total, createdById: actor.userId,
        });
        if (dto.payments?.length) await this.takePayments(tx, actor, { id: row.id, bookingNo: row.bookingNo, memberId: row.memberId }, row.branch, invoice.id, dto.payments);
      } else if (paying.greaterThan(0)) {
        throw new BadRequestException('Take the payment with Pay');
      }
      await tx.serviceBooking.update({ where: { id }, data: { status: 'CONFIRMED', confirmedAt: new Date(), confirmedById: actor.userId } });
      await this.audit.record({ action: 'SERVICE_BOOKING_CONFIRMED', entity: 'service_booking', entityId: id, branchId: row.branchId, data: { bookingNo: row.bookingNo } }, tx);
      await this.outbox.append(tx, {
        eventType: 'services.booking.confirmed', aggregateType: 'service_booking', aggregateId: id, branchId: row.branchId,
        payload: { bookingId: id, bookingNo: row.bookingNo, memberId: row.memberId, leadId: row.leadId, serviceId: row.serviceId },
      });
      return this.finish(tx, id, row.branch.timezone);
    });
  }

  // Decision 1: pay what is left (at arrival, or any time before completion).
  async pay(actor: StaffContext, id: string, dto: PayBookingDto): Promise<BookingResponse> {
    return this.prisma.$transaction(async (tx) => {
      const layout = await this.services.assertEnabled(tx);
      if (layout.buttons.bookingSplitPayment === 'HIDDEN' && dto.payments.length > 1) throw new BadRequestException('Split payments are turned off');
      const row = await this.lockBooking(tx, id);
      assertBranch(actor, row.branchId);
      if (!OPEN.includes(row.status) && row.status !== 'COMPLETED') throw new ConflictException('This booking cannot be paid');
      if (!row.invoice) throw new ConflictException('This booking costs nothing');
      const due = this.dueOf(row);
      if (!due.greaterThan(0)) throw new ConflictException('This booking is already paid');
      const paying = this.paymentsTotal(dto.payments);
      if (!paying.equals(due)) throw new BadRequestException(`The payments must add up to what is left (${fmt(due)})`);
      await this.takePayments(tx, actor, { id: row.id, bookingNo: row.bookingNo, memberId: row.memberId }, row.branch, row.invoice.id, dto.payments);
      return this.finish(tx, id, row.branch.timezone);
    });
  }

  // The customer came (or did not). A free unit is used either way (decision 2); an unpaid booking must be paid first
  // when the customer came; an unpaid no-show is credited, so the customer owes nothing.
  async complete(actor: StaffContext, id: string, dto: CompleteBookingDto): Promise<BookingResponse> {
    return this.prisma.$transaction(async (tx) => {
      const row = await this.lockBooking(tx, id);
      if (!canAccessBranch(actor, row.branchId)) throw new NotFoundException('Booking not found');
      const own = hasPermission(actor, 'service.booking.own', row.branchId) && row.specialistId === actor.userId;
      if (!hasPermission(actor, 'service.booking.complete', row.branchId) && !own) throw new ForbiddenException('You may not complete this booking');
      if (row.status !== 'CONFIRMED') throw new ConflictException('Only a confirmed booking can be completed');
      const today = todayIn(row.branch.timezone);
      if (localParts(row.startsAt, row.branch.timezone).date > today) throw new ConflictException('This booking is on a later day');
      const noShow = dto.noShow === true;
      const due = this.dueOf(row);
      if (!noShow && due.greaterThan(0)) throw new ConflictException(`UNPAID: take the payment first (${fmt(due)} left)`);
      if (noShow && row.invoice && due.greaterThan(0)) {
        await this.invoices.creditServiceBookingInvoice(tx, { invoiceId: row.invoice.id, reason: `no-show ${row.bookingNo}`, createdById: actor.userId });
      }
      if (row.subscriptionId && row.memberId) {
        await this.lockMember(tx, row.memberId);
        const used = await tx.$executeRaw`
          UPDATE "subscription_service_balances" SET "reserved" = "reserved" - 1, "used" = "used" + 1
          WHERE "subscription_id" = ${row.subscriptionId}::uuid AND "service_id" = ${row.serviceId}::uuid AND "reserved" > 0`;
        if (used === 0) throw new ConflictException('The held unit was not found on the balance');
        await tx.serviceUse.create({
          data: { subscriptionId: row.subscriptionId, serviceId: row.serviceId, branchId: row.branchId, recordedById: actor.userId, note: `${noShow ? 'no-show' : 'booking'} ${row.bookingNo}`, bookingId: row.id },
        });
      }
      await tx.serviceBooking.update({ where: { id }, data: { status: noShow ? 'NO_SHOW' : 'COMPLETED', completedAt: new Date(), completedById: actor.userId } });
      await this.audit.record({ action: noShow ? 'SERVICE_BOOKING_NO_SHOW' : 'SERVICE_BOOKING_COMPLETED', entity: 'service_booking', entityId: id, branchId: row.branchId, data: { bookingNo: row.bookingNo, freeUnit: Boolean(row.subscriptionId) } }, tx);
      await this.outbox.append(tx, {
        eventType: noShow ? 'services.booking.no_show' : 'services.booking.completed', aggregateType: 'service_booking', aggregateId: id, branchId: row.branchId,
        payload: { bookingId: id, bookingNo: row.bookingNo, memberId: row.memberId, leadId: row.leadId, serviceId: row.serviceId },
      });
      return this.finish(tx, id, row.branch.timezone);
    });
  }

  // Unpaid: reception (service.booking.manage). Paid: the manager (service.booking.refund, decision 3) — a credit note,
  // then the money back for a walk-in, or for a member when asked; otherwise it stays on the member's balance.
  async cancel(actor: StaffContext, id: string, dto: CancelBookingDto): Promise<BookingResponse> {
    return this.prisma.$transaction(async (tx) => {
      const row = await this.lockBooking(tx, id);
      if (!canAccessBranch(actor, row.branchId)) throw new NotFoundException('Booking not found');
      if (!OPEN.includes(row.status)) throw new ConflictException('Only an upcoming booking can be cancelled');
      const paid = row.invoice ? row.invoice.allocations.reduce((s, a) => s.plus(a.amount), ZERO) : ZERO;
      if (paid.greaterThan(0) && !hasPermission(actor, 'service.booking.refund', row.branchId)) {
        throw new ForbiddenException('A paid booking is cancelled by a manager');
      }
      if (!paid.greaterThan(0) && !hasPermission(actor, 'service.booking.manage', row.branchId)) throw new ForbiddenException('You may not cancel bookings');
      if (row.invoice) {
        await this.invoices.creditServiceBookingInvoice(tx, { invoiceId: row.invoice.id, reason: `cancelled ${row.bookingNo}: ${dto.reason}`, createdById: actor.userId });
        const giveBack = row.memberId === null || dto.refund === true;
        if (paid.greaterThan(0) && giveBack) {
          const payments = await tx.payment.findMany({ where: { serviceBookingId: row.id, kind: 'PAYMENT' }, select: { id: true }, orderBy: { paidAt: 'asc' } });
          for (const p of payments) await this.finance.refundBookingPayment(tx, actor, { paymentId: p.id, reason: `cancelled ${row.bookingNo}` });
        }
      }
      if (row.subscriptionId) {
        await tx.$executeRaw`
          UPDATE "subscription_service_balances" SET "reserved" = "reserved" - 1
          WHERE "subscription_id" = ${row.subscriptionId}::uuid AND "service_id" = ${row.serviceId}::uuid AND "reserved" > 0`;
      }
      await tx.serviceBooking.update({ where: { id }, data: { status: 'CANCELLED', cancelledAt: new Date(), cancelledById: actor.userId, cancelReason: dto.reason } });
      await this.audit.record({ action: 'SERVICE_BOOKING_CANCELLED', entity: 'service_booking', entityId: id, branchId: row.branchId, data: { bookingNo: row.bookingNo, reason: dto.reason, paid: fmt(paid), refunded: paid.greaterThan(0) && (row.memberId === null || dto.refund === true) } }, tx);
      await this.outbox.append(tx, {
        eventType: 'services.booking.cancelled', aggregateType: 'service_booking', aggregateId: id, branchId: row.branchId,
        payload: { bookingId: id, bookingNo: row.bookingNo, memberId: row.memberId, leadId: row.leadId, serviceId: row.serviceId },
      });
      return this.finish(tx, id, row.branch.timezone);
    });
  }

  // ---------- SRV-04: the member app ----------
  // Members book the services the owner shows in the app, at their home branch, up to layout.limits.memberAppDaysAhead
  // days ahead and with at most layout.limits.memberAppOpenLimit upcoming app bookings at a time (Settings, SET-SRV-LIMITS-03). The booking waits for reception (decision 5); no
  // invoice is issued until reception confirms it. A free unit from the member's package is held at once, as at the
  // desk. The Settings rules for the booking form (specialist, note, free unit) apply in the app as well.

  private async appContext(db: Prisma.TransactionClient | PrismaService, memberId: string) {
    const layout = await this.services.assertEnabled(db);
    if (!layout.rules.memberAppBooking) throw new ConflictException('APP_BOOKING_OFF: booking in the app is turned off');
    const member = await db.member.findUnique({ where: { id: memberId }, select: { id: true, homeBranchId: true, gender: true, status: true } });
    if (!member) throw new NotFoundException('Member not found');
    if (member.status !== 'ACTIVE') throw new ForbiddenException('Your membership cannot book services now; please contact the club');
    const branch = await this.branchOf(db, member.homeBranchId);
    return { layout, member, branch };
  }

  private assertAppDate(date: string, timeZone: string, daysAhead: number): void {
    const today = todayIn(timeZone);
    const last = new Date(Date.parse(`${today}T00:00:00Z`) + daysAhead * 86_400_000).toISOString().slice(0, 10);
    if (date < today || date > last) throw new BadRequestException(`Choose a day from today to ${daysAhead} days ahead`);
  }

  private async appService(db: Prisma.TransactionClient | PrismaService, serviceId: string, branchId: string) {
    const service = await this.loadService(db, serviceId, branchId).catch(() => null);
    if (!service || !service.showInApp) throw new NotFoundException('Service not found');
    return service;
  }

  async memberServices(memberId: string): Promise<MemberAppServiceResponse[]> {
    const { branch } = await this.appContext(this.prisma, memberId);
    const today = todayIn(branch.timezone);
    const services = await this.prisma.service.findMany({
      where: { isActive: true, showInApp: true, kind: 'SESSION', bookable: true, OR: [{ branchId: null }, { branchId: branch.id }] },
      include: { branchPrices: true, category: { select: { name: true, color: true } } },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
    const balances = await this.prisma.subscriptionServiceBalance.findMany({
      where: {
        serviceId: { in: services.map((s) => s.id) },
        subscription: { memberId, status: { in: ['ACTIVE', 'FROZEN'] }, endDate: { gte: new Date(`${today}T00:00:00Z`) } },
      },
      include: { subscription: { select: { id: true, plan: { select: { name: true } } } } },
    });
    return services.flatMap((s) => {
      const at = servicePriceAt(s, branch);
      const free = balances
        .filter((b) => b.serviceId === s.id && b.total - b.used - b.reserved > 0)
        .map((b) => ({ subscriptionId: b.subscriptionId, planName: b.subscription.plan.name, remaining: b.total - b.used - b.reserved }));
      if (!at && free.length === 0) return [];
      return [{
        id: s.id, name: s.name, description: s.description, image: s.image, category: s.category,
        sessionMinutes: s.sessionMinutes ?? s.slotIntervalMinutes, price: at ? fmt(at.price) : null, currency: at?.currency ?? branch.currency,
        freeUnits: free,
      }];
    });
  }

  async memberSpecialists(memberId: string, serviceId: string): Promise<{ id: string; fullName: string | null }[]> {
    const { layout, branch } = await this.appContext(this.prisma, memberId);
    const service = await this.appService(this.prisma, serviceId, branch.id);
    if (layout.fields.bookingSpecialist === 'HIDDEN') return [];
    return this.specialistsOf(this.prisma, service.id, branch.id);
  }

  async memberAvailability(memberId: string, serviceId: string, q: MemberAvailabilityQueryDto): Promise<AvailabilityResponse> {
    const { layout, branch } = await this.appContext(this.prisma, memberId);
    this.assertAppDate(q.date, branch.timezone, layout.limits.memberAppDaysAhead);
    const service = await this.appService(this.prisma, serviceId, branch.id);
    if (q.specialistId) {
      if (layout.fields.bookingSpecialist === 'HIDDEN') throw new BadRequestException('Choosing a specialist is turned off');
      const allowed = await this.specialistsOf(this.prisma, service.id, branch.id);
      if (!allowed.some((u) => u.id === q.specialistId)) throw new BadRequestException('That specialist does not give this service');
    }
    return this.computeSlots(this.prisma, { branch, service, date: q.date, specialistId: q.specialistId ?? null });
  }

  async memberCreate(memberId: string, dto: MemberBookingDto): Promise<BookingResponse> {
    const [hh, mm] = dto.start.split(':').map(Number);
    const startMinute = hh * 60 + mm;
    return this.prisma.$transaction(async (tx) => {
      const { layout, member, branch } = await this.appContext(tx, memberId);
      const note = dto.note?.trim() || null;
      if (layout.fields.bookingNote === 'HIDDEN' && note) throw new BadRequestException('Booking notes are turned off');
      if (layout.fields.bookingNote === 'REQUIRED' && !note) throw new BadRequestException('A note is required for a booking');
      if (layout.fields.bookingSpecialist === 'HIDDEN' && dto.specialistId) throw new BadRequestException('Choosing a specialist is turned off');
      if (layout.fields.bookingSpecialist === 'REQUIRED' && !dto.specialistId) throw new BadRequestException('Choose a specialist');
      if (layout.buttons.bookingFreeUnit === 'HIDDEN' && dto.subscriptionId) throw new BadRequestException('Free units from packages are turned off on bookings');
      this.assertAppDate(dto.date, branch.timezone, layout.limits.memberAppDaysAhead);

      await this.lockBranch(tx, branch.id);
      await this.lockMember(tx, member.id);
      const blocked = await bookingBlockProblem(tx, member.id, todayIn(branch.timezone));
      if (blocked) throw new ConflictException(blocked);
      const service = await this.appService(tx, dto.serviceId, branch.id);
      if (service.eligibleGender && member.gender && member.gender !== service.eligibleGender) throw new ConflictException('GENDER: this service is not offered to you');
      const open = await tx.serviceBooking.count({ where: { memberId: member.id, source: 'MEMBER_APP', status: { in: OPEN }, startsAt: { gt: new Date() } } });
      const limit = layout.limits.memberAppOpenLimit;
      if (open >= limit) throw new ConflictException(`TOO_MANY_BOOKINGS: you already have ${limit} upcoming bookings`);

      const day = await this.computeSlots(tx, { branch, service, date: dto.date, specialistId: dto.specialistId ?? null });
      if (!day.open) throw new ConflictException(`${day.closedReason}: the club is closed on that day`);
      const slot = day.slots.find((s) => s.start === clock(startMinute));
      if (!slot) throw new BadRequestException('That time is not one of the service\'s appointment times');
      if (!slot.available) throw new ConflictException(`${slot.reason}: that time cannot be booked`);
      if (dto.specialistId) {
        const allowed = await this.specialistsOf(tx, service.id, branch.id);
        if (!allowed.some((u) => u.id === dto.specialistId)) throw new BadRequestException('That specialist does not give this service');
      }
      const startsAt = new Date(slot.startsAt);
      const endsAt = localTimeUtc(dto.date, startMinute + (service.sessionMinutes ?? service.slotIntervalMinutes), branch.timezone);
      const blockedUntil = new Date(endsAt.getTime() + service.bufferMinutes * 60_000);

      const at = servicePriceAt(service, branch);
      let price: Prisma.Decimal;
      let discount = ZERO;
      let subscriptionId: string | null = null;
      if (dto.subscriptionId) {
        const sub = await tx.subscription.findUnique({ where: { id: dto.subscriptionId } });
        if (!sub || sub.memberId !== member.id) throw new BadRequestException('That subscription is not yours');
        const decision = evaluateServiceUse(sub, { today: dto.date, branchId: branch.id });
        if (!decision.granted) throw new ConflictException(`${decision.reason}: your package cannot be used on that day`);
        const held = await tx.$executeRaw`
          UPDATE "subscription_service_balances" SET "reserved" = "reserved" + 1
          WHERE "subscription_id" = ${sub.id}::uuid AND "service_id" = ${service.id}::uuid AND "used" + "reserved" < "total"`;
        if (held === 0) throw new ConflictException('NO_UNITS_LEFT: your package has no free unit of this service left');
        subscriptionId = sub.id;
        price = at?.price ?? ZERO;
        discount = price;
      } else {
        if (!at) throw new ConflictException('NO_PRICE: this service has no price at your club');
        price = at.price;
      }
      const total = price.minus(discount);

      const bookingNo = await this.nextBookingNo(tx, branch.id, branch.code);
      const booking = await tx.serviceBooking.create({
        data: {
          bookingNo, branchId: branch.id, serviceId: service.id, memberId: member.id, specialistId: dto.specialistId ?? null,
          startsAt, endsAt, blockedUntil, status: 'PENDING', source: 'MEMBER_APP', subscriptionId,
          price, discount, total, currency: branch.currency, note, createdById: null,
        },
      });
      await this.audit.record({
        action: 'SERVICE_BOOKING_CREATED', entity: 'service_booking', entityId: booking.id, branchId: branch.id,
        data: { bookingNo, serviceId: service.id, memberId: member.id, specialistId: booking.specialistId, startsAt: startsAt.toISOString(), freeUnit: Boolean(subscriptionId), total: fmt(total), source: 'MEMBER_APP' },
      }, tx);
      await this.outbox.append(tx, {
        eventType: 'services.booking.created', aggregateType: 'service_booking', aggregateId: booking.id, branchId: branch.id,
        payload: { bookingId: booking.id, bookingNo, branchId: branch.id, serviceId: service.id, memberId: member.id, leadId: null, specialistId: booking.specialistId, startsAt: startsAt.toISOString(), source: 'MEMBER_APP' },
      });
      return this.finish(tx, booking.id, branch.timezone);
    });
  }

  async memberBookings(memberId: string): Promise<BookingResponse[]> {
    const member = await this.prisma.member.findUnique({ where: { id: memberId }, select: { homeBranch: { select: { timezone: true } } } });
    if (!member) throw new NotFoundException('Member not found');
    await this.services.assertEnabled();
    const since = new Date(Date.now() - 60 * 86_400_000);
    const rows = await this.prisma.serviceBooking.findMany({
      where: { memberId, startsAt: { gte: since } }, include: BOOKING_INCLUDE, orderBy: { startsAt: 'desc' }, take: 50,
    });
    return rows.map((r) => this.view(r, member.homeBranch.timezone));
  }

  // A member cancels their own upcoming booking that has nothing to settle: no invoice yet (waiting for reception)
  // or a free unit. Anything invoiced is cancelled at reception, where the money is handled.
  async memberCancel(memberId: string, id: string, dto: MemberCancelBookingDto): Promise<BookingResponse> {
    return this.prisma.$transaction(async (tx) => {
      const layout = await this.services.assertEnabled(tx);
      if (!layout.rules.memberAppBooking || !layout.rules.memberAppCancel) throw new ConflictException('APP_CANCEL_OFF: cancel at the club');
      const row = await this.lockBooking(tx, id);
      if (row.memberId !== memberId) throw new NotFoundException('Booking not found');
      if (!OPEN.includes(row.status)) throw new ConflictException('Only an upcoming booking can be cancelled');
      if (row.startsAt.getTime() <= Date.now()) throw new ConflictException('This booking has already started');
      if (row.invoice) throw new ConflictException('CANCEL_AT_RECEPTION: this booking is invoiced; please cancel it at the club');
      if (row.subscriptionId) {
        await this.lockMember(tx, memberId);
        await tx.$executeRaw`
          UPDATE "subscription_service_balances" SET "reserved" = "reserved" - 1
          WHERE "subscription_id" = ${row.subscriptionId}::uuid AND "service_id" = ${row.serviceId}::uuid AND "reserved" > 0`;
      }
      const reason = dto.reason?.trim() || 'cancelled by the member in the app';
      await tx.serviceBooking.update({ where: { id }, data: { status: 'CANCELLED', cancelledAt: new Date(), cancelledByMember: true, cancelReason: reason } });
      await this.audit.record({ action: 'SERVICE_BOOKING_CANCELLED', entity: 'service_booking', entityId: id, branchId: row.branchId, data: { bookingNo: row.bookingNo, reason, byMember: true } }, tx);
      await this.outbox.append(tx, {
        eventType: 'services.booking.cancelled', aggregateType: 'service_booking', aggregateId: id, branchId: row.branchId,
        payload: { bookingId: id, bookingNo: row.bookingNo, memberId: row.memberId, leadId: null, serviceId: row.serviceId, byMember: true },
      });
      return this.finish(tx, id, row.branch.timezone);
    });
  }

  // SRV-03: a period report for the branch: bookings by status, by service and by specialist, net service revenue
  // (invoiced less credit notes), free units used and freeze days sold. Needs report.view and service.booking.read.
  async report(actor: StaffContext, q: BookingsReportQueryDto): Promise<BookingsReportResponse> {
    assertBranch(actor, q.branchId);
    if (!hasPermission(actor, 'report.view', q.branchId) || !this.canReadAll(actor, q.branchId)) throw new ForbiddenException('You may not see this report');
    if (q.to < q.from) throw new BadRequestException('The end date is before the start date');
    const days = (Date.parse(`${q.to}T00:00:00Z`) - Date.parse(`${q.from}T00:00:00Z`)) / 86_400_000 + 1;
    if (days > 93) throw new BadRequestException('A report covers at most three months');
    const branch = await this.branchOf(this.prisma, q.branchId);
    const from = localTimeUtc(q.from, 0, branch.timezone);
    const to = localTimeUtc(q.to, 1440, branch.timezone);
    const rows = await this.prisma.serviceBooking.findMany({
      where: { branchId: branch.id, startsAt: { gte: from, lt: to } },
      select: {
        status: true, subscriptionId: true, serviceId: true, specialistId: true,
        service: { select: { name: true } }, specialist: { select: { fullName: true } },
        invoice: { select: { total: true, creditNotes: { select: { total: true } } } },
      },
      take: 20000,
    });
    const byStatus: Record<ServiceBookingStatus, number> = { PENDING: 0, CONFIRMED: 0, COMPLETED: 0, CANCELLED: 0, NO_SHOW: 0 };
    const services = new Map<string, { serviceId: string; name: string; bookings: number; completed: number; revenue: Prisma.Decimal }>();
    const people = new Map<string, { specialistId: string; name: string | null; completed: number }>();
    let revenue = ZERO;
    let freeUnitsUsed = 0;
    for (const r of rows) {
      byStatus[r.status] += 1;
      const net = r.invoice ? r.invoice.total.minus(r.invoice.creditNotes.reduce((s, c) => s.plus(c.total), ZERO)) : ZERO;
      revenue = revenue.plus(net);
      if (r.subscriptionId && (r.status === 'COMPLETED' || r.status === 'NO_SHOW')) freeUnitsUsed += 1;
      const svc = services.get(r.serviceId) ?? { serviceId: r.serviceId, name: r.service.name, bookings: 0, completed: 0, revenue: ZERO };
      if (r.status !== 'CANCELLED') svc.bookings += 1;
      if (r.status === 'COMPLETED') svc.completed += 1;
      svc.revenue = svc.revenue.plus(net);
      services.set(r.serviceId, svc);
      if (r.specialistId && r.status === 'COMPLETED') {
        const p = people.get(r.specialistId) ?? { specialistId: r.specialistId, name: r.specialist?.fullName ?? null, completed: 0 };
        p.completed += 1;
        people.set(r.specialistId, p);
      }
    }
    const sales = await this.prisma.serviceSale.aggregate({
      where: { branchId: branch.id, createdAt: { gte: from, lt: to } },
      _count: { _all: true }, _sum: { total: true, freezeDaysAdded: true },
    });
    return {
      from: q.from, to: q.to, currency: branch.currency, byStatus,
      byService: [...services.values()].sort((a, b) => b.bookings - a.bookings).map((s) => ({ ...s, revenue: fmt(s.revenue) })),
      bySpecialist: [...people.values()].sort((a, b) => b.completed - a.completed),
      revenue: fmt(revenue), freeUnitsUsed,
      freezeSales: { count: sales._count._all, days: sales._sum.freezeDaysAdded ?? 0, total: fmt(sales._sum.total ?? ZERO) },
    };
  }

  // For the dashboard card: bookings today and later, at a branch (own only for a specialist).
  async counts(actor: StaffContext, branchId: string): Promise<{ today: number; upcoming: number }> {
    assertBranch(actor, branchId);
    const all = this.canReadAll(actor, branchId);
    if (!all && !hasPermission(actor, 'service.booking.own', branchId)) throw new ForbiddenException('You may not see bookings at this branch');
    const branch = await this.branchOf(this.prisma, branchId);
    const today = todayIn(branch.timezone);
    const from = localTimeUtc(today, 0, branch.timezone);
    const to = localTimeUtc(today, 1440, branch.timezone);
    const where = { branchId, status: { in: OPEN }, ...(all ? {} : { specialistId: actor.userId }) };
    const [todayCount, upcoming] = await Promise.all([
      this.prisma.serviceBooking.count({ where: { ...where, startsAt: { gte: from, lt: to } } }),
      this.prisma.serviceBooking.count({ where: { ...where, startsAt: { gte: to } } }),
    ]);
    return { today: todayCount, upcoming };
  }
}
