import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';

describe('Health & Metrics Endpoints', () => {
  afterEach(() => {
    delete process.env.FORCE_UNHEALTHY;
  });

  it('returns 503 when FORCE_UNHEALTHY=true and 200 when healthy', async () => {
    const app = createApp({ dbHealthCheck: async () => true });

    const healthy = await request(app).get('/health');
    expect(healthy.status).toBe(200);
    expect(healthy.body.status).toBe('ok');

    process.env.FORCE_UNHEALTHY = 'true';
    const unhealthy = await request(app).get('/health');
    expect(unhealthy.status).toBe(503);
    expect(unhealthy.body.status).toBe('unhealthy');
  });

  it('tracks totalRequests, error5xxCount, and errorRatePercent on /metrics', async () => {
    const app = createApp({
      dbHealthCheck: async () => true,
      taskRouter: (req, res, next) => {
        if (req.path === '/boom') {
          next(new Error('Simulated 500'));
          return;
        }
        res.status(200).json({ ok: true });
      },
    });

    await request(app).get('/health');
    await request(app).get('/api/v1/tasks/boom');

    const metricsRes = await request(app).get('/metrics');
    expect(metricsRes.status).toBe(200);
    expect(metricsRes.body.totalRequests).toBeGreaterThanOrEqual(2);
    expect(metricsRes.body.error5xxCount).toBe(1);
    expect(metricsRes.body.errorRatePercent).toBeGreaterThan(0);
  });
});
