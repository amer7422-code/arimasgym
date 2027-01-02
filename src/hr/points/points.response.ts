import type { PersonName } from "../people/people.response";
import type { PlanEmployee } from "../shifts.service";
import type { Badge, GivenBadge, PointParts, PointValues } from "./points.rules";

// POINTS-01.

/** What a manager gave somebody, with the reason. */
export interface PointAward {
  id: string;
  badge: GivenBadge;
  points: number;
  reason: string;
  givenAt: string;
  givenBy: PersonName;
  canCancel: boolean;
}

/** One month of one person. */
export interface PointsOfMonth {
  /** What the points are counted from. The average of a review is never sent; only its points are. */
  work: {
    onTimeDays: number;
    attended: number;
    tasks: number;
    missedTasks: number;
    targets: number;
    reviewed: boolean;
  };
  parts: PointParts;
  /** What the awards carry. */
  given: number;
  total: number;
  badges: Badge[];
  awards: PointAward[];
}

export interface PointsRow extends PointsOfMonth {
  employee: PlanEmployee;
  rank: number;
  /** The caller's own row. */
  own: boolean;
}

export interface PointsPlace {
  rank: number;
  employeeProfileId: string;
  fullName: string;
  total: number;
  badges: Badge[];
}

export interface PointsMonthResponse {
  branchId: string;
  branchName: string;
  month: string;
  today: string;
  /** Whether the month is over: its badges are decided then. */
  over: boolean;
  /** Null while the points were off in this month. */
  values: PointValues | null;
  mine: PointsRow | null;
  people: PointsRow[];
  /** The places without the details, for the staff, once the screen's settings show them. */
  places: PointsPlace[];
  can: { seeAll: boolean; give: boolean; rules: boolean };
}

export interface PointsHistoryResponse {
  branchId: string;
  employeeProfileId: string;
  fullName: string;
  months: (PointsOfMonth & { month: string; active: boolean })[];
}

export interface PointRulesResponse {
  /** From the first day of this month on. Null before they were ever saved. */
  from: string | null;
  isActive: boolean;
  values: PointValues;
  /** The month that saving now would start from. */
  thisMonth: string;
}
