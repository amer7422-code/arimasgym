import { createParamDecorator, SetMetadata, type ExecutionContext } from '@nestjs/common';
import type { StaffRole } from '@prisma/client';
import type { Request } from 'express';
import type { StaffContext } from './staff-scope';

export const IS_PUBLIC = 'auth:isPublic';
export const REQUIRED_ROLES = 'auth:requiredRoles';

// Every route needs a staff access token unless marked @Public().
export const Public = (): MethodDecorator & ClassDecorator => SetMetadata(IS_PUBLIC, true);

// OWNER always passes; otherwise the staff member needs one of these roles.
export const Roles = (...roles: StaffRole[]): MethodDecorator & ClassDecorator => SetMetadata(REQUIRED_ROLES, roles);

export type AuthedRequest = Request & { staff?: StaffContext };

export const CurrentStaff = createParamDecorator((_data: unknown, ctx: ExecutionContext): StaffContext => {
  const staff = ctx.switchToHttp().getRequest<AuthedRequest>().staff;
  if (!staff) throw new Error('CurrentStaff used on a route without authentication');
  return staff;
});
