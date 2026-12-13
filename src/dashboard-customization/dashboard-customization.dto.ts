import { IsBoolean, IsIn, IsString, MaxLength } from 'class-validator';
export class SetDashboardCustomizationAccessDto {
  @IsIn(['ROLE', 'USER'])
  subjectType!: 'ROLE' | 'USER';

  @IsString()
  @MaxLength(80)
  subjectKey!: string;

  @IsBoolean()
  enabled!: boolean;
}
