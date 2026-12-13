import { IsBoolean, IsIn, IsString, IsUUID, MaxLength, ValidateIf } from 'class-validator';
export class SetDashboardCustomizationAccessDto {
  @IsIn(['ROLE', 'USER'])
  subjectType!: 'ROLE' | 'USER';

  @IsString()
  @MaxLength(80)
  @ValidateIf((value: SetDashboardCustomizationAccessDto) => value.subjectType === 'USER')
  @IsUUID()
  subjectKey!: string;

  @IsBoolean()
  enabled!: boolean;
}
