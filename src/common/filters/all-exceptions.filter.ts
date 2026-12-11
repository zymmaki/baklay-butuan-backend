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

    if (exception instanceof HttpException) {
      status_code = exception.getStatus();
      const body = exception.getResponse();
      message =
        typeof body === 'string'
          ? body
          : ((body as { message?: string | string[] }).message ??
            exception.message);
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
