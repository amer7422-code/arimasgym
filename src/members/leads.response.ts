import type { LeadStatus } from '@prisma/client';
import type { PageResult } from '../common/pagination';
import type { MemberListItem } from './members.response';
export interface LeadResponse { id:string; branchId:string; fullName:string; phone:string; source:string|null; status:LeadStatus; nextFollowUpAt:Date|null; notes:string|null; convertedMemberId:string|null; referredByMemberId:string|null; nationalId:string|null; inviteCode:string|null; inviteExpiresAt:Date|null; inviteUsedAt:Date|null; inviteSubscriptionId:string|null; rewardGrantedAt:Date|null; rewardDays:number|null; rewardSubscriptionId:string|null; createdById:string|null; createdAt:Date; updatedAt:Date; }
export interface LeadFollowUpResponse { id:string; leadId:string; note:string; createdById:string|null; createdAt:Date; }
export interface LeadListItem extends LeadResponse { followUps:LeadFollowUpResponse[]; referredBy:{ fullName:string; memberNo:number }|null; }
export type LeadPageResponse = PageResult<LeadListItem>;
export interface LeadWithFollowUpsResponse extends LeadResponse { followUps:LeadFollowUpResponse[]; }
export type LeadConversionResponse = MemberListItem;
// REF-001.
export interface InviteAllowanceResponse { enabled:boolean; validDays:number; rewardDays:number; subscriptionId:string|null; total:number; used:number; remaining:number; passEnabled:boolean; validUnit:'DAYS'|'HOURS'; }
export interface InviteCardResponse { code:string; expiresAt:string; usedAt:string|null; image:string; }
