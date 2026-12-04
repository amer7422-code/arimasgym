import {
  BadRequestException,
  CallHandler,
  ConflictException,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  SetMetadata,
  UnprocessableEntityException,
  UseInterceptors,
  applyDecorators,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Prisma } from '@prisma/client';
import type { Request, Response } from 'express';
import { createHash } from 'node:crypto';
import { Observable, from, of } from 'rxjs';
import { catchError, mergeMap } from 'rxjs/operators';
import { PrismaService } from '../prisma/prisma.service';
import { currentStore } from './request-context';

const IDEMPOTENT = 'idempotency:required';
const KEY_RE = /^[A-Za-z0-9_-]{8,100}$/;

// The first request with a key runs and its response is stored; a repeat with the
// same key and body returns that stored response without running again.
// Same key with a different body -> 422. Repeat while the first is still running -> 409.
@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reflector: Reflector,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const required = this.reflector.get<boolean>(IDEMPOTENT, context.getHandler());
    if (!required) return next.handle();

    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();
    const key = req.header('idempotency-key');
    if (!key || !KEY_RE.test(key)) throw new BadRequestException('Idempotency-Key header (8-100 chars of A-Z a-z 0-9 _ -) is required');

    const store = currentStore();
    const actorId = store?.staff?.userId ?? store?.memberId;
    if (!actorId) throw new BadRequestException('Idempotent routes need an authenticated caller');
    const route = `${req.method} ${req.route?.path ?? req.path}`;
    const requestHash = createHash('sha256').update(`${route}\n${req.originalUrl}\n${JSON.stringify(req.body ?? {})}`).digest('hex');

    return from(this.claim(actorId, key, route, requestHash)).pipe(
      mergeMap((claim) => {
        if (claim.kind === 'replay') {
          res.status(claim.status);
          res.setHeader('Idempotent-Replay', 'true');
          return of(claim.body);
        }
        return next.handle().pipe(
          mergeMap((body) =>
            from(
              this.prisma.idempotencyKey
                .update({
                  where: { id: claim.id },
                  data: { responseStatus: res.statusCode, responseBody: JSON.parse(JSON.stringify(body ?? null)) as Prisma.InputJsonValue },
                })
                .then(() => body),
            ),
          ),
          catchError((error: unknown) =>
            from(this.prisma.idempotencyKey.delete({ where: { id: claim.id } }).catch(() => undefined)).pipe(
              mergeMap(() => {
                throw error;
              }),
            ),
          ),
        );
      }),
    );
  }

  private async claim(
    actorId: string,
    key: string,
    route: string,
    requestHash: string,
  ): Promise<{ kind: 'fresh'; id: string } | { kind: 'replay'; status: number; body: unknown }> {
    try {
      const row = await this.prisma.idempotencyKey.create({ data: { actorId, key, route, requestHash }, select: { id: true } });
      return { kind: 'fresh', id: row.id };
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') throw error;
    }
    const existing = await this.prisma.idempotencyKey.findUniqueOrThrow({ where: { actorId_key: { actorId, key } } });
    if (existing.requestHash !== requestHash || existing.route !== route) {
      throw new UnprocessableEntityException('Idempotency-Key was already used for a different request');
    }
    if (existing.responseStatus === null) throw new ConflictException('A request with this Idempotency-Key is still in progress');
    return { kind: 'replay', status: existing.responseStatus, body: existing.responseBody };
  }
}

export const Idempotent = (): MethodDecorator => applyDecorators(SetMetadata(IDEMPOTENT, true), UseInterceptors(IdempotencyInterceptor));
