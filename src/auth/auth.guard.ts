import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { StaffRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { IS_PUBLIC, REQUIRED_ROLES, type AuthedRequest } from './decorators';
import { hasAnyRole, resolveStaffContext } from './staff-scope';
import { STAFF_AUDIENCE, type AccessTokenPayload } from './tokens.service';

// Global guard. The token proves identity; status, roles and branches are
// read from the database on every request, so disabling a user or removing
// an assignment takes effect immediately rather than when the token expires.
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

    const request = context.switchToHttp().getRequest<AuthedRequest>();
    const [scheme, token] = (request.headers.authorization ?? '').split(' ');
    if (scheme !== 'Bearer' || !token) throw new UnauthorizedException();

    let payload: AccessTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<AccessTokenPayload>(token, { audience: STAFF_AUDIENCE, algorithms: ['HS256'] });
    } catch {
      throw new UnauthorizedException();
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, status: true, staffAssignments: { select: { role: true, branchId: true } } },
    });
    if (!user || user.status !== 'ACTIVE' || user.staffAssignments.length === 0) throw new UnauthorizedException();

    const staff = resolveStaffContext(user.id, user.staffAssignments);
    const required = this.reflector.getAllAndOverride<StaffRole[] | undefined>(REQUIRED_ROLES, targets);
    if (required && required.length > 0 && !hasAnyRole(staff, required)) throw new ForbiddenException();

    request.staff = staff;
    return true;
  }
}
