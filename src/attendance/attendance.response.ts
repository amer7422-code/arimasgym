import type { AccessReason, AccessResult, CheckInMethod } from '@prisma/client';
import type { PageResult } from '../common/pagination';
export interface CheckInMemberSummary { id:string; memberNo:number; fullName:string; }
export interface CheckInSubscriptionSummary { id:string; endDate:string; remainingSessions:number|null; }
export interface CheckInResponse { decisionId:string; result:AccessResult; reason:AccessReason; reasonText:string; decidedAt:Date; member:CheckInMemberSummary|null; balance:string|null; balanceCurrency:string|null; subscription:CheckInSubscriptionSummary|null; }
export interface CheckInListMemberSummary { fullName:string; memberNo:number; }
export interface CheckInListItem { id:string; decidedAt:Date; result:AccessResult; reason:AccessReason; reasonText:string; method:CheckInMethod; member:CheckInListMemberSummary|null; }
export interface CheckInPageResponse extends PageResult<CheckInListItem> {}
