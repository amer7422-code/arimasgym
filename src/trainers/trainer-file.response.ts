import type {
  AppointmentStatus,
  CertificateState,
  HourCell,
  SlotProblem,
} from "./trainer-rules";

// TRN-FILE-01.

export type PersonRef = { id: string; name: string };
export type MemberRef = { id: string; memberNo: number; fullName: string };

export interface TrainerCertificateResponse {
  id: string;
  title: string;
  issuer: string | null;
  issuedOn: string | null;
  expiresOn: string | null;
  state: CertificateState;
}

export interface TrainerFileResponse {
  branchId: string;
  // available: an active trainer of this branch today.
  trainer: PersonRef & { available: boolean };
  profile: {
    specialities: string[];
    bio: string | null;
    experienceSince: number | null;
    updatedAt: string | null;
  };
  certificates: TrainerCertificateResponse[];
  load: {
    capacity: number;
    activeMembers: number;
    branchMembers: number;
    sessionsLeft: number;
  };
  // Specialities already written in other files, so the same one is not written in two ways.
  knownSpecialities: string[];
  can: { manageProfile: boolean; plan: boolean };
}

// A planned session whose package or trainer changed after it was planned.
export type AppointmentProblem =
  "TRAINER_CHANGED" | "SUBSCRIPTION_CLOSED" | "SUBSCRIPTION_FROZEN";

export interface AppointmentResponse {
  id: string;
  branchId: string;
  trainerId: string;
  trainerName: string;
  member: MemberRef;
  subscriptionId: string;
  plan: string;
  startsAt: string;
  endsAt: string;
  // The branch's own day and clock.
  date: string;
  start: string;
  end: string;
  status: AppointmentStatus;
  note: string | null;
  reason: string | null;
  // True: marking it done takes one trainer session from the package. False: the door takes it, or there is none to take.
  takesSession: boolean;
  sessionRecorded: boolean;
  makeUpForId: string | null;
  madeUp: boolean;
  problem: AppointmentProblem | null;
}

export interface TrainerScheduleResponse {
  branchId: string;
  from: string;
  to: string;
  today: string;
  trainers: PersonRef[];
  appointments: AppointmentResponse[];
  bookings: {
    id: string;
    trainerId: string;
    service: string;
    person: string;
    date: string;
    start: string;
    end: string;
    status: string;
  }[];
  shifts: {
    trainerId: string;
    name: string;
    color: string;
    date: string;
    start: string;
    end: string;
  }[];
  // Approved leave, without its kind or reason.
  away: { trainerId: string; from: string; to: string }[];
  // Whose sessions the reader may plan and change.
  can: { planAll: boolean; planOwn: boolean };
}

export interface PlanAppointmentResponse {
  created: AppointmentResponse[];
  skipped: {
    date: string;
    problem: SlotProblem | "OUTSIDE_SUBSCRIPTION" | "NO_SESSIONS_LEFT";
  }[];
}

export interface TrainersTodayResponse {
  branchId: string;
  date: string;
  trainers: (PersonRef & {
    away: boolean;
    rows: {
      member: MemberRef;
      subscriptionId: string;
      plan: string;
      sessionsLeft: number | null;
      // The first entry today, in the branch's clock.
      cameAt: string | null;
      sessionsToday: number;
      appointments: AppointmentResponse[];
    }[];
  })[];
}

export interface TrainerHoursResponse {
  branchId: string;
  from: string;
  to: string;
  total: number;
  cells: HourCell[];
}

export interface MissedAppointmentsResponse {
  from: string;
  to: string;
  rows: AppointmentResponse[];
  waiting: number;
}

export interface TrainerReportResponse {
  branchId: string;
  month: string;
  trainer: PersonRef;
  sessions: number;
  takenBack: number;
  members: number;
  planned: number;
  done: number;
  missed: number;
  cancelled: number;
  // Done of done and missed, in percent.
  attendanceRate: number | null;
  bookings: number;
  newSubscriptions: number;
  renewals: number;
  // Off: no sale is marked as a renewal, so every sale counts as a new subscription.
  renewalsMarked: boolean;
  ended: number;
  endedRenewed: number;
  // The same percent as the trainer's target: 2 of 3 is 66.
  renewalRate: number | null;
  series: { month: string; sessions: number }[];
  rows: {
    member: MemberRef;
    sessions: number;
    done: number;
    missed: number;
    lastOn: string | null;
  }[];
}
