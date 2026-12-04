import { ValidationPipe, type INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { AppEnv } from './config/env';

// Shared by main.ts and the e2e tests so both run the same pipeline.
export function configureApp(app: INestApplication, env: AppEnv): void {
  const express = app as NestExpressApplication;
  // Render terminates TLS at one proxy hop; trust it so req.ip is the client IP for rate limiting.
  express.set('trust proxy', 1);
  express.disable('x-powered-by');
  app.enableCors({ origin: env.corsOrigins, credentials: false });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.enableShutdownHooks();
}
