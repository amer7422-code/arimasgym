import { Injectable, UnauthorizedException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { parseLoginIdentifier } from './identity';
import { DUMMY_PASSWORD_HASH, verifyPassword } from './password';
import type { StaffContext } from './staff-scope';
import { TokensService, type TokenPair } from './tokens.service';

export interface MeResponse {
  id: string;
  phone: string;
  email: string | null;
  roles: StaffContext['roles'];
  branchScope: StaffContext['branchScope'];
  assignments: { role: string; branch: { id: string; code: string; name: string } | null }[];
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokensService,
    private readonly audit: AuditService,
  ) {}

  // Every failure returns the same 401 so the response does not reveal
  // whether the account exists, is disabled or has no staff role.
  async staffLogin(login: string, password: string, ip: string | undefined): Promise<TokenPair> {
    const identifier = parseLoginIdentifier(login);
    const where =
      identifier.kind === 'phone' ? { phone: identifier.phone } : identifier.kind === 'email' ? { email: identifier.email } : null;

    const user = where
      ? await this.prisma.user.findUnique({
          where,
          select: { id: true, status: true, passwordHash: true, _count: { select: { staffAssignments: true } } },
        })
      : null;

    const passwordOk = await verifyPassword(password, user?.passwordHash ?? DUMMY_PASSWORD_HASH);
    const allowed = !!user && passwordOk && user.status === 'ACTIVE' && user._count.staffAssignments > 0;

    if (!allowed) {
      await this.audit.record({
        action: 'STAFF_LOGIN_FAILED',
        entity: 'user',
        entityId: user?.id ?? null,
        data: { ip: ip ?? null, reason: !user ? 'unknown_identifier' : !passwordOk ? 'bad_password' : 'not_allowed' },
      });
      throw new UnauthorizedException();
    }

    await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    await this.audit.record({ action: 'STAFF_LOGIN_SUCCEEDED', entity: 'user', entityId: user.id, actorUserId: user.id, data: { ip: ip ?? null } });
    return this.tokens.issueForNewLogin(user.id);
  }

  refresh(refreshToken: string): Promise<TokenPair> {
    return this.tokens.rotate(refreshToken);
  }

  logout(refreshToken: string): Promise<void> {
    return this.tokens.revokeByToken(refreshToken);
  }

  async me(staff: StaffContext): Promise<MeResponse> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: staff.userId },
      select: {
        id: true,
        phone: true,
        email: true,
        staffAssignments: {
          select: { role: true, branch: { select: { id: true, code: true, name: true } } },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    return {
      id: user.id,
      phone: user.phone,
      email: user.email,
      roles: staff.roles,
      branchScope: staff.branchScope,
      assignments: user.staffAssignments,
    };
  }
}
