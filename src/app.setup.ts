import { ValidationPipe, type INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { join } from 'node:path';
import { HttpAdapterHost } from '@nestjs/core';
import { requestLogMiddleware, StructuredExceptionsFilter } from './common/observability';
import { requestContextMiddleware } from './common/request-context';
import type { AppEnv } from './config/env';

// Shared by main.ts and the e2e tests so both run the same pipeline.
export function configureApp(app: INestApplication, env: AppEnv): void {
  const express = app as NestExpressApplication;
  // Render terminates TLS at one proxy hop; trust it so req.ip is the client IP for rate limiting.
  express.set('trust proxy', 1);
  express.disable('x-powered-by');
  // CSV imports arrive as JSON text; allow up to 6 MB.
  express.useBodyParser('json', { limit: '6mb' });
  express.use(requestContextMiddleware);
  express.use(requestLogMiddleware);
  express.use((_req: unknown, res: { setHeader(name: string, value: string): void }, next: () => void) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'DENY');
    next();
  });
  // Staff web console: static files, same origin as the API.
  express.useStaticAssets(join(__dirname, '..', 'admin'), { prefix: '/admin/', index: 'index.html' });
  // The site root has no page of its own: send visitors to the staff console.
  express.use((req: { method: string; path: string }, res: { redirect(status: number, url: string): void }, next: () => void) => {
    if ((req.method === 'GET' || req.method === 'HEAD') && req.path === '/') {
      res.redirect(302, '/admin/');
      return;
    }
    next();
  });
  app.enableCors({ origin: env.corsOrigins, credentials: false });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.useGlobalFilters(new StructuredExceptionsFilter(app.get(HttpAdapterHost)));
  app.enableShutdownHooks();
}
