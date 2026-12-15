import { Body, Controller, Delete, Get, Put, Query } from '@nestjs/common';
import { CurrentStaff, RequirePermission } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import { SetDashboardCustomizationAccessDto } from './dashboard-customization.dto';
import { DashboardCustomizationService } from './dashboard-customization.service';

@Controller('dashboard-customization')
export class DashboardCustomizationController {
  constructor(private readonly service: DashboardCustomizationService) {}

  @Get('access')
  getAccess(@CurrentStaff() staff: StaffContext) {
    return this.service.getAccess(staff);
  }

  @Get('settings')
  @RequirePermission('staff.manage', { scope: 'branch' })
  getSettings(@CurrentStaff() staff: StaffContext) {
    return this.service.getSettings(staff);
  }

  @Delete('settings')
  @RequirePermission('staff.manage', { scope: 'branch' })
  deleteSetting(@CurrentStaff() staff: StaffContext, @Query('subjectType') subjectType: 'ROLE' | 'USER', @Query('subjectKey') subjectKey: string) {
    return this.service.deleteSetting(staff, subjectType, subjectKey);
  }

  @Put('settings')
  @RequirePermission('staff.manage', { scope: 'branch' })
  setSetting(@CurrentStaff() staff: StaffContext, @Body() dto: SetDashboardCustomizationAccessDto) {
    return this.service.setSetting(staff, dto);
  }
}
