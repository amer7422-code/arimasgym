import type { LeadStatus } from '@prisma/client';
import type { PageResult } from '../common/pagination';
import type { MemberListItem } from './members.response';
export interface LeadResponse { id:string; branchId:string; fullName:string; phone:string; source:string|null; status:LeadStatus; nextFollowUpAt:Date|null; notes:string|null; convertedMemberId:string|null; referredByMemberId:string|null; createdById:string|null; createdAt:Date; updatedAt:Date; }
export interface LeadFollowUpResponse { id:string; leadId:string; note:string; createdById:string|null; createdAt:Date; }
export interface LeadListItem extends LeadResponse { followUps:LeadFollowUpResponse[]; }
export type LeadPageResponse = PageResult<LeadListItem>;
export interface LeadWithFollowUpsResponse extends LeadResponse { followUps:LeadFollowUpResponse[]; }
export type LeadConversionResponse = MemberListItem;
