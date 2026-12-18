import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { CurrentMemberId, MemberRoute } from '../auth/decorators';
import { Idempotent } from '../common/idempotency';
import { MemberAvailabilityQueryDto, MemberBookingDto, MemberCancelBookingDto } from './bookings.dto';
import { BookingsService, type AvailabilityResponse, type BookingResponse, type MemberAppServiceResponse } from './bookings.service';

const MINUTE_MS = 60_000;

// SRV-04: booking services in the member app. Everything is refused until the owner turns on "booking in the app" in
// Settings > الخدمات والحجوزات; a booking made here waits for reception (owner's recommendation 5).
@Controller('member')
@MemberRoute()
export class MemberBookingsController {
  constructor(private readonly bookings: BookingsService) {}

  @Get('services')
  services(@CurrentMemberId() memberId: string): Promise<MemberAppServiceResponse[]> {
    return this.bookings.memberServices(memberId);
  }

  @Get('services/:id/specialists')
  specialists(@CurrentMemberId() memberId: string, @Param('id', ParseUUIDPipe) id: string): Promise<{ id: string; fullName: string | null }[]> {
    return this.bookings.memberSpecialists(memberId, id);
  }

  @Get('services/:id/availability')
  availability(@CurrentMemberId() memberId: string, @Param('id', ParseUUIDPipe) id: string, @Query() q: MemberAvailabilityQueryDto): Promise<AvailabilityResponse> {
    return this.bookings.memberAvailability(memberId, id, q);
  }

  @Get('service-bookings')
  list(@CurrentMemberId() memberId: string): Promise<BookingResponse[]> {
    return this.bookings.memberBookings(memberId);
  }

  @Post('service-bookings') @Idempotent() @Throttle({ default: { limit: 10, ttl: MINUTE_MS } })
  create(@CurrentMemberId() memberId: string, @Body() dto: MemberBookingDto): Promise<BookingResponse> {
    return this.bookings.memberCreate(memberId, dto);
  }

  @Post('service-bookings/:id/cancel') @HttpCode(HttpStatus.OK)
  cancel(@CurrentMemberId() memberId: string, @Param('id', ParseUUIDPipe) id: string, @Body() dto: MemberCancelBookingDto): Promise<BookingResponse> {
    return this.bookings.memberCancel(memberId, id, dto);
  }
}
