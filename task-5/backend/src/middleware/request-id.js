import { randomUUID } from 'node:crypto';
import { logger, runWithRequestId } from '../lib/logger.js';

const MAX_REQUEST_ID_LENGTH = 128;

export function requestIdMiddleware(req, res, next) {
  const incoming = req.header('x-request-id')?.trim();
  const requestId =
    incoming && incoming.length > 0 && incoming.length <= MAX_REQUEST_ID_LENGTH
      ? incoming
      : randomUUID();

  req.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);

  const startNs = process.hrtime.bigint();

  runWithRequestId(requestId, () => {
    logger.info({
      msg: 'request.started',
      method: req.method,
      path: req.originalUrl,
    });

    res.on('finish', () => {
      const durationMs = Number(process.hrtime.bigint() - startNs) / 1_000_000;
      logger.info({
        msg: 'request.completed',
        method: req.method,
        path: req.originalUrl,
        statusCode: res.statusCode,
        durationMs: Math.round(durationMs * 100) / 100,
      });
    });

    next();
  });
}
