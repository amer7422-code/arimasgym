import { createParamDecorator, SetMetadata, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { Permission } from '../common/permissions';
import type { StaffContext } from './staff-scope';

export const IS_PUBLIC = 'auth:isPublic';
export const IS_MEMBER_ROUTE = 'auth:isMemberRoute';
export const REQUIRED_PERMISSIONS = 'auth:requiredPermissions';
export const ALLOW_PASSWORD_CHANGE = 'auth:allowPasswordChange';

// Every route needs a staff access token unless marked @Public() or @MemberRoute().
export const Public = (): MethodDecorator & ClassDecorator => SetMetadata(IS_PUBLIC, true);

// Route for the member app: needs a member access token, not a staff one.
export const MemberRoute = (): MethodDecorator & ClassDecorator => SetMetadata(IS_MEMBER_ROUTE, true);

// Allows only the minimal authenticated routes needed to complete an administrator-forced password change.
export const AllowPasswordChange = (): MethodDecorator => SetMetadata(ALLOW_PASSWORD_CHANGE, true);

// The staff member needs every listed permission (OWNER has all).
export const RequirePermission = (...permissions: Permission[]): MethodDecorator & ClassDecorator =>
  SetMetadata(REQUIRED_PERMISSIONS, permissions);

export type AuthedRequest = Request & { staff?: StaffContext; memberId?: string };

export const CurrentStaff = createParamDecorator((_data: unknown, ctx: ExecutionContext): StaffContext => {
  const staff = ctx.switchToHttp().getRequest<AuthedRequest>().staff;
  if (!staff) throw new Error('CurrentStaff used on a route without staff authentication');
  return staff;
});

export const CurrentMemberId = createParamDecorator((_data: unknown, ctx: ExecutionContext): string => {
  const memberId = ctx.switchToHttp().getRequest<AuthedRequest>().memberId;
  if (!memberId) throw new Error('CurrentMemberId used on a route without member authentication');
  return memberId;
});
