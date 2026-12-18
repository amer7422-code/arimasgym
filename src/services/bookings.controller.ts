import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { CurrentStaff, RequirePermission } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import { Idempotent } from '../common/idempotency';
import {
  AvailabilityQueryDto, BookingsQueryDto, BookingsReportQueryDto, CancelBookingDto, ConfirmBookingDto, CompleteBookingDto, CreateBookingDto, MemberBookingsQueryDto, PayBookingDto,
  SetSpecialistsDto, SpecialistsQueryDto,
} from './bookings.dto';
import { BookingsService, type AvailabilityResponse, type BookingResponse, type BookingsReportResponse } from './bookings.service';
import { BranchQueryDto } from './services.dto';

// SRV-02: bookings. Reading a list and completing are open to any staff member here because a specialist reaches them
// with service.booking.own and everyone else with service.booking.read / .complete; the service checks which applies.

@Controller('service-bookings')
export class ServiceBookingsController {
  constructor(private readonly bookings: BookingsService) {}

  @Get()
  list(@CurrentStaff() actor: StaffContext, @Query() q: BookingsQueryDto): Promise<BookingResponse[]> {
    return this.bookings.list(actor, q);
  }

  @Get('counts')
  counts(@CurrentStaff() actor: StaffContext, @Query() q: BranchQueryDto): Promise<{ today: number; upcoming: number }> {
    return this.bookings.counts(actor, q.branchId);
  }

  // SRV-03: service.booking.read is checked in the service as well.
  @Get('report') @RequirePermission('report.view', { scope: 'branch' })
  report(@CurrentStaff() actor: StaffContext, @Query() q: BookingsReportQueryDto): Promise<BookingsReportResponse> {
    return this.bookings.report(actor, q);
  }

  @Get('availability') @RequirePermission('service.booking.manage', { scope: 'branch' })
  availability(@CurrentStaff() actor: StaffContext, @Query() q: AvailabilityQueryDto): Promise<AvailabilityResponse> {
    return this.bookings.availability(actor, q);
  }

  @Get(':id')
  get(@CurrentStaff() actor: StaffContext, @Param('id', ParseUUIDPipe) id: string): Promise<BookingResponse> {
    return this.bookings.get(actor, id);
  }

  @Post() @Idempotent() @RequirePermission('service.booking.manage', { scope: 'branch' })
  create(@CurrentStaff() actor: StaffContext, @Body() dto: CreateBookingDto): Promise<BookingResponse> {
    return this.bookings.create(actor, dto);
  }

  @Post(':id/confirm') @HttpCode(HttpStatus.OK) @RequirePermission('service.booking.manage', { scope: 'branch' })
  confirm(@CurrentStaff() actor: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ConfirmBookingDto): Promise<BookingResponse> {
    return this.bookings.confirm(actor, id, dto);
  }

  @Post(':id/payments') @Idempotent() @RequirePermission('service.booking.manage', { scope: 'branch' })
  pay(@CurrentStaff() actor: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: PayBookingDto): Promise<BookingResponse> {
    return this.bookings.pay(actor, id, dto);
  }

  @Post(':id/complete') @HttpCode(HttpStatus.OK)
  complete(@CurrentStaff() actor: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CompleteBookingDto): Promise<BookingResponse> {
    return this.bookings.complete(actor, id, dto);
  }

  // Unpaid: service.booking.manage; paid: service.booking.refund (checked in the service).
  @Post(':id/cancel') @HttpCode(HttpStatus.OK)
  cancel(@CurrentStaff() actor: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelBookingDto): Promise<BookingResponse> {
    return this.bookings.cancel(actor, id, dto);
  }
}

@Controller()
export class ServiceSpecialistsController {
  constructor(private readonly bookings: BookingsService) {}

  @Get('services/:id/specialists') @RequirePermission('service.read', { scope: 'branch' })
  specialists(@CurrentStaff() actor: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Query() q: SpecialistsQueryDto): Promise<{ id: string; fullName: string | null }[]> {
    return this.bookings.specialists(actor, id, q.branchId);
  }

  @Get('services/:id/specialist-ids') @RequirePermission('service.read', { scope: 'branch' })
  specialistIds(@CurrentStaff() actor: StaffContext, @Param('id', ParseUUIDPipe) id: string): Promise<{ serviceId: string; userIds: string[]; candidates: { id: string; fullName: string | null }[] }> {
    return this.bookings.getSpecialists(actor, id);
  }

  @Put('services/:id/specialists') @RequirePermission('service.manage', { scope: 'mixed' })
  setSpecialists(@CurrentStaff() actor: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SetSpecialistsDto): Promise<{ serviceId: string; userIds: string[] }> {
    return this.bookings.setSpecialists(actor, id, dto.userIds);
  }

  @Get('members/:id/service-bookings') @RequirePermission('service.booking.read', { scope: 'branch' })
  forMember(@CurrentStaff() actor: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Query() q: MemberBookingsQueryDto): Promise<BookingResponse[]> {
    return this.bookings.forMember(actor, id, q.branchId);
  }
}
