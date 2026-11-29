import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { checkDatabaseHealth } from './lib/db.js';
import { authorize, createAuthenticate } from './middleware/auth.middleware.js';
import { errorHandler, notFoundHandler } from './middleware/error-handler.js';
import { createMetricsTracker } from './middleware/metrics.middleware.js';
import { createAuthRateLimiter } from './middleware/rate-limit.middleware.js';
import { requestIdMiddleware } from './middleware/request-id.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import { authService as defaultAuthService } from './modules/auth/auth.service.js';
import { paymentController as defaultPaymentController } from './modules/payments/payment.controller.js';
import { createPaymentRouter } from './modules/payments/payment.routes.js';
import { createTaskRouter } from './modules/tasks/task.routes.js';

export function createApp(deps = {}) {
  const app = express();
  const metrics = createMetricsTracker();

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(
    cors({
      origin: deps.corsOrigin ?? 'http://localhost:3000',
      credentials: true,
    }),
  );
  app.use(requestIdMiddleware);
  app.use(metrics.middleware);

  const paymentCtrl = deps.paymentController ?? defaultPaymentController;

  app.post(
    '/api/v1/payments/webhook',
    express.raw({ type: 'application/json' }),
    (req, res, next) => {
      paymentCtrl.webhook(req, res).catch(next);
    },
  );

  app.use(cookieParser());
  app.use(express.json({ limit: '100kb' }));

  const checkDb = deps.dbHealthCheck ?? checkDatabaseHealth;

  app.get('/health', async (_req, res) => {
    if (process.env.FORCE_UNHEALTHY === 'true') {
      res.status(503).json({
        status: 'unhealthy',
        reason: 'simulated_failure',
        timestamp: new Date().toISOString(),
      });
      return;
    }

    const dbOk = await checkDb();
    if (!dbOk) {
      res.status(503).json({
        status: 'degraded',
        database: 'unreachable',
        timestamp: new Date().toISOString(),
      });
      return;
    }

    res.status(200).json({
      status: 'ok',
      database: 'connected',
      timestamp: new Date().toISOString(),
      uptime: Math.round(process.uptime() * 100) / 100,
    });
  });

  app.get('/metrics', (_req, res) => {
    res.status(200).json(metrics.snapshot());
  });

  const authService = deps.authService ?? defaultAuthService;
  const authenticate = deps.authenticate ?? createAuthenticate(authService);
  const authRateLimiter = deps.authRateLimiter ?? createAuthRateLimiter();

  app.use(
    '/api/v1/auth',
    deps.authRouter ??
      createAuthRouter({
        controller: deps.authController,
        authenticate,
        authorize,
        authRateLimiter,
      }),
  );

  app.use(
    '/api/v1/tasks',
    deps.taskRouter ??
      createTaskRouter({
        controller: deps.taskController,
        authenticate,
        authorize,
      }),
  );

  app.use(
    '/api/v1/payments',
    deps.paymentRouter ??
      createPaymentRouter({
        controller: paymentCtrl,
        authenticate,
        authorize,
      }),
  );

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
