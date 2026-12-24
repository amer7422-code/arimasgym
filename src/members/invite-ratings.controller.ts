import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../auth/decorators';
import { InviteRatingsService } from './invite-ratings.service';
import { InviteRatingDto } from './members.dto';
import type { InviteRatingPageResponse } from './leads.response';

const MINUTE_MS = 60_000;

// SUB-INVITES-02: the guest's rating page, opened from the WhatsApp link without signing in.
@Controller('invite-ratings')
export class InviteRatingsController {
  constructor(private readonly ratings: InviteRatingsService) {}

  @Public()
  @Throttle({ default: { limit: 20, ttl: MINUTE_MS } })
  @Get(':token')
  page(@Param('token') token: string): Promise<InviteRatingPageResponse> {
    return this.ratings.page(token);
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: MINUTE_MS } })
  @Post(':token')
  @HttpCode(HttpStatus.NO_CONTENT)
  rate(@Param('token') token: string, @Body() dto: InviteRatingDto): Promise<void> {
    return this.ratings.rate(token, dto);
  }
}
