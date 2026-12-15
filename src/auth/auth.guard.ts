import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Permission } from '../common/permissions';
import { currentStore } from '../common/request-context';
import { PrismaService } from '../prisma/prisma.service';
import { ALLOW_PASSWORD_CHANGE, IS_MEMBER_ROUTE, IS_PUBLIC, REQUIRED_PERMISSIONS, ROUTE_SCOPE, type AuthedRequest, type RouteScope } from './decorators';
import { ASSIGNMENT_RESOLUTION_SELECT, resolveWithSettings } from './staff-loader';
import { hasPermission, holdsAtOrganizationLevel, narrowScopeToPermissions } from './staff-scope';
import { MEMBER_AUDIENCE, STAFF_AUDIENCE, type AccessTokenPayload } from './tokens.service';

// Global guard. The token proves identity; status, roles, branches (staff) and
// member status are read from the database on every request, so disabling an
// account or removing an assignment takes effect immediately.
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;
    const memberRoute = this.reflector.getAllAndOverride<boolean>(IS_MEMBER_ROUTE, targets) === true;

    const request = context.switchToHttp().getRequest<AuthedRequest>();
    const [scheme, token] = (request.headers.authorization ?? '').split(' ');
    if (scheme !== 'Bearer' || !token) throw new UnauthorizedException();

    let payload: AccessTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<AccessTokenPayload>(token, {
        audience: memberRoute ? MEMBER_AUDIENCE : STAFF_AUDIENCE,
        algorithms: ['HS256'],
      });
    } catch {
      throw new UnauthorizedException();
    }

    if (memberRoute) {
      const member = await this.prisma.member.findUnique({
        where: { userId: payload.sub },
        select: { id: true, status: true, user: { select: { status: true, sessionVersion: true } } },
      });
      if (!member || member.status !== 'ACTIVE' || !member.user || member.user.status !== 'ACTIVE') throw new UnauthorizedException();
      if (typeof payload.sv !== 'number' || payload.sv !== member.user.sessionVersion) throw new UnauthorizedException();
      request.memberId = member.id;
      const store = currentStore();
      if (store) store.memberId = member.id;
      return true;
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, status: true, mustChangePassword: true, sessionVersion: true, staffAssignments: { select: ASSIGNMENT_RESOLUTION_SELECT } },
    });
    if (!user || user.status !== 'ACTIVE' || user.staffAssignments.length === 0) throw new UnauthorizedException();

    if (typeof payload.sv !== 'number' || payload.sv !== user.sessionVersion) throw new UnauthorizedException();

    const allowPasswordChange = this.reflector.getAllAndOverride<boolean>(ALLOW_PASSWORD_CHANGE, targets) === true;
    if (user.mustChangePassword && !allowPasswordChange) throw new ForbiddenException('Password change required');

    // Role settings are read with the assignments on every request (SEC-RBAC-01 §5.4).
    const resolved = await resolveWithSettings(this.prisma, user.id, user.staffAssignments);
    const required = this.reflector.getAllAndOverride<Permission[] | undefined>(REQUIRED_PERMISSIONS, targets) ?? [];
    if (!required.every((permission) => hasPermission(resolved, permission))) throw new ForbiddenException();
    // Permissions are per branch: for this request, only branches where every required permission is held.
    const staff = narrowScopeToPermissions(resolved, required);
    if (staff.branchScope.kind === 'some' && staff.branchScope.branchIds.length === 0) throw new ForbiddenException();
    // An organization-wide route needs an organization-level holding; branch grants never reach it (§5.1).
    const scope = this.reflector.getAllAndOverride<RouteScope | undefined>(ROUTE_SCOPE, targets);
    if (scope === 'org' && !required.every((permission) => holdsAtOrganizationLevel(resolved, permission))) throw new ForbiddenException();

    request.staff = staff;
    const store = currentStore();
    if (store) store.staff = staff;
    return true;
  }
}
