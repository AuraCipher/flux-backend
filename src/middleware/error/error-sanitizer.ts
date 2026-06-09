import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { ZodError } from 'zod';
import { config } from '../../config/index.js';
import { AppError } from '../../types/errors.js';
import { logger } from '../../lib/logger.js';

export function errorSanitizer(
  err: Error,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  const errorId = crypto.randomBytes(4).toString('hex');

  if (config.nodeEnv === 'production') {
    logger.error(
      { errorId, err, path: req.path, method: req.method },
      'Unhandled error',
    );

    if (err instanceof AppError) {
      res.status(err.statusCode).json({
        success: false,
        error: err.message,
        code: err.code,
        details: err.details,
        errorId,
      });
      return;
    }

    if (err instanceof ZodError) {
      res.status(400).json({
        success: false,
        error: 'Validation error',
        code: 'VALIDATION_ERROR',
        details: err.issues.map((e) => ({
          path: e.path.join('.'),
          message: e.message,
        })),
        errorId,
      });
      return;
    }

    res.status(500).json({
      success: false,
      error: 'An unexpected error occurred',
      code: 'INTERNAL_ERROR',
      errorId,
    });
    return;
  }

  // Development: include full error details
  const statusCode = err instanceof AppError ? err.statusCode : 500;
  const response: Record<string, unknown> = {
    success: false,
    error: err.message,
    code: err instanceof AppError ? err.code : 'INTERNAL_ERROR',
    stack: err.stack,
  };

  if (err instanceof AppError && err.details) {
    response.details = err.details;
  }

  if (err instanceof ZodError) {
    response.code = 'VALIDATION_ERROR';
    response.details = err.issues.map((e) => ({
      path: e.path.join('.'),
      message: e.message,
    }));
  }

  res.status(statusCode).json(response);
}
