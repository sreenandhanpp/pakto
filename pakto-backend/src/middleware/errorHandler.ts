import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../utils/errors.js';
import { redactSecrets } from '../utils/security.js';
import { env } from '../config/env.js';

export function notFoundHandler(_req: Request, res: Response): void {
  res.status(404).json({
    error: { code: 'NOT_FOUND', message: 'Endpoint not found' },
  });
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: redactSecrets(err.message),
        ...(err.details ? { details: err.details } : {}),
      },
    });
    return;
  }

  // Mongoose duplicate key error
  if (typeof err === 'object' && err !== null && 'code' in err && (err as { code?: number }).code === 11000) {
    res.status(409).json({
      error: { code: 'DUPLICATE_RESOURCE', message: 'A resource with that unique identifier already exists.' },
    });
    return;
  }

  const message = err instanceof Error ? redactSecrets(err.message) : 'Internal server error';
  if (env.NODE_ENV !== 'test') {
    console.error('[pakto-backend error]', message);
  }
  res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: env.NODE_ENV === 'production' ? 'Internal server error' : message,
    },
  });
}
