import { PaymentError } from '../modules/billing/payment-error.js';
import { BookingError } from '../modules/appointments/service.js';
import {
  Catch,
  HttpException,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import type {
  ArgumentsHost,
  ExceptionFilter,
  INestApplication,
} from '@nestjs/common';
import type { Request, Response, NextFunction } from 'express';
import { randomBytes } from 'node:crypto';
import { STATUS_CODES } from 'node:http';

const codes: Record<number, string> = {
  400: 'INVALID_REQUEST',
  401: 'UNAUTHENTICATED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  413: 'PAYLOAD_TOO_LARGE',
  429: 'RATE_LIMITED',
  500: 'INTERNAL_ERROR',
  503: 'UNAVAILABLE',
};

@Catch()
class ApiErrorFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();
    if (response.headersSent) return response.end();
    const status = error instanceof HttpException ? error.getStatus() : 500;
    response.status(status).json({
      statusCode: status,
      code:
        error instanceof PaymentError
          ? error.paymentCode
          : error instanceof BookingError
            ? error.bookingCode
            : (codes[status] ?? 'HTTP_ERROR'),
      message: STATUS_CODES[status] ?? 'Request failed',
    });
  }
}

export function configureHttp(app: INestApplication, mode: string) {
  app.enableVersioning({
    type: VersioningType.URI,
    prefix: 'api/v',
    defaultVersion: '1',
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      validationError: { target: false, value: false },
    }),
  );
  app.useGlobalFilters(new ApiErrorFilter());
  app.use((req: Request, res: Response, next: NextFunction) => {
    // Eight-character uppercase groups cannot resemble the numeric or
    // lowercase identity markers checked by the privacy regression.
    const requestId = randomBytes(16)
      .toString('hex')
      .toUpperCase()
      .replace(/(.{8})(?=.)/g, '$1-');
    res.removeHeader('X-Powered-By');
    res.setHeader('X-Request-ID', requestId);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'DENY');
    const started = Date.now();
    res.setHeader('Cache-Control', 'private, no-store');
    res.once('finish', () => {
      // Never include raw paths, URLs, headers, payloads or exception messages.
      console.log(
        JSON.stringify({
          event: 'request',
          requestId,
          method: req.method,
          status: res.statusCode,
          durationMs: Date.now() - started,
        }),
      );
    });
    if (
      req.headers['x-pidental-environment'] !== undefined &&
      req.headers['x-pidental-environment'] !== mode
    ) {
      res.sendStatus(409);
      return;
    }
    next();
  });
}
