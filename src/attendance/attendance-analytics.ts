import { BadRequestException, Controller, Get, Injectable, Query } from '@nestjs/common';
import { IsIn, IsOptional, IsUUID, Matches } from 'class-validator';
import { CurrentStaff, RequirePermission } from '../auth/decorators';
import { assertBranch, type StaffContext } from '../auth/staff-scope';
import { addDays, localMidnightUtc } from '../common/dates';
import { PrismaService } from '../prisma/prisma.service';

type GenderFilter = 'MALE' | 'FEMALE' | 'UNSPECIFIED';
type MethodFilter = 'QR' | 'MANUAL' | 'INVITE';
type ResultFilter = 'ALLOWED' | 'DENIED';

export class AttendanceAnalyticsQueryDto {
  @IsUUID() branchId!: string;
  @Matches(/^\\d{4}-\\d{2}-\\d{2}$/) from!: string;
  @Matches(/^\\d{4}-\\d{2}-\\d{2}$/) to!: string;
  @IsOptional() @IsIn(['MALE', 'FEMALE', 'UNSPECIFIED']) gender?: GenderFilter;
  @IsOptional() @IsIn(['QR', 'MANUAL', 'INVITE']) method?: MethodFilter;
  @IsOptional() @IsIn(['ALLOWED', 'DENIED']) result?: ResultFilter;
}

export class AttendanceBranchComparisonQueryDto {
  @Matches(/^\\d{4}-\\d{2}-\\d{2}$/) from!: string;
  @Matches(/^\\d{4}-\\d{2}-\\d{2}$/) to!: string;
  @IsOptional() @IsIn(['MALE', 'FEMALE', 'UNSPECIFIED']) gender?: GenderFilter;
  @IsOptional() @IsIn(['QR', 'MANUAL', 'INVITE']) method?: MethodFilter;
  @IsOptional() @IsIn(['ALLOWED', 'DENIED']) result?: ResultFilter;
}

@Injectable()
export class AttendanceAnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  private validatePeriod(from: string, to: string): number {
    const valid = (value: string) => {
      if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(value)) return false;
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
    filters: { gender?: GenderFilter; method?: MethodFilter; result?: ResultFilter },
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
    const daily = new Map<string, { successfulVisits: number; deniedAttempts: number; unique: Set<string>; guestVisits: number; guestDeniedAttempts: number }>();
    let successfulVisits = 0;
    let deniedAttempts = 0;
    let guestVisits = 0;
    let guestDeniedAttempts = 0;

    for (const decision of decisions) {
      const key = localDateKey(decision.decidedAt);
      const day = daily.get(key) ?? { successfulVisits: 0, deniedAttempts: 0, unique: new Set<string>(), guestVisits: 0, guestDeniedAttempts: 0 };
      if (decision.memberId && decision.member) {
        const memberGender: GenderFilter = decision.member.gender ?? 'UNSPECIFIED';
        if (filters.gender && memberGender !== filters.gender) continue;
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

    const genderDistribution = genderKeys.map((gender) => {
      const bucket = genderBuckets.get(gender)!;
      const memberCount = bucket.members.size;
      const suppressed = memberCount > 0 && memberCount < 5;
      return {
        gender,
        members: suppressed ? null : memberCount,
        visits: suppressed ? null : bucket.visits,
        suppressed,
      };
    });
    const trends = Array.from({ length: dayCount }, (_, index) => {
      const date = addDays(from, index);
      const day = daily.get(date) ?? { successfulVisits: 0, deniedAttempts: 0, unique: new Set<string>(), guestVisits: 0, guestDeniedAttempts: 0 };
      return {
        date,
        successfulVisits: day.successfulVisits,
        uniqueMembers: day.unique.size,
        deniedAttempts: day.deniedAttempts,
        guestVisits: day.guestVisits,
        guestDeniedAttempts: day.guestDeniedAttempts,
      };
    });
    return {
      branch: { id: branch.id, name: branch.name, timezone: branch.timezone },
      period: { from, to },
      totals: {
        successfulVisits,
        uniqueMembers: uniqueMembers.size,
        averageVisitsPerMember: uniqueMembers.size ? Number((successfulVisits / uniqueMembers.size).toFixed(2)) : 0,
        deniedAttempts,
        guestVisits,
        guestDeniedAttempts,
      },
      genderBasis: 'CURRENT_MEMBER_PROFILE' as const,
      genderDistribution,
      trends,
    };
  }

  async branchReport(staff: StaffContext, query: AttendanceAnalyticsQueryDto) {
    assertBranch(staff, query.branchId);
    const branch = await this.prisma.branch.findUnique({
      where: { id: query.branchId }, select: { id: true, name: true, timezone: true },
    });
    if (!branch) throw new BadRequestException('Unknown branch');
    return this.aggregateBranch(branch, query.from, query.to, query);
  }

  async branchComparison(query: AttendanceBranchComparisonQueryDto) {
    this.validatePeriod(query.from, query.to);
    const branches = await this.prisma.branch.findMany({
      select: { id: true, name: true, timezone: true },
      orderBy: { name: 'asc' },
    });
    const reports = await Promise.all(branches.map((branch) => this.aggregateBranch(branch, query.from, query.to, query)));
    return { period: { from: query.from, to: query.to }, genderBasis: 'CURRENT_MEMBER_PROFILE' as const, branches: reports };
  }
}

@Controller('attendance/analytics')
export class AttendanceAnalyticsController {
  constructor(private readonly analytics: AttendanceAnalyticsService) {}

  @Get('summary')
  @RequirePermission('attendance.analytics.read', { scope: 'branch' })
  summary(@CurrentStaff() staff: StaffContext, @Query() query: AttendanceAnalyticsQueryDto) {
    return this.analytics.branchReport(staff, query);
  }

  @Get('by-gender')
  @RequirePermission('attendance.analytics.read', { scope: 'branch' })
  async byGender(@CurrentStaff() staff: StaffContext, @Query() query: AttendanceAnalyticsQueryDto) {
    const report = await this.analytics.branchReport(staff, query);
    return { branch: report.branch, period: report.period, genderBasis: report.genderBasis, genderDistribution: report.genderDistribution };
  }

  @Get('trends')
  @RequirePermission('attendance.analytics.read', { scope: 'branch' })
  async trends(@CurrentStaff() staff: StaffContext, @Query() query: AttendanceAnalyticsQueryDto) {
    const report = await this.analytics.branchReport(staff, query);
    return { branch: report.branch, period: report.period, totals: report.totals, trends: report.trends };
  }

  @Get('branches')
  @RequirePermission('attendance.analytics.all_branches', { scope: 'org' })
  branches(@Query() query: AttendanceBranchComparisonQueryDto) {
    return this.analytics.branchComparison(query);
  }
}
