import { ValidationPipe, type INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { join } from 'node:path';
import { ApiExceptionFilter } from './common/api-exception.filter';
import { requestContextMiddleware } from './common/request-context';
import type { AppEnv } from './config/env';

export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

// Shared by main.ts and the e2e tests so both run the same pipeline.
export function configureApp(app: INestApplication, env: AppEnv): void {
  const express = app as NestExpressApplication;
  // Render terminates TLS at one proxy hop; trust it so req.ip is the client IP for rate limiting.
  express.set('trust proxy', 1);
  express.disable('x-powered-by');
  // CSV imports arrive as JSON text; allow up to 6 MB.
  express.useBodyParser('json', { limit: '6mb' });
  express.use(requestContextMiddleware);
  express.use((_req: unknown, res: { setHeader(name: string, value: string): void }, next: () => void) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'DENY');
    // The staff console loads only its own files (no inline script or style), so the policy can stay strict:
    // an injected script cannot run, and a stolen token cannot be sent to another origin.
    res.setHeader('Content-Security-Policy', CONTENT_SECURITY_POLICY);
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=(), payment=(), usb=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    // Browsers ignore HSTS over plain HTTP; send it only where production serves HTTPS.
    if (env.nodeEnv === 'production') res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    next();
  });
  // Primary staff console: the React application is built into admin-v2/ and served at /admin/.
  // The legacy plain-JavaScript console has been retired; keep business APIs and auth unchanged.
  express.useStaticAssets(join(__dirname, '..', 'admin-v2'), { prefix: '/admin/', index: 'index.html' });
  // Redirect the former preview URL to the canonical staff console.
  express.use((req: { method: string; path: string }, res: { redirect(status: number, url: string): void }, next: () => void) => {
    if ((req.method === 'GET' || req.method === 'HEAD') && (req.path === '/admin-v2' || req.path.startsWith('/admin-v2/'))) {
      res.redirect(301, '/admin/');
      return;
    }
    next();
  });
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
  app.useGlobalFilters(new ApiExceptionFilter());
  app.enableShutdownHooks();
}
