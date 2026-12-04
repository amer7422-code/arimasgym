import { IsString, MaxLength, MinLength } from 'class-validator';

export class StaffLoginDto {
  // Phone in E.164 (+249...) or email.
  @IsString()
  @MinLength(3)
  @MaxLength(254)
  login!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  password!: string;
}

export class RefreshTokenDto {
  @IsString()
  @MinLength(20)
  @MaxLength(200)
  refreshToken!: string;
}
