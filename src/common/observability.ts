import {
  ArgumentsHost,
  BaseExceptionFilter,
  Catch,
  HttpException,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import type { NextFunction, Request, Response } from 'express';
import { currentStore } from './request-context';

// Emit one compact JSON record per completed HTTP request. Never log query strings,
// request bodies, cookies, authorization headers, IP addresses, or member details.
export function requestLogMiddleware(req: Request, res: Response, next: NextFunction): void {
  if (process.env.NODE_ENV === 'test') {
    next();
    return;
  }

  const startedAt = process.hrtime.bigint();
  res.once('finish', () => {
    const requestId = currentStore()?.requestId ?? res.getHeader('X-Request-Id') ?? null;
    const status = res.statusCode;
    const record = {
      timestamp: new Date().toISOString(),
      level: status >= 500 ? 'error' : status >= 400 ? 'warn' : 'info',
      event: 'http.request',
      requestId,
      method: req.method,
      route: req.route?.path ?? 'unmatched',
      status,
      durationMs: Number(process.hrtime.bigint() - startedAt) / 1_000_000,
    };
    process.stdout.write(`${JSON.stringify(record)}\\n`);
  });
  next();
}

@Catch()
export class StructuredExceptionsFilter extends BaseExceptionFilter {
  constructor(adapterHost: HttpAdapterHost) {
    super(adapterHost.httpAdapter);
  }

  override catch(exception: unknown, host: ArgumentsHost): void {
    const status = exception instanceof HttpException ? exception.getStatus() : 500;
    if (status >= 500 && process.env.NODE_ENV !== 'test') {
      const request = host.switchToHttp().getRequest<Request>();
      const errorName = exception instanceof Error ? exception.name : 'UnknownError';
      const code = typeof exception === 'object' && exception !== null && 'code' in exception
        && typeof exception.code === 'string' ? exception.code : undefined;
      const record = {
        timestamp: new Date().toISOString(),
        level: 'error',
        event: 'http.exception',
        requestId: currentStore()?.requestId ?? null,
        method: request.method,
        route: request.route?.path ?? 'unmatched',
        status,
        error: { name: errorName, ...(code ? { code } : {}) },
      };
      process.stderr.write(`${JSON.stringify(record)}\\n`);
    }
    super.catch(exception, host);
  }
}
