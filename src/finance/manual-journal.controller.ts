import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { CurrentStaff, RequirePermission } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import { CreateManualJournalDraftDto, RejectManualJournalDto, ReplaceManualJournalLinesDto, ReverseManualJournalDto } from './manual-journal.dto';
import { ManualJournalService } from './manual-journal.service';

@Controller('finance/manual-journals')
export class ManualJournalsController {
  constructor(private readonly journals: ManualJournalService) {}
  @Get()
  @RequirePermission('finance.journal.read', { scope: 'branch' })
  list(@CurrentStaff() staff: StaffContext, @Query('branchId') branchId?: string) { return this.journals.list(staff, branchId); }
  @Post()
  @RequirePermission('finance.journal.create', { scope: 'branch' })
  create(@CurrentStaff() staff: StaffContext, @Body() dto: CreateManualJournalDraftDto) { return this.journals.create(staff, dto); }
  @Put(':id/lines')
  @RequirePermission('finance.journal.create', { scope: 'branch' })
  replaceLines(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReplaceManualJournalLinesDto) { return this.journals.replaceLines(staff, id, dto); }
  @Post(':id/submit')
  @RequirePermission('finance.journal.submit', { scope: 'branch' })
  submit(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string) { return this.journals.submit(staff, id); }
  @Post(':id/approve')
  @RequirePermission('finance.journal.approve', { scope: 'branch' })
  approve(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string) { return this.journals.approve(staff, id); }
  @Post(':id/reject')
  @RequirePermission('finance.journal.reject', { scope: 'branch' })
  reject(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RejectManualJournalDto) { return this.journals.reject(staff, id, dto); }
  @Post(':id/post')
  @RequirePermission('finance.journal.post', { scope: 'branch' })
  post(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string) { return this.journals.post(staff, id); }
  @Post(':id/reverse')
  @RequirePermission('finance.journal.reverse', { scope: 'branch' })
  reverse(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReverseManualJournalDto) { return this.journals.reverse(staff, id, dto); }
}
