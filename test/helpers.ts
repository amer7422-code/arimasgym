import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { hashPassword } from '../src/auth/password';
import { parseEnv } from '../src/config/env';
import { PrismaService } from '../src/prisma/prisma.service';

export async function createTestApp(): Promise<{ app: INestApplication; prisma: PrismaService }> {
  const parsed = parseEnv(process.env);
  if (!parsed.ok) throw new Error(parsed.errors.join('; '));
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication();
  configureApp(app, parsed.env);
  await app.init();
  return { app, prisma: app.get(PrismaService) };
}

// Empties every application table except the seeded chart of accounts, the seeded system units and the permission catalog.
// TRUNCATE bypasses the append-only row triggers. e2e files run one at a time (--runInBand).
export async function resetDatabase(prisma: PrismaClient): Promise<void> {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename NOT IN ('_prisma_migrations', 'ledger_accounts', 'product_units', 'permission_catalog')`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(', ')} RESTART IDENTITY CASCADE`);
  await prisma.$executeRawUnsafe('DELETE FROM "product_units" WHERE "is_system" = false');
}

export const PASSWORD = 'correct-horse-battery';

// Creates a staff user directly in the database and logs in through the API.
export async function staffWithToken(
  app: INestApplication,
  prisma: PrismaService,
  phone: string,
  assignments: { role: 'OWNER' | 'BRANCH_MANAGER' | 'RECEPTIONIST' | 'ACCOUNTANT' | 'TRAINER' | 'KIOSK'; branchId?: string | null }[],
): Promise<{ userId: string; token: string }> {
  const user = await prisma.user.create({
    data: {
      phone,
      fullName: `Staff ${phone.slice(-4)}`,
      passwordHash: await hashPassword(PASSWORD),
      staffAssignments: { create: assignments.map((a) => ({ role: a.role, branchId: a.branchId ?? null })) },
    },
  });
  const res = await request(app.getHttpServer())
    .post('/auth/staff/login')
    .set('X-Forwarded-For', `10.0.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`)
    .send({ login: phone, password: PASSWORD });
  if (res.status !== 200) throw new Error(`login failed for ${phone}: ${res.status}`);
  return { userId: user.id, token: res.body.accessToken as string };
}

export const idem = (): string => `test-${randomUUID()}`;
