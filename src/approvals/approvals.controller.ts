import { Controller, Get, Query } from '@nestjs/common';
import { CurrentStaff } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import { ApprovalsQueryDto } from './approvals.dto';
import type { ApprovalsResponse } from './approvals.response';
import { ApprovalsService } from './approvals.service';

// APPROVALS-01: any signed-in staff member may open the approvals center; each request is shown only to the staff
// who may decide it (or who sent it), per branch. The decisions go to each feature's own routes.
@Controller('approvals')
export class ApprovalsController {
  constructor(private readonly approvals: ApprovalsService) {}

  @Get()
  list(
    @CurrentStaff() staff: StaffContext,
    @Query() query: ApprovalsQueryDto,
  ): Promise<ApprovalsResponse> {
    return this.approvals.list(staff, query);
  }
}
