import type { LeadStatus } from '@prisma/client';
import type { PageResult } from '../common/pagination';
import type { MemberListItem } from './members.response';
export interface LeadResponse { id:string; branchId:string; fullName:string; phone:string; source:string|null; status:LeadStatus; nextFollowUpAt:Date|null; notes:string|null; convertedMemberId:string|null; referredByMemberId:string|null; nationalId:string|null; inviteCode:string|null; inviteExpiresAt:Date|null; inviteUsedAt:Date|null; inviteSubscriptionId:string|null; rewardGrantedAt:Date|null; rewardDays:number|null; rewardSubscriptionId:string|null; ratingToken:string|null; ratingScore:number|null; ratingComment:string|null; ratedAt:Date|null; assignedToId:string|null; contactedAt:Date|null; trialAt:Date|null; convertedAt:Date|null; lostAt:Date|null; createdById:string|null; createdAt:Date; updatedAt:Date; }
export interface LeadFollowUpResponse { id:string; leadId:string; note:string; channel:string|null; result:string|null; dueAt:Date|null; createdById:string|null; createdAt:Date; }
// LEADS-02.
export interface LeadPerson { id:string; name:string; }
export interface LeadListItem extends LeadResponse { followUps:LeadFollowUpResponse[]; referredBy:{ fullName:string; memberNo:number }|null; assignedTo:LeadPerson|null; }
export type LeadPageResponse = PageResult<LeadListItem>;
export interface LeadWithFollowUpsResponse extends LeadResponse { followUps:LeadFollowUpResponse[]; }
export type LeadConversionResponse = MemberListItem;
// REF-001.
export interface InviteAllowanceResponse { enabled:boolean; validDays:number; rewardDays:number; subscriptionId:string|null; total:number; used:number; remaining:number; passEnabled:boolean; validUnit:'DAYS'|'HOURS'; }
export interface InviteCardResponse { code:string; expiresAt:string; usedAt:string|null; image:string; }
// SUB-INVITES-02: an invitation waiting for (or decided on) an override.
export interface InviteOverrideRequestResponse { id:string; branchId:string; status:'PENDING'|'APPROVED'|'REJECTED'|'CANCELLED'; guestName:string; guestPhone:string; referredBy:{ id:string; fullName:string; memberNo:number }; rules:string[]; message:string; reason:string; requestedById:string; requestedAt:string; decidedById:string|null; decidedAt:string|null; decisionNote:string|null; leadId:string|null; }
// LEADS-01: the leads by stage, by follow-up day, and in numbers.
export interface LeadStageResponse { status:LeadStatus; count:number; items:LeadListItem[]; }
export interface LeadBoardResponse { stages:LeadStageResponse[]; }
export interface LeadCalendarItem extends LeadListItem { day:string; }
export interface LeadCalendarResponse { month:string; today:string; overdue:number; undated:number; truncated:boolean; items:LeadCalendarItem[]; }
export interface LeadSourceRow { source:string|null; total:number; converted:number; lost:number; }
export interface LeadFunnelResponse { from:string; to:string; total:number; contacted:number; stages:Array<{ status:LeadStatus; count:number }>; sources:LeadSourceRow[]; staff:LeadStaffRow[]; }
// LEADS-02: one staff member's leads of the period, the follow-ups they recorded in it, and what is open and late now.
// A null id is for the leads that nobody has.
export interface LeadStaffRow { id:string|null; name:string|null; total:number; contacted:number; converted:number; lost:number; followUps:number; open:number; overdue:number; }
export interface LeadStaffMember extends LeadPerson { eligible:boolean; open:number; overdue:number; }
export interface LeadStaffResponse { canAssign:boolean; unassigned:number; staff:LeadStaffMember[]; }
export interface AssignLeadsResponse { assigned:number; skipped:number; }
export interface LeadSourcesResponse { sources:string[]; }
export interface ImportLeadsRowError { row:number; field:string; message:string; }
export interface ImportLeadsResponse { dryRun:boolean; ok:boolean; imported:number; summary:{ rows:number; withFollowUp:number }; errors:ImportLeadsRowError[]; }
// SUB-INVITES-02: what the guest's rating page shows; no name beyond the guest's first one.
export interface InviteRatingPageResponse { gymName:string; branchName:string; guestFirstName:string; rated:boolean; }
