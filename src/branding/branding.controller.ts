import { Body, Controller, Get, Put } from '@nestjs/common';
import { CurrentStaff, RequirePermission } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import { UpdateBrandingDto, type BrandingResponse } from './branding.dto';
import { BrandingService } from './branding.service';

@Controller('settings/branding')
export class BrandingController {
  constructor(private readonly branding: BrandingService) {}

  // Every signed-in staff member reads the identity, since every screen shows it.
  @Get()
  get(): Promise<BrandingResponse> {
    return this.branding.get();
  }

  @Put()
  @RequirePermission('branding.manage', { scope: 'org' })
  update(@CurrentStaff() staff: StaffContext, @Body() dto: UpdateBrandingDto): Promise<BrandingResponse> {
    return this.branding.update(staff, dto);
  }
}
