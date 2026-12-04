import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { StaffContext } from '../auth/staff-scope';

export interface RequestStore {
  requestId: string;
  staff?: StaffContext;
  memberId?: string;
}

export const requestContext = new AsyncLocalStorage<RequestStore>();

export function currentStore(): RequestStore | undefined {
  return requestContext.getStore();
}

const SAFE_ID = /^[A-Za-z0-9._-]{8,64}$/;

// Correlation id: reuse a well-formed X-Request-Id from the caller or make one,
// echo it back, and keep it for the audit log of everything this request does.
export function requestContextMiddleware(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.header('x-request-id');
  const requestId = incoming && SAFE_ID.test(incoming) ? incoming : randomUUID();
  res.setHeader('X-Request-Id', requestId);
  requestContext.run({ requestId }, () => next());
}
