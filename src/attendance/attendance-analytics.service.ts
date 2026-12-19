import { BadRequestException, Injectable } from '@nestjs/common';
import { assertBranch, type StaffContext } from '../auth/staff-scope';
import { addDays, localMidnightUtc } from '../common/dates';
import { PrismaService } from '../prisma/prisma.service';

export type GenderFilter = 'MALE' | 'FEMALE' | 'UNSPECIFIED';
export type MethodFilter = 'QR' | 'MANUAL' | 'INVITE';
export type ResultFilter = 'ALLOWED' | 'DENIED';
export type GroupByFilter = 'DAY' | 'WEEK' | 'MONTH';

type AttendanceAnalyticsFilters = { branchId: string; from: string; to: string; gender?: GenderFilter; method?: MethodFilter; result?: ResultFilter; groupBy?: GroupByFilter };
type AttendanceBranchComparisonFilters = { from: string; to: string; gender?: GenderFilter; method?: MethodFilter; result?: ResultFilter; groupBy?: GroupByFilter };

@Injectable()
export class AttendanceAnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  private validatePeriod(from: string, to: string): number {
    const valid = (value: string) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
      const date = new Date(`${value}T00:00:00.000Z`);
      return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
    };
    if (!valid(from) || !valid(to) || from > to) {
      throw new BadRequestException('from/to must be valid calendar dates with from <= to');
    }
    const count = Math.round((Date.parse(`${to}T00:00:00.000Z`) - Date.parse(`${from}T00:00:00.000Z`)) / 86_400_000) + 1;
    if (count > 93) throw new BadRequestException('Attendance analytics range cannot exceed 93 days');
    return count;
  }

  private async aggregateBranch(
    branch: { id: string; name: string; timezone: string },
    from: string,
    to: string,
    filters: { gender?: GenderFilter; method?: MethodFilter; result?: ResultFilter; groupBy?: GroupByFilter },
  ) {
    const dayCount = this.validatePeriod(from, to);
    const start = localMidnightUtc(from, branch.timezone);
    const end = localMidnightUtc(addDays(to, 1), branch.timezone);
    const decisions = await this.prisma.accessDecision.findMany({
      where: {
        branchId: branch.id,
        decidedAt: { gte: start, lt: end },
        ...(filters.method ? { method: filters.method } : {}),
        ...(filters.result ? { result: filters.result } : {}),
      },
      select: {
        memberId: true, leadId: true, result: true, reason: true, method: true, decidedAt: true,
        member: { select: { id: true, gender: true } },
      },
      orderBy: { decidedAt: 'asc' },
    });
    const dateFormatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: branch.timezone, year: 'numeric', month: '2-digit', day: '2-digit',
    });
    const localDateKey = (date: Date) => {
      const parts = Object.fromEntries(dateFormatter.formatToParts(date).map((part) => [part.type, part.value]));
      return `${parts.year}-${parts.month}-${parts.day}`;
    };
    const genderKeys: GenderFilter[] = ['MALE', 'FEMALE', 'UNSPECIFIED'];
    const genderBuckets = new Map<GenderFilter, { visits: number; members: Set<string> }>(
      genderKeys.map((key) => [key, { visits: 0, members: new Set<string>() }]),
    );
    const uniqueMembers = new Set<string>();
    const cohortMembers = new Set<string>();
    const daily = new Map<string, { successfulVisits: number; deniedAttempts: number; unique: Set<string>; cohort: Set<string>; guestVisits: number; guestDeniedAttempts: number }>();
    let successfulVisits = 0;
    let deniedAttempts = 0;
    let guestVisits = 0;
    let guestDeniedAttempts = 0;

    for (const decision of decisions) {
      const key = localDateKey(decision.decidedAt);
      const day = daily.get(key) ?? { successfulVisits: 0, deniedAttempts: 0, unique: new Set<string>(), cohort: new Set<string>(), guestVisits: 0, guestDeniedAttempts: 0 };
      if (decision.memberId && decision.member) {
        const memberGender: GenderFilter = decision.member.gender ?? 'UNSPECIFIED';
        if (filters.gender && memberGender !== filters.gender) continue;
        cohortMembers.add(decision.memberId);
        day.cohort.add(decision.memberId);
        if (decision.result === 'ALLOWED' && decision.reason === 'OK') {
          successfulVisits += 1;
          uniqueMembers.add(decision.memberId);
          day.successfulVisits += 1;
          day.unique.add(decision.memberId);
          const bucket = genderBuckets.get(memberGender)!;
          bucket.visits += 1;
          bucket.members.add(decision.memberId);
        } else if (decision.result === 'DENIED') {
          deniedAttempts += 1;
          day.deniedAttempts += 1;
        }
      } else if (decision.leadId) {
        if (decision.result === 'ALLOWED' && decision.reason === 'OK') {
          guestVisits += 1;
          day.guestVisits += 1;
        } else if (decision.result === 'DENIED') {
          guestDeniedAttempts += 1;
          day.guestDeniedAttempts += 1;
        }
      }
      daily.set(key, day);
    }

    const suppressedGenders = new Set<GenderFilter>(
      genderKeys.filter((gender) => genderBuckets.get(gender)!.members.size < 5),
    );
    // Complementary suppression prevents deriving one small category by subtracting
    // the visible categories from the overall unique-member total.
    if (suppressedGenders.size === 1) {
      const complementary = genderKeys
        .filter((gender) => !suppressedGenders.has(gender))
        .sort((a, b) => genderBuckets.get(a)!.members.size - genderBuckets.get(b)!.members.size)[0];
      if (complementary) suppressedGenders.add(complementary);
    }
    const genderDistribution = genderKeys.map((gender) => {
      const bucket = genderBuckets.get(gender)!;
      const memberCount = bucket.members.size;
      const suppressed = suppressedGenders.has(gender);
      return { gender, members: suppressed ? null : memberCount, visits: suppressed ? null : bucket.visits, suppressed };
    });
    // A gender-filtered cohort below five members must not expose visit, denial,
    // unique-member or average metrics through summary, trends, comparisons or exports.
    const privacySuppressed = Boolean(filters.gender && (cohortMembers.size < 5 || uniqueMembers.size < 5));
    const groupBy = filters.groupBy ?? 'DAY';
    const groupKey = (date: string) => {
      if (groupBy === 'MONTH') return `${date.slice(0, 7)}-01`;
      if (groupBy === 'WEEK') {
        const parsed = new Date(`${date}T00:00:00.000Z`);
        const offset = (parsed.getUTCDay() + 6) % 7;
        return addDays(date, -offset);
      }
      return date;
    };
    const grouped = new Map<string, { successfulVisits: number; deniedAttempts: number; unique: Set<string>; cohort: Set<string>; guestVisits: number; guestDeniedAttempts: number }>();
    for (let index = 0; index < dayCount; index += 1) {
      const date = addDays(from, index);
      const key = groupKey(date);
      const day = daily.get(date) ?? { successfulVisits: 0, deniedAttempts: 0, unique: new Set<string>(), cohort: new Set<string>(), guestVisits: 0, guestDeniedAttempts: 0 };
      const bucket = grouped.get(key) ?? { successfulVisits: 0, deniedAttempts: 0, unique: new Set<string>(), cohort: new Set<string>(), guestVisits: 0, guestDeniedAttempts: 0 };
      bucket.successfulVisits += day.successfulVisits;
      bucket.deniedAttempts += day.deniedAttempts;
      bucket.guestVisits += day.guestVisits;
      bucket.guestDeniedAttempts += day.guestDeniedAttempts;
      for (const memberId of day.unique) bucket.unique.add(memberId);
      for (const memberId of day.cohort) bucket.cohort.add(memberId);
      grouped.set(key, bucket);
    }
    const trends = [...grouped.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, bucket]) => {
      const fullPeriodEnd = groupBy === 'WEEK' ? addDays(date, 6)
        : groupBy === 'MONTH'
          ? new Date(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)), 0)).toISOString().slice(0, 10)
          : date;
      const periodStart = date < from ? from : date;
      const periodEnd = fullPeriodEnd > to ? to : fullPeriodEnd;
      const trendSuppressed = Boolean(filters.gender && (bucket.unique.size < 5 || bucket.cohort.size < 5));
      return {
        date: periodStart,
        periodEnd,
        successfulVisits: trendSuppressed ? null : bucket.successfulVisits,
        uniqueMembers: trendSuppressed ? null : bucket.unique.size,
        deniedAttempts: trendSuppressed ? null : bucket.deniedAttempts,
        // Guest counts are hidden with a suppressed gender cohort as well; otherwise
        // the unfiltered guest series can act as a side channel for small-cohort queries.
        guestVisits: trendSuppressed ? null : bucket.guestVisits,
        guestDeniedAttempts: trendSuppressed ? null : bucket.guestDeniedAttempts,
        privacySuppressed: trendSuppressed,
      };
    });
    return {
      branch: { id: branch.id, name: branch.name, timezone: branch.timezone },
      period: { from, to },
      privacySuppressed,
      totals: {
        successfulVisits: privacySuppressed ? null : successfulVisits,
        uniqueMembers: privacySuppressed ? null : uniqueMembers.size,
        averageVisitsPerMember: privacySuppressed ? null : (uniqueMembers.size ? Number((successfulVisits / uniqueMembers.size).toFixed(2)) : 0),
        deniedAttempts: privacySuppressed ? null : deniedAttempts,
        // Do not expose guest totals alongside a suppressed gender-filtered cohort.
        guestVisits: privacySuppressed ? null : guestVisits,
        guestDeniedAttempts: privacySuppressed ? null : guestDeniedAttempts,
      },
      genderBasis: 'CURRENT_MEMBER_PROFILE' as const,
      groupBy,
      genderDistribution,
      trends,
    };
  }

  async branchReport(staff: StaffContext, query: AttendanceAnalyticsFilters) {
    assertBranch(staff, query.branchId);
    const branch = await this.prisma.branch.findUnique({
      where: { id: query.branchId }, select: { id: true, name: true, timezone: true },
    });
    if (!branch) throw new BadRequestException('Unknown branch');
    return this.aggregateBranch(branch, query.from, query.to, query);
  }

  async comparePeriods(
    staff: StaffContext,
    query: AttendanceAnalyticsFilters & { compareFrom: string; compareTo: string },
  ) {
    const [current, previous] = await Promise.all([
      this.branchReport(staff, query),
      this.branchReport(staff, { ...query, from: query.compareFrom, to: query.compareTo }),
    ]);
    const metricKeys = ['successfulVisits', 'uniqueMembers', 'averageVisitsPerMember', 'deniedAttempts', 'guestVisits', 'guestDeniedAttempts'] as const;
    const changes = Object.fromEntries(metricKeys.map((key) => {
      const currentValue = current.totals[key];
      const previousValue = previous.totals[key];
      if (currentValue === null || previousValue === null) {
        return [key, { current: null, previous: null, difference: null, percentChange: null, suppressed: true }];
      }
      return [key, {
        current: currentValue,
        previous: previousValue,
        difference: Number((currentValue - previousValue).toFixed(2)),
        percentChange: previousValue === 0 ? null : Number((((currentValue - previousValue) / previousValue) * 100).toFixed(2)),
        suppressed: false,
      }];
    }));
    return {
      branch: current.branch,
      currentPeriod: current.period,
      comparisonPeriod: previous.period,
      genderBasis: current.genderBasis,
      changes,
    };
  }

  async exportReport(staff: StaffContext, query: AttendanceAnalyticsFilters & { format: 'CSV' | 'EXCEL' | 'PDF' }) {
    const report = await this.branchReport(staff, query);
    return {
      format: query.format,
      filename: `attendance-${query.from}-to-${query.to}`,
      report,
    };
  }

  async branchComparison(query: AttendanceBranchComparisonFilters) {
    this.validatePeriod(query.from, query.to);
    const branches = await this.prisma.branch.findMany({
      select: { id: true, name: true, timezone: true },
      orderBy: { name: 'asc' },
    });
    const reports = await Promise.all(branches.map((branch) => this.aggregateBranch(branch, query.from, query.to, query)));
    return { period: { from: query.from, to: query.to }, groupBy: query.groupBy ?? 'DAY', genderBasis: 'CURRENT_MEMBER_PROFILE' as const, branches: reports };
  }
}

