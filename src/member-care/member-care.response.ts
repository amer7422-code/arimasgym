export interface FollowUpResponse {
  id: string;
  memberId: string;
  memberNo: number;
  memberName: string;
  branchId: string;
  dueAt: string;
  channel: string;
  note: string | null;
  assignedTo: { id: string; name: string } | null;
  status: 'OPEN' | 'DONE' | 'CANCELLED';
  outcome: string | null;
  doneAt: string | null;
  doneBy: { id: string; name: string } | null;
  createdBy: { id: string; name: string };
  createdAt: string;
  // FOLLOW-UP-01: what came of it, and false for a contact that nobody had planned.
  result: string | null;
  planned: boolean;
  // Null for a reader who may not see members' contact details.
  memberPhone: string | null;
  // The steps that opened it: which one of how many, from 1, and its ready text. Null for one that staff planned.
  step: { name: string; number: number; of: number; templateId: string | null } | null;
}

// The member's permanent code (the membership number) and its QR and barcode card as a PNG data URL.
export interface MemberCodeResponse {
  memberNo: number;
  code: string;
  imageDataUrl: string;
}

export interface FollowUpPageResponse {
  items: FollowUpResponse[];
  page: number;
  pageSize: number;
  total: number;
}

export interface HealthProfileResponse {
  memberId: string;
  goal: string | null;
  fitnessLevel: string | null;
  preferredTime: string | null;
  daysPerWeek: number | null;
  heightCm: number | null;
  weightKg: string | null;
  injuries: string | null;
  medicalConditions: string | null;
  medications: string | null;
  allergies: string | null;
  doctorClearance: boolean | null;
  // How many of the eleven answers are given, and whether the five health questions are all answered.
  answered: number;
  total: number;
  healthQuestionsAnswered: boolean;
  updatedAt: string | null;
}
