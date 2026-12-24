import {
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import {
  APPROVAL_STATUSES,
  APPROVAL_TYPES,
  type ApprovalStatus,
  type ApprovalType,
} from './approvals.response';

// APPROVALS-01: the approvals center's tab, type, search and dates (owner's screen, 2026-12-24).
export class ApprovalsQueryDto {
  @IsOptional() @IsIn(APPROVAL_STATUSES) status?: ApprovalStatus;
  @IsOptional() @IsIn(APPROVAL_TYPES) type?: ApprovalType;
  // A name (member or employee), a member number, or the start of the request number.
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'from must be YYYY-MM-DD' })
  from?: string;
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'to must be YYYY-MM-DD' })
  to?: string;
}
