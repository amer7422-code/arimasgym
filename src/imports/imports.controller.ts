import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { IsBoolean, IsString, IsUUID, MaxLength } from 'class-validator';
import { CurrentStaff, RequirePermission } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import { ImportsService } from './imports.service';
import type { ImportMembersResponse } from './imports.response';

export class ImportMembersDto {
  @IsUUID() branchId!: string;
  @IsBoolean() dryRun!: boolean;
  // The CSV file content as text (UTF-8). Columns: see IMPORT_COLUMNS; registration fields are validated with member settings.
  @IsString() @MaxLength(5_000_000) csv!: string;
}

@Controller('imports')
@RequirePermission('import.run', 'member.write', { scope: 'branch' })
export class ImportsController {
  constructor(private readonly imports: ImportsService) {}

  @Post('members')
  @HttpCode(HttpStatus.OK)
  importMembers(@CurrentStaff() staff: StaffContext, @Body() dto: ImportMembersDto): Promise<ImportMembersResponse> {
    return this.imports.importMembers(staff, dto.branchId, dto.csv, dto.dryRun);
  }
}
