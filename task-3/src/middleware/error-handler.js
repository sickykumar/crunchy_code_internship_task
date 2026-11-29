import mongoose from 'mongoose';
import { AppError, NotFoundError } from '../lib/errors.js';
import { getRequestId, logger } from '../lib/logger.js';

function isJsonSyntaxError(err) {
  return err instanceof SyntaxError && 'body' in err;
}

function isMongoDuplicateKeyError(err) {
  return typeof err === 'object' && err !== null && 'code' in err && err.code === 11000;
}

export function notFoundHandler(req, _res, next) {
  next(new NotFoundError(`Route ${req.method} ${req.originalUrl} not found`));
}

export function errorHandler(err, req, res, _next) {
  const requestId = req.requestId ?? getRequestId() ?? 'unknown';

  let statusCode = 500;
  let code = 'INTERNAL_ERROR';
  let message = 'An unexpected error occurred';
  let details;

  if (err instanceof AppError) {
    statusCode = err.statusCode;
    code = err.code;
    message = err.message;
    details = err.details;
  } else if (isJsonSyntaxError(err)) {
    statusCode = 400;
    code = 'MALFORMED_JSON';
    message = 'Request body contains invalid JSON';
  } else if (err instanceof mongoose.Error.CastError) {
    statusCode = 400;
    code = 'VALIDATION_ERROR';
    message = 'Invalid identifier format';
    details = [{ path: err.path, message: 'Invalid ObjectId' }];
  } else if (err instanceof mongoose.Error.ValidationError) {
    statusCode = 400;
    code = 'VALIDATION_ERROR';
    message = 'Database validation failed';
    details = Object.entries(err.errors).map(([path, e]) => ({
      path,
      message: e.message,
    }));
  } else if (isMongoDuplicateKeyError(err)) {
    statusCode = 409;
    code = 'CONFLICT';
    message = 'A record with the given unique value already exists';
  }

  if (statusCode >= 500) {
    logger.error({
      msg: 'request.failed',
      err: err instanceof Error ? { name: err.name, message: err.message, stack: err.stack } : err,
      statusCode,
      code,
    });
  } else {
    logger.warn({
      msg: 'request.rejected',
      statusCode,
      code,
      errorMessage: message,
    });
  }

  const body = {
    error: {
      code,
      message,
      requestId,
      ...(details ? { details } : {}),
    },
  };

  res.status(statusCode).json(body);
}
