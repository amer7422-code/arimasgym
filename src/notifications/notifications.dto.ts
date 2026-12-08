import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import type { NotificationCategory } from '@prisma/client';

const CATEGORIES: NotificationCategory[] = ['OPERATIONS', 'SECURITY', 'MEMBERSHIP', 'FINANCE', 'SYSTEM'];

export class ListNotificationsDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(1_000_000) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
  @IsOptional() @Transform(({ value }) => value === true || value === 'true') @IsBoolean() unreadOnly?: boolean;
  @IsOptional() @IsIn(CATEGORIES) category?: NotificationCategory;
}

export class NotificationPreferenceDto {
  @IsIn(CATEGORIES) category!: NotificationCategory;
  @IsBoolean() enabled!: boolean;
}

export class NotificationRecipientIdDto {
  @IsUUID() id!: string;
}
