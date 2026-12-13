import { Body, Controller, Get, Put } from '@nestjs/common';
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
  @RequirePermission('staff.manage')
  getSettings(@CurrentStaff() staff: StaffContext) {
    return this.service.getSettings(staff);
  }

  @Put('settings')
  @RequirePermission('staff.manage')
  setSetting(@CurrentStaff() staff: StaffContext, @Body() dto: SetDashboardCustomizationAccessDto) {
    return this.service.setSetting(staff, dto);
  }
}
