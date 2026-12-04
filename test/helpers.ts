import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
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

// Empties every application table. e2e files run one at a time (--runInBand).
export async function resetDatabase(prisma: PrismaService): Promise<void> {
  await prisma.$executeRawUnsafe(
    'TRUNCATE refresh_tokens, audit_logs, check_ins, payments, subscriptions, plans, members, staff_assignments, users, branches RESTART IDENTITY CASCADE',
  );
}
