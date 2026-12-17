import { Body, Controller, Get, HttpCode, HttpStatus, Post, Put } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsString, Matches, MaxLength } from 'class-validator';
import { PHOTO_MAX_LENGTH, PHOTO_PATTERN } from '../enrollment/eligibility';
import { CurrentMemberId, MemberRoute, Public } from '../auth/decorators';
import { RefreshTokenDto } from '../auth/dto';
import type { TokenPair } from '../auth/tokens.service';
import { MemberAppService } from './member-app.service';
import type { MemberAppPackageCard, MemberAppPhotoResponse, MemberAppProfileResponse, MemberQrResponse, MemberVisitResponse } from './member-app.response';

export class OtpRequestDto {
  @IsString() @MaxLength(30) phone!: string;
}

export class OtpVerifyDto {
  @IsString() @MaxLength(30) phone!: string;
  @Matches(/^\d{6}$/) code!: string;
}

// MEM-APP-PHOTO: the same picture format staff upload (PNG, JPEG or WebP as a data URL, about 90 KB at most).
export class MemberAppPhotoDto {
  @IsString() @MaxLength(PHOTO_MAX_LENGTH) @Matches(PHOTO_PATTERN, { message: 'image must be a PNG, JPEG or WebP data URL' }) image!: string;
}

const MINUTE_MS = 60_000;

// API for the member app (Flutter, later). Separate token audience from staff.
@Controller('member')
export class MemberAppController {
  constructor(private readonly app: MemberAppService) {}

  @Public()
  @Throttle({ default: { limit: 5, ttl: MINUTE_MS } })
  @Post('auth/otp/request')
  @HttpCode(HttpStatus.ACCEPTED)
  async requestCode(@Body() dto: OtpRequestDto): Promise<{ status: 'sent_if_member' }> {
    await this.app.requestCode(dto.phone);
    return { status: 'sent_if_member' };
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: MINUTE_MS } })
  @Post('auth/otp/verify')
  @HttpCode(HttpStatus.OK)
  verify(@Body() dto: OtpVerifyDto): Promise<TokenPair> {
    return this.app.verifyCode(dto.phone, dto.code);
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: MINUTE_MS } })
  @Post('auth/refresh')
  @HttpCode(HttpStatus.OK)
  refresh(@Body() dto: RefreshTokenDto): Promise<TokenPair> {
    return this.app.refresh(dto.refreshToken);
  }

  @Public()
  @Post('auth/logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(@Body() dto: RefreshTokenDto): Promise<void> {
    await this.app.logout(dto.refreshToken);
  }

  @MemberRoute()
  @Get('me')
  me(@CurrentMemberId() memberId: string): Promise<MemberAppProfileResponse> {
    return this.app.profile(memberId);
  }

  @MemberRoute()
  @Get('packages')
  packages(@CurrentMemberId() memberId: string): Promise<MemberAppPackageCard[]> {
    return this.app.packages(memberId);
  }

  // A fresh single-use entry code, valid 60 seconds. The app refreshes it.
  @MemberRoute()
  @Get('me/qr')
  qr(@CurrentMemberId() memberId: string): MemberQrResponse {
    return this.app.qr(memberId);
  }

  // MEM-APP-PHOTO: the member's photo, and changing it when the club allows it.
  @MemberRoute()
  @Get('me/photo')
  photo(@CurrentMemberId() memberId: string): Promise<MemberAppPhotoResponse> {
    return this.app.photo(memberId);
  }

  @MemberRoute()
  @Throttle({ default: { limit: 10, ttl: MINUTE_MS } })
  @Put('me/photo')
  setPhoto(@CurrentMemberId() memberId: string, @Body() dto: MemberAppPhotoDto): Promise<MemberAppPhotoResponse> {
    return this.app.setPhoto(memberId, dto.image);
  }

  @MemberRoute()
  @Get('me/visits')
  visits(@CurrentMemberId() memberId: string): Promise<MemberVisitResponse[]> {
    return this.app.visits(memberId);
  }
}
