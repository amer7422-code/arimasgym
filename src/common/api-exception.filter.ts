import { Catch, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { ArgumentsHost, ExceptionFilter } from '@nestjs/common';
import type { Request, Response } from 'express';
import { currentStore } from './request-context';

type ErrorMessage = string | string[];

interface ErrorEnvelope {
  statusCode: number;
  code: string;
  message: ErrorMessage;
  error: string;
  timestamp: string;
  path: string;
  method: string;
  requestId: string | null;
  details?: string[];
}

const ERROR_CODES: Record<number, string> = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  405: 'METHOD_NOT_ALLOWED',
  409: 'CONFLICT',
  410: 'GONE',
  413: 'PAYLOAD_TOO_LARGE',
  415: 'UNSUPPORTED_MEDIA_TYPE',
  422: 'UNPROCESSABLE_ENTITY',
  429: 'RATE_LIMITED',
  500: 'INTERNAL_SERVER_ERROR',
  502: 'BAD_GATEWAY',
  503: 'SERVICE_UNAVAILABLE',
  504: 'GATEWAY_TIMEOUT',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function defaultError(status: number): string {
  const names: Record<number, string> = {
    400: 'Bad Request',
    401: 'Unauthorized',
    403: 'Forbidden',
    404: 'Not Found',
    405: 'Method Not Allowed',
    409: 'Conflict',
    410: 'Gone',
    413: 'Payload Too Large',
    415: 'Unsupported Media Type',
    422: 'Unprocessable Entity',
    429: 'Too Many Requests',
    500: 'Internal Server Error',
    502: 'Bad Gateway',
    503: 'Service Unavailable',
    504: 'Gateway Timeout',
  };
  return names[status] ?? 'HTTP Error';
}

function errorCode(status: number, message: ErrorMessage): string {
  if (status === HttpStatus.BAD_REQUEST && Array.isArray(message)) return 'VALIDATION_ERROR';
  return ERROR_CODES[status] ?? 'HTTP_ERROR';
}

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    const isHttpException = exception instanceof HttpException;
    const status = isHttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    const raw = isHttpException ? exception.getResponse() : null;
    const payload = isRecord(raw) ? raw : typeof raw === 'string' ? { message: raw } : {};

    // Never expose internal exception messages or stack details for 5xx responses.
    const rawMessage = payload.message;
    const message: ErrorMessage =
      status >= 500
        ? 'Internal server error'
        : typeof rawMessage === 'string' || (Array.isArray(rawMessage) && rawMessage.every((item) => typeof item === 'string'))
          ? rawMessage as ErrorMessage
          : defaultError(status);
    const error = status >= 500
      ? 'Internal Server Error'
      : typeof payload.error === 'string'
        ? payload.error
        : defaultError(status);
    const requestId = currentStore()?.requestId ?? request.header('x-request-id') ?? null;
    if (status >= 500) {
      const detail = exception instanceof Error ? exception.stack ?? exception.message : String(exception);
      this.logger.error(`Unhandled ${request.method} ${request.path} requestId=${requestId ?? 'unknown'}: ${detail}`);
    }

    const envelope: ErrorEnvelope = {
      statusCode: status,
      code: errorCode(status, message),
      message,
      error,
      timestamp: new Date().toISOString(),
      path: request.path,
      method: request.method,
      requestId,
      ...(Array.isArray(message) ? { details: message } : {}),
    };

    response.status(status).json(envelope);
  }
}
