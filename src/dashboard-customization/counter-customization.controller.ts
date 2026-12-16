import { BadRequestException, Body, Controller, Get, Param, Put } from '@nestjs/common';
import { CurrentStaff } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import { CounterCustomizationService } from './counter-customization.service';
import { SetCounterCustomizationDto, type CounterPage } from './counter-customization.dto';

@Controller('counter-customization')
export class CounterCustomizationController {
  constructor(private readonly service: CounterCustomizationService) {}

  @Get(':page')
  get(@CurrentStaff() staff: StaffContext, @Param('page') page: CounterPage) {
    if (page !== 'subscriptions' && page !== 'packages') throw new BadRequestException('Unknown counter page');
    return this.service.get(staff, page);
  }

  @Put()
  save(@CurrentStaff() staff: StaffContext, @Body() dto: SetCounterCustomizationDto) {
    return this.service.save(staff, dto);
  }
}
