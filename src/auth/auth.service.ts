import { Injectable, UnauthorizedException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { parseLoginIdentifier } from './identity';
import { DUMMY_PASSWORD_HASH, hashPassword, needsRehash, verifyPassword } from './password';
import type { StaffContext } from './staff-scope';
import { TokensService, type TokenPair } from './tokens.service';

export interface MeResponse {
  id: string;
  phone: string;
  email: string | null;
  fullName: string | null;
  mustChangePassword: boolean;
  roles: StaffContext['roles'];
  permissions: string[];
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
          select: { id: true, status: true, passwordHash: true, staffAssignments: { select: { branchId: true, role: true } } },
        })
      : null;

    const passwordOk = await verifyPassword(password, user?.passwordHash ?? DUMMY_PASSWORD_HASH);
    const allowed = !!user && passwordOk && user.status === 'ACTIVE' && user.staffAssignments.length > 0;

    if (!allowed) {
      await this.audit.record({
        action: 'STAFF_LOGIN_FAILED',
        entity: 'user',
        entityId: user?.id ?? null,
        actorUserId: user?.id ?? null,
        branchId: user?.staffAssignments.find((assignment) => assignment.branchId !== null)?.branchId ?? null,
        actorRoles: user?.staffAssignments.map((assignment) => assignment.role) ?? [],
        data: { ip: ip ?? null, reason: !user ? 'unknown_identifier' : !passwordOk ? 'bad_password' : 'not_allowed' },
      });
      throw new UnauthorizedException();
    }

    // Upgrade a hash made with older scrypt parameters while the plain password is at hand.
    // Same password, so sessions stay valid (sessionVersion is not touched).
    const upgradedHash = user.passwordHash && needsRehash(user.passwordHash) ? await hashPassword(password) : null;

    return this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date(), ...(upgradedHash ? { passwordHash: upgradedHash } : {}) } });
      await this.audit.record({ action: 'STAFF_LOGIN_SUCCEEDED', entity: 'user', entityId: user.id, actorUserId: user.id, branchId: user.staffAssignments.find((assignment) => assignment.branchId !== null)?.branchId ?? null, actorRoles: user.staffAssignments.map((assignment) => assignment.role), data: { ip: ip ?? null } }, tx);
      return this.tokens.issueForNewLogin(user.id, 'STAFF', tx);
    });
  }

  refresh(refreshToken: string): Promise<TokenPair> {
    return this.tokens.rotate(refreshToken, 'STAFF');
  }

  // Changing the password ends every session for this identity, including the current one.
  async changePassword(staff: StaffContext, currentPassword: string, newPassword: string): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: staff.userId }, select: { passwordHash: true } });
    if (!(await verifyPassword(currentPassword, user.passwordHash ?? DUMMY_PASSWORD_HASH))) throw new UnauthorizedException();
    const passwordHash = await hashPassword(newPassword);
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: staff.userId }, data: { passwordHash, mustChangePassword: false, sessionVersion: { increment: 1 } } });
      await this.tokens.revokeAllForUser(staff.userId, undefined, tx);
      await this.audit.record({ action: 'PASSWORD_CHANGED', entity: 'user', entityId: staff.userId, branchId: staff.branchScope.kind === 'some' ? staff.branchScope.branchIds[0] ?? null : null }, tx);
    });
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
        fullName: true,
        mustChangePassword: true,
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
      fullName: user.fullName,
      mustChangePassword: user.mustChangePassword,
      roles: staff.roles,
      permissions: [...staff.permissions],
      branchScope: staff.branchScope,
      assignments: user.staffAssignments,
    };
  }
}
