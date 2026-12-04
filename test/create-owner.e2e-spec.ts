import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { PrismaClient } from '@prisma/client';
import { verifyPassword } from '../src/auth/password';

const run = promisify(execFile);
// Runs the compiled script, as it would run on Render. CI builds before e2e.
const SCRIPT = join(__dirname, '..', 'dist', 'cli', 'create-owner.js');

async function createOwner(env: Record<string, string>): Promise<{ code: number; out: string }> {
  try {
    const { stdout, stderr } = await run('node', [SCRIPT], { env: { ...process.env, ...env } });
    return { code: 0, out: stdout + stderr };
  } catch (error) {
    const e = error as { code?: number; stdout?: string; stderr?: string };
    return { code: e.code ?? 1, out: (e.stdout ?? '') + (e.stderr ?? '') };
  }
}

describe('create-owner CLI (e2e)', () => {
  const prisma = new PrismaClient();
  const PASSWORD = 'first-owner-password';

  beforeAll(async () => {
    await prisma.$executeRawUnsafe(
      'TRUNCATE refresh_tokens, audit_logs, check_ins, payments, subscriptions, plans, members, staff_assignments, users, branches RESTART IDENTITY CASCADE',
    );
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('rejects a short password and a local phone number', async () => {
    expect((await createOwner({ OWNER_PHONE: '+249911111111', OWNER_PASSWORD: 'short' })).code).toBe(1);
    expect((await createOwner({ OWNER_PHONE: '0911111111', OWNER_PASSWORD: PASSWORD })).code).toBe(1);
    expect(await prisma.user.count()).toBe(0);
  });

  it('creates exactly one OWNER, with a hashed password and an audit row', async () => {
    const first = await createOwner({ OWNER_PHONE: '+249 911 111 111', OWNER_PASSWORD: PASSWORD, OWNER_EMAIL: 'Boss@Gym.Local' });
    expect(first.code).toBe(0);
    expect(first.out).not.toContain(PASSWORD);

    const user = await prisma.user.findUniqueOrThrow({ where: { phone: '+249911111111' }, include: { staffAssignments: true } });
    expect(user.email).toBe('boss@gym.local');
    expect(user.staffAssignments).toEqual([expect.objectContaining({ role: 'OWNER', branchId: null })]);
    await expect(verifyPassword(PASSWORD, user.passwordHash ?? '')).resolves.toBe(true);
    expect(await prisma.auditLog.count({ where: { action: 'OWNER_CREATED', entityId: user.id } })).toBe(1);
  });

  it('refuses to create a second OWNER', async () => {
    const second = await createOwner({ OWNER_PHONE: '+249922222222', OWNER_PASSWORD: PASSWORD });
    expect(second.code).toBe(1);
    expect(await prisma.staffAssignment.count({ where: { role: 'OWNER' } })).toBe(1);
  });
});
