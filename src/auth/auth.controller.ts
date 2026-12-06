import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { AuthService, type MeResponse } from './auth.service';
import { AllowPasswordChange, CurrentStaff, Public } from './decorators';
import { ChangePasswordDto, RefreshTokenDto, StaffLoginDto } from './dto';
import type { StaffContext } from './staff-scope';
import type { TokenPair } from './tokens.service';

const MINUTE_MS = 60_000;

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  // 5 attempts per minute per client IP.
  @Public()
  @Throttle({ default: { limit: 5, ttl: MINUTE_MS } })
  @Post('staff/login')
  @HttpCode(HttpStatus.OK)
  login(@Body() body: StaffLoginDto, @Req() req: Request): Promise<TokenPair> {
    return this.auth.staffLogin(body.login, body.password, req.ip);
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: MINUTE_MS } })
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  refresh(@Body() body: RefreshTokenDto): Promise<TokenPair> {
    return this.auth.refresh(body.refreshToken);
  }

  // Ends the session the refresh token belongs to. Always 204, even for unknown tokens.
  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(@Body() body: RefreshTokenDto): Promise<void> {
    await this.auth.logout(body.refreshToken);
  }

  @AllowPasswordChange()
  @Throttle({ default: { limit: 5, ttl: MINUTE_MS } })
  @Post('password')
  @HttpCode(HttpStatus.NO_CONTENT)
  async changePassword(@CurrentStaff() staff: StaffContext, @Body() body: ChangePasswordDto): Promise<void> {
    await this.auth.changePassword(staff, body.currentPassword, body.newPassword);
  }

  @AllowPasswordChange()
  @Get('me')
  me(@CurrentStaff() staff: StaffContext): Promise<MeResponse> {
    return this.auth.me(staff);
  }
}
