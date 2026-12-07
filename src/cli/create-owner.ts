// Creates the first OWNER account. Runs once; refuses if an owner already exists.
// Usage (Render shell or locally, after `npm run build`):
//   OWNER_PHONE=+2499xxxxxxxx OWNER_PASSWORD='...' [OWNER_EMAIL=...] node dist/cli/create-owner.js
// Pass the values as environment variables, never as command-line arguments,
// so the password does not land in shell history or the process list.
import { PrismaClient } from '@prisma/client';
import { normalizePhone } from '../auth/identity';
import { hashPassword, MIN_PASSWORD_LENGTH } from '../auth/password';

async function main(): Promise<number> {
  const phone = normalizePhone(process.env.OWNER_PHONE ?? '');
  const password = process.env.OWNER_PASSWORD ?? '';
  const email = process.env.OWNER_EMAIL?.trim().toLowerCase() || null;

  if (!phone) {
    console.error('OWNER_PHONE must be in international format, for example +249912345678');
    return 1;
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    console.error(`OWNER_PASSWORD must be at least ${MIN_PASSWORD_LENGTH} characters`);
    return 1;
  }

  const prisma = new PrismaClient();
  try {
    const result = await prisma.$transaction(async (tx) => {
      // Serialise concurrent runs of this script.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('create-owner'))`;
      if (await tx.staffAssignment.findFirst({ where: { role: 'OWNER' }, select: { id: true } })) return 'exists' as const;
      if (await tx.user.findFirst({ where: { OR: [{ phone }, ...(email ? [{ email }] : [])] }, select: { id: true } })) {
        return 'taken' as const;
      }
      const user = await tx.user.create({
        data: { phone, email, passwordHash: await hashPassword(password), mustChangePassword: true, staffAssignments: { create: { role: 'OWNER', branchId: null } } },
        select: { id: true },
      });
      await tx.auditLog.create({ data: { action: 'OWNER_CREATED', entity: 'user', entityId: user.id, data: { via: 'cli' } } });
      return user.id;
    });

    if (result === 'exists') {
      console.error('An OWNER already exists. Nothing changed.');
      return 1;
    }
    if (result === 'taken') {
      console.error('A user with this phone or email already exists. Nothing changed.');
      return 1;
    }
    console.log(`OWNER created: user ${result}`);
    return 0;
  } finally {
    await prisma.$disconnect();
  }
}

main().then(
  (code) => process.exit(code),
  (error: unknown) => {
    console.error('create-owner failed:', error instanceof Error ? error.message : 'unknown error');
    process.exit(1);
  },
);
