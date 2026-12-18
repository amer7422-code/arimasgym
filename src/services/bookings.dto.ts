import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize, IsArray, IsBoolean, IsIn, IsOptional, IsString, IsUUID, Length, Matches, MaxLength, ValidateNested,
} from 'class-validator';
import type { PaymentMethod, ServiceBookingStatus } from '@prisma/client';
import { MONEY_PATTERN } from '../common/money';

// SRV-02: bookings.
const clean = ({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const METHODS: PaymentMethod[] = ['CASH', 'CARD', 'BANK_TRANSFER', 'MOBILE_WALLET'];
const STATUSES: ServiceBookingStatus[] = ['PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED', 'NO_SHOW'];

export class AvailabilityQueryDto {
  @IsUUID() branchId!: string;
  @IsUUID() serviceId!: string;
  @Matches(DATE) date!: string;
  @IsOptional() @IsUUID() specialistId?: string;
}

export class BookingsQueryDto {
  @IsUUID() branchId!: string;
  // One day (the booking's local date at the branch).
  @Matches(DATE) date!: string;
  @IsOptional() @IsIn(STATUSES) status?: ServiceBookingStatus;
  @IsOptional() @IsUUID() serviceId?: string;
  @IsOptional() @IsUUID() specialistId?: string;
}

export class MemberBookingsQueryDto {
  @IsUUID() branchId!: string;
}

export class SpecialistsQueryDto {
  @IsUUID() branchId!: string;
}

export class BookingPaymentDto {
  @IsIn(METHODS) method!: PaymentMethod;
  @Matches(MONEY_PATTERN, { message: 'amount must be a decimal string like "15000.00"' }) amount!: string;
  @IsOptional() @IsString() @MaxLength(100) reference?: string;
}

export class WalkInDto {
  @IsString() @Transform(clean) @Length(2, 120) fullName!: string;
  @IsString() @MaxLength(30) phone!: string;
}

export class CreateBookingDto {
  @IsUUID() branchId!: string;
  @IsUUID() serviceId!: string;
  @Matches(DATE) date!: string;
  @Matches(TIME) start!: string;
  // A member, or a walk-in (recorded as a lead); exactly one.
  @IsOptional() @IsUUID() memberId?: string;
  @IsOptional() @ValidateNested() @Type(() => WalkInDto) walkIn?: WalkInDto;
  @IsOptional() @IsUUID() specialistId?: string;
  // A free unit from this subscription of the member (a package that includes the service).
  @IsOptional() @IsUUID() subscriptionId?: string;
  @IsOptional() @Matches(MONEY_PATTERN) discount?: string;
  @IsOptional() @IsString() @Transform(clean) @MaxLength(300) note?: string;
  // Up to five parts; together they pay the whole booking. Empty: paid at arrival (when Settings allow it).
  @IsOptional() @IsArray() @ArrayMaxSize(5) @ValidateNested({ each: true }) @Type(() => BookingPaymentDto) payments?: BookingPaymentDto[];
}

export class PayBookingDto {
  @IsArray() @ArrayMaxSize(5) @ValidateNested({ each: true }) @Type(() => BookingPaymentDto) payments!: BookingPaymentDto[];
}

export class CompleteBookingDto {
  // True: the customer did not come. A free unit is still used (owner decision 2).
  @IsOptional() @IsBoolean() noShow?: boolean;
}

// SRV-04: confirming an app booking; with the pay-when-booking rule on, the payment comes with the confirmation.
export class ConfirmBookingDto {
  @IsOptional() @IsArray() @ArrayMaxSize(5) @ValidateNested({ each: true }) @Type(() => BookingPaymentDto) payments?: BookingPaymentDto[];
}

// SRV-04: what a member sends from the app.
export class MemberBookingDto {
  @IsUUID() serviceId!: string;
  @Matches(DATE) date!: string;
  @Matches(TIME) start!: string;
  @IsOptional() @IsUUID() specialistId?: string;
  // Use a free unit from this subscription of the member's.
  @IsOptional() @IsUUID() subscriptionId?: string;
  @IsOptional() @IsString() @Transform(clean) @Length(1, 300) note?: string;
}

export class MemberCancelBookingDto {
  @IsOptional() @IsString() @Transform(clean) @Length(3, 300) reason?: string;
}

export class MemberAvailabilityQueryDto {
  @Matches(DATE) date!: string;
  @IsOptional() @IsUUID() specialistId?: string;
}

export class CancelBookingDto {
  @IsString() @Transform(clean) @Length(3, 300) reason!: string;
  // A paid member booking: give the money back (true) or keep it on the member's balance (false, the default).
  // A walk-in's money always goes back.
  @IsOptional() @IsBoolean() refund?: boolean;
}

// SRV-03: extra freeze days sold for a subscription, paid in full.
export class SellFreezeDaysDto {
  @IsUUID() branchId!: string;
  @IsUUID() serviceId!: string;
  @IsOptional() @Matches(MONEY_PATTERN) discount?: string;
  @IsArray() @ArrayMaxSize(5) @ValidateNested({ each: true }) @Type(() => BookingPaymentDto) payments!: BookingPaymentDto[];
}

// SRV-03: a period report of bookings.
export class BookingsReportQueryDto {
  @IsUUID() branchId!: string;
  @Matches(DATE) from!: string;
  @Matches(DATE) to!: string;
}

export class SetSpecialistsDto {
  @IsArray() @ArrayMaxSize(50) @IsUUID('all', { each: true }) userIds!: string[];
}
