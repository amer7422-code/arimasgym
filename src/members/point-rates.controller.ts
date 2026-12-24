import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { CurrentStaff, RequirePermission } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import { CreatePointRateDto, UpdatePointRateDto } from './members.dto';
import type { PointRateResponse, PointRatesResponse } from './members.response';
import { PointRatesService } from './point-rates.service';

// SUB-POINTS-01: the "points = amount" rates of Settings → Subscription settings → 12, with the settings' own permission.
@Controller('subscription-settings/point-rates')
@RequirePermission('subscription.settings.manage', { scope: 'org' })
export class PointRatesController {
  constructor(private readonly rates: PointRatesService) {}

  @Get()
  list(): Promise<PointRatesResponse> {
    return this.rates.list();
  }

  @Post()
  create(@CurrentStaff() staff: StaffContext, @Body() dto: CreatePointRateDto): Promise<PointRateResponse> {
    return this.rates.create(staff, dto);
  }

  @Patch(':id')
  update(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePointRateDto): Promise<PointRateResponse> {
    return this.rates.update(staff, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.rates.remove(staff, id);
  }
}
