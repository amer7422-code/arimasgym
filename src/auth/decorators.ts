import { applyDecorators, createParamDecorator, SetMetadata, type ExecutionContext } from '@nestjs/common';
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

// How a route uses its permission (SEC-RBAC-01 §5.1), declared next to it and checked against the permission's
// level by a test: 'branch' acts inside the narrowed branch scope; 'org' acts organization-wide and needs an
// organization-level holding; 'mixed' acts in a branch or organization-wide, and its service checks the latter.
export type RouteScope = 'branch' | 'org' | 'mixed';
export const ROUTE_SCOPE = 'auth:routeScope';

// The staff member needs every listed permission (OWNER has all), e.g.
// @RequirePermission('member.write', { scope: 'branch' }).
export const RequirePermission = (...items: (Permission | { scope: RouteScope })[]): MethodDecorator & ClassDecorator => {
  const permissions = items.filter((item): item is Permission => typeof item === 'string');
  const scope = items.find((item): item is { scope: RouteScope } => typeof item === 'object')?.scope;
  return applyDecorators(SetMetadata(REQUIRED_PERMISSIONS, permissions), SetMetadata(ROUTE_SCOPE, scope));
};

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
