import type { PageResult } from "../common/pagination";
import type {
  CategoryCount,
  FeedbackCategory,
  FeedbackEventType,
  FeedbackKind,
  FeedbackPriority,
  FeedbackStatus,
} from "./feedback.rules";

// CARE-01.
export interface FeedbackPerson {
  id: string;
  name: string | null;
}

export interface FeedbackSummary {
  id: string;
  feedbackNo: number;
  branchId: string;
  branchName: string;
  kind: FeedbackKind;
  source: "STAFF" | "MEMBER_APP";
  category: FeedbackCategory;
  priority: FeedbackPriority;
  status: FeedbackStatus;
  details: string;
  // The member, or the visitor's name; both null when nobody is named.
  member: { id: string; memberNo: number; fullName: string } | null;
  contactName: string | null;
  // The staff member it is about; that person never gets the case in any answer.
  aboutStaff: FeedbackPerson | null;
  assignedTo: FeedbackPerson | null;
  dueOn: string | null;
  overdue: boolean;
  rating: number | null;
  // Null when the member wrote it in the member app.
  createdBy: FeedbackPerson | null;
  createdAt: string;
  closedAt: string | null;
}
export type FeedbackPageResponse = PageResult<FeedbackSummary>;

export interface FeedbackEventResponse {
  id: string;
  type: FeedbackEventType;
  // NOTE, STATUS and RATED: the words written with it. EDITED: the changed fields, separated by commas.
  body: string | null;
  // STATUS: what it became.
  status: FeedbackStatus | null;
  // ASSIGNED: who got it; null when it was taken back.
  person: FeedbackPerson | null;
  rating: number | null;
  // Null when the member did it in the member app.
  author: FeedbackPerson | null;
  createdAt: string;
}

export interface FeedbackResponse extends FeedbackSummary {
  contactPhone: string | null;
  resolution: string | null;
  closedBy: FeedbackPerson | null;
  ratingNote: string | null;
  ratedAt: string | null;
  // What the caller may do with it now.
  can: {
    manage: boolean;
    work: boolean;
    reopen: boolean;
    note: boolean;
    rate: boolean;
  };
  events: FeedbackEventResponse[];
}

export interface FeedbackStaffMember {
  id: string;
  name: string;
  // Holds a permission of this section at the branch, so a case can be given to them.
  canHandle: boolean;
}

export interface FeedbackFiguresResponse {
  from: string;
  to: string;
  total: number;
  // Nobody has started them yet.
  unread: number;
  open: number;
  overdue: number;
  complaints: number;
  suggestions: number;
  // What members said about the answers to these cases.
  ratings: number;
  averageRating: number | null;
  // Guests' ratings of their visit in the same days (invite a friend).
  visitRatings: number;
  averageVisitRating: number | null;
  averageDaysToClose: number | null;
  categories: CategoryCount[];
  handlers: {
    id: string;
    name: string | null;
    open: number;
    closed: number;
  }[];
}

export interface MemberFeedbackResponse {
  memberId: string;
  canCreate: boolean;
  items: FeedbackSummary[];
}

export interface MemberAppFeedback {
  id: string;
  feedbackNo: number;
  kind: FeedbackKind;
  category: FeedbackCategory;
  details: string;
  status: FeedbackStatus;
  // The club's answer, once closed.
  answer: string | null;
  rating: number | null;
  createdAt: string;
  closedAt: string | null;
}
