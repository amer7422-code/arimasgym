import type { PersonName } from "../people/people.response";
import type { PlanEmployee } from "../shifts.service";
import type { ReviewFacts, ReviewState } from "./reviews.rules";

// REVIEWS-01. An average has one decimal and goes from 1 to 5.

export interface ReviewCriterion {
  id: string;
  nameAr: string;
  nameEn: string | null;
  // What it means, for whoever gives the score.
  help: string | null;
}

export interface ReviewScore {
  criterionId: string;
  // As they were when the score was given: renaming an item does not rewrite an old review.
  nameAr: string;
  nameEn: string | null;
  score: number;
  note: string | null;
}

export interface ReviewContent {
  id: string;
  average: number | null;
  scores: ReviewScore[];
  strengths: string | null;
  improvements: string | null;
  // Null for the employee, always.
  privateNote: string | null;
  writtenBy: PersonName;
  updatedAt: string;
  sharedBy: PersonName | null;
  sharedAt: string | null;
  readAt: string | null;
  reply: string | null;
}

export interface ReviewDetail {
  branchId: string;
  branchName: string;
  month: string;
  employee: {
    employeeProfileId: string;
    fullName: string;
    // False: they have no account, so the app cannot show them their review.
    hasAccount: boolean;
  };
  // The review is about the caller.
  own: boolean;
  state: ReviewState;
  // Null when nobody wrote it, or when the caller may not read it yet.
  review: ReviewContent | null;
  // The month's figures: counted now for a draft, kept as they were once shared.
  facts: ReviewFacts | null;
  // The average of the month before, when the caller may read it.
  previousAverage: number | null;
  // The items to score; empty for whoever does not write.
  criteria: ReviewCriterion[];
  can: {
    write: boolean;
    reopen: boolean;
    remove: boolean;
    acknowledge: boolean;
  };
}

export interface ReviewMonthRow {
  employee: PlanEmployee;
  own: boolean;
  state: ReviewState;
  // Null for a draft, whose scores may still change, and for whoever may not read it.
  average: number | null;
  previousAverage: number | null;
  sharedAt: string | null;
  readAt: string | null;
  hasReply: boolean;
}

export interface ReviewMonthResponse {
  branchId: string;
  branchName: string;
  month: string;
  today: string;
  // Everybody who worked at the branch in the month.
  rows: ReviewMonthRow[];
  figures: {
    people: number;
    drafts: number;
    // Shared, read ones included.
    shared: number;
    read: number;
    // Of the shared ones.
    average: number | null;
  };
  can: {
    // Write a review of this month.
    write: boolean;
    // Change the items of every review, for the whole club.
    criteria: boolean;
  };
}

export interface MyReview {
  id: string;
  branchId: string;
  branchName: string;
  month: string;
  average: number | null;
  sharedAt: string;
  readAt: string | null;
}

export interface MyReviewsResponse {
  // Null for an account without an employee file.
  employeeProfileId: string | null;
  // The latest month first.
  reviews: MyReview[];
}

export interface ReviewHistoryMonth {
  month: string;
  state: ReviewState;
  average: number | null;
}

export interface ReviewHistoryResponse {
  branchId: string;
  employeeProfileId: string;
  // The oldest first.
  months: ReviewHistoryMonth[];
}
