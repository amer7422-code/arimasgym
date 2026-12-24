import type { AccessReason, AccessResult, CheckInMethod } from '@prisma/client';
import type { PageResult } from '../common/pagination';
export interface CheckInMemberSummary { id:string; memberNo:number; fullName:string; }
export interface CheckInSubscriptionSummary { id:string; endDate:string; remainingSessions:number|null; remainingTrainerSessions:number|null; }
export interface CheckInResponse { decisionId:string; result:AccessResult; reason:AccessReason; reasonText:string; decidedAt:Date; member:CheckInMemberSummary|null; balance:string|null; balanceCurrency:string|null; debtWarning:boolean; subscription:CheckInSubscriptionSummary|null; guest:CheckInGuestSummary|null; }
// SET-DEBT-06: debtWarning is true when the member was let in while owing more than the branch's allowance, because
// the branch's entry rule is WARN; reception shows the amount. It is false on every other decision.
// REF-001: an invited friend's visit names the friend and who invited them.
export interface CheckInGuestSummary { leadId:string; fullName:string; invitedBy:string|null; }
export interface CheckInListMemberSummary { fullName:string; memberNo:number; }
export interface CheckInListItem { id:string; decidedAt:Date; result:AccessResult; reason:AccessReason; reasonText:string; method:CheckInMethod; branch:{id:string;name:string;code:string;timezone:string}; member:CheckInListMemberSummary|null; guestName:string|null; }
export type CheckInPageResponse = PageResult<CheckInListItem>;
