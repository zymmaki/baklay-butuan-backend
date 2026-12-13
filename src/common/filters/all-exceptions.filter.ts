import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { Prisma } from '../../generated/prisma/client';

const PRISMA_HTTP: Record<string, [number, string]> = {
  P2002: [HttpStatus.CONFLICT, 'Conflict with existing data'],
  P2003: [HttpStatus.CONFLICT, 'Related record conflict'],
  P2025: [HttpStatus.NOT_FOUND, 'Record not found'],
};

// The spec's error codes have no 413 (SKILL.md sections 6.3 and 7.1): an
// oversized upload or body is a 400, like any other bad input.
const PAYLOAD_TOO_LARGE: number = HttpStatus.PAYLOAD_TOO_LARGE;
const TOO_LARGE_MESSAGE = 'Each image must be 5 MB or smaller';
const BODY_TOO_LARGE_MESSAGE = 'Request body is too large';

/**
 * Express's body parser rejects a body that is malformed or too large with a
 * plain error (http-errors) that carries a 4xx `status` and `expose: true`,
 * not an HttpException. Without this it would become a 500.
 */
export function clientHttpError(
  e: unknown,
): { status: number; message: string } | null {
  if (typeof e !== 'object' || e === null) return null;
  const { status, expose, message } = e as {
    status?: unknown;
    expose?: unknown;
    message?: unknown;
  };
  return typeof status === 'number' &&
    status >= 400 &&
    status < 500 &&
    expose === true
    ? { status, message: typeof message === 'string' ? message : 'Bad request' }
    : null;
}

// One error shape, { status_code, message, timestamp }; stack traces and SQL never reach the client.
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const res = http.getResponse<Response>();
    const req = http.getRequest<Request>();

    let status_code: number = HttpStatus.INTERNAL_SERVER_ERROR;
    let message: string | string[] = 'Internal server error'; // generic on purpose
    const clientError = clientHttpError(exception);

    if (exception instanceof HttpException) {
      status_code = exception.getStatus();
      const body = exception.getResponse();
      message =
        typeof body === 'string'
          ? body
          : ((body as { message?: string | string[] }).message ??
            exception.message);
      if (status_code === PAYLOAD_TOO_LARGE) {
        // Only Multer raises this here: an image over the 5 MB limit.
        status_code = HttpStatus.BAD_REQUEST;
        message = TOO_LARGE_MESSAGE;
      }
    } else if (clientError) {
      const tooLarge = clientError.status === PAYLOAD_TOO_LARGE;
      status_code = tooLarge ? HttpStatus.BAD_REQUEST : clientError.status;
      message = tooLarge ? BODY_TOO_LARGE_MESSAGE : clientError.message;
    } else if (
      exception instanceof Prisma.PrismaClientKnownRequestError &&
      PRISMA_HTTP[exception.code]
    ) {
      [status_code, message] = PRISMA_HTTP[exception.code];
      this.logger.warn(`${req.method} ${req.url} ${exception.code}`);
    } else {
      // raw DB/runtime errors: log the detail here, never send it
      this.logger.error(
        `${req.method} ${req.url}`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    res
      .status(status_code)
      .json({ status_code, message, timestamp: new Date().toISOString() });
  }
}
