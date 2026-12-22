import { Body, Controller, Get, Param, Put } from '@nestjs/common';
import { CurrentStaff } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import { UpdateScreenLayoutDto } from './screen-layouts.dto';
import { ScreenLayoutsService } from './screen-layouts.service';

// UI-KIT-02: which fields, buttons and columns each screen shows, and which fields must be filled.
@Controller('screen-layouts')
export class ScreenLayoutsController {
  constructor(private readonly layouts: ScreenLayoutsService) {}

  // Every staff screen reads its layout to know what to show.
  @Get()
  list(@CurrentStaff() actor: StaffContext) { return this.layouts.list(actor); }

  // The service checks the screen's own settings permission (organization-wide), as each screen has its own.
  @Put(':screen')
  update(@CurrentStaff() actor: StaffContext, @Param('screen') screen: string, @Body() dto: UpdateScreenLayoutDto) { return this.layouts.update(actor, screen, dto); }
}
