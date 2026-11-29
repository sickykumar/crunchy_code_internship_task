import { AsyncLocalStorage } from 'node:async_hooks';
import pino from 'pino';

const requestContext = new AsyncLocalStorage();

export function getRequestId() {
  return requestContext.getStore()?.requestId;
}

export function runWithRequestId(requestId, fn) {
  return requestContext.run({ requestId }, fn);
}

export function createLogger(level = process.env.LOG_LEVEL ?? 'info') {
  return pino({
    level,
    base: { service: 'crunchycode-node-backend' },
    timestamp: pino.stdTimeFunctions.isoTime,
    formatters: {
      level(label) {
        return { level: label };
      },
    },
    mixin() {
      const requestId = getRequestId();
      return requestId ? { requestId } : {};
    },
  });
}

export const logger = createLogger();
