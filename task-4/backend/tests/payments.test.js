import mongoose from 'mongoose';
import Stripe from 'stripe';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { authorize } from '../src/middleware/auth.middleware.js';
import { PaymentController } from '../src/modules/payments/payment.controller.js';
import { PaymentService } from '../src/modules/payments/payment.service.js';
import { assertTransition } from '../src/modules/payments/payment.state.js';
import { reconcileOrders } from '../src/modules/payments/reconcile.service.js';

const WEBHOOK_SECRET = 'whsec_test_secret_1234567890';
const USER_ID = '507f1f77bcf86cd799439011';

class InMemoryPaymentRepository {
  constructor() {
    this.orders = new Map();
    this.webhookEvents = new Set();
    this.userPlans = new Map([[USER_ID, 'FREE']]);
  }

  async createOrder({ userId, planId, amount, currency, idempotencyKey }) {
    const order = {
      id: new mongoose.Types.ObjectId().toString(),
      userId,
      planId,
      amount,
      currency,
      status: 'created',
      idempotencyKey,
      stripeSessionId: null,
      stripePaymentIntentId: null,
      stripeRefundId: null,
      failureReason: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.orders.set(order.id, order);
    return { ...order };
  }

  async findOrderById(id) {
    const o = this.orders.get(id);
    return o ? { ...o } : null;
  }

  async findOrderByIdempotencyKey(key) {
    for (const o of this.orders.values()) {
      if (o.idempotencyKey === key) return { ...o };
    }
    return null;
  }

  async findOrderBySessionOrIntent({ sessionId, paymentIntentId }) {
    for (const o of this.orders.values()) {
      if (
        (sessionId && o.stripeSessionId === sessionId) ||
        (paymentIntentId && o.stripePaymentIntentId === paymentIntentId)
      ) {
        return { ...o };
      }
    }
    return null;
  }

  async listOrders(userId) {
    return Array.from(this.orders.values()).filter(
      (o) => !userId || o.userId === userId,
    );
  }

  async updateOrder(id, patch) {
    const o = this.orders.get(id);
    if (!o) return null;
    const updated = { ...o, ...patch, updatedAt: new Date() };
    this.orders.set(id, updated);
    return { ...updated };
  }

  async updateUserPlan(userId, plan) {
    this.userPlans.set(userId, plan);
  }

  async recordWebhookEventOnce({ eventId }) {
    if (this.webhookEvents.has(eventId)) return false;
    this.webhookEvents.add(eventId);
    return true;
  }
}

class MockStripeGateway {
  constructor(opts = {}) {
    this.shouldTimeout = opts.shouldTimeout ?? false;
    this.stripe = new Stripe('sk_test_mock_unused');
    this.checkoutCalls = 0;
    this.refundCalls = 0;
  }

  async createCheckoutSession({ orderId }) {
    this.checkoutCalls += 1;
    if (this.shouldTimeout) {
      throw new Error('Request timed out after 10000ms');
    }
    return {
      sessionId: `cs_test_${orderId}`,
      paymentIntentId: `pi_test_${orderId}`,
      url: `https://checkout.stripe.com/c/pay/cs_test_${orderId}`,
    };
  }

  async createRefund({ paymentIntentId }) {
    this.refundCalls += 1;
    return { refundId: `re_test_${paymentIntentId}`, status: 'succeeded' };
  }

  constructWebhookEvent(rawBody, signature) {
    return this.stripe.webhooks.constructEvent(rawBody, signature, WEBHOOK_SECRET);
  }
}

function signStripeEvent(eventObj) {
  const payload = JSON.stringify(eventObj);
  const stripe = new Stripe('sk_test_mock_unused');
  const signature = stripe.webhooks.generateTestHeaderString({
    payload,
    secret: WEBHOOK_SECRET,
  });
  return { payload, signature };
}

function buildTestApp(opts = {}) {
  const repo = new InMemoryPaymentRepository();
  const gateway = new MockStripeGateway(opts);
  const service = new PaymentService(repo, gateway);
  const controller = new PaymentController(service);

  const fakeAuth = (req, _res, next) => {
    req.user = { id: USER_ID, role: 'USER', jti: 'j1', exp: 9999999999 };
    next();
  };

  const app = createApp({
    paymentController: controller,
    authenticate: fakeAuth,
    authorize,
    dbHealthCheck: async () => true,
  });

  return { app, repo, gateway };
}

describe('Stripe Test Mode Payments, Webhooks, Idempotency & Reconciliation', () => {
  it('rejects client-supplied amount tampering and computes amount server-side', async () => {
    const { app } = buildTestApp();

    const tampered = await request(app)
      .post('/api/v1/payments/checkout')
      .send({ planId: 'PRO_MONTHLY', amount: 1 });
    expect(tampered.status).toBe(400);
    expect(tampered.body.error.code).toBe('VALIDATION_ERROR');

    const valid = await request(app)
      .post('/api/v1/payments/checkout')
      .send({ planId: 'PRO_MONTHLY' });
    expect(valid.status).toBe(201);
    expect(valid.body.data.order.amount).toBe(999);
    expect(valid.body.data.order.status).toBe('pending');
    expect(valid.body.data.checkoutUrl).toContain('https://checkout.stripe.com');
  });

  it('rejects unsigned or invalid-signature webhooks', async () => {
    const { app } = buildTestApp();

    const unsigned = await request(app)
      .post('/api/v1/payments/webhook')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ id: 'evt_1', type: 'checkout.session.completed' }));
    expect(unsigned.status).toBe(400);
    expect(unsigned.body.error.code).toBe('WEBHOOK_SIGNATURE_INVALID');

    const badSig = await request(app)
      .post('/api/v1/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('Stripe-Signature', 't=123,v1=deadbeef')
      .send(JSON.stringify({ id: 'evt_1', type: 'checkout.session.completed' }));
    expect(badSig.status).toBe(400);
    expect(badSig.body.error.code).toBe('WEBHOOK_SIGNATURE_INVALID');
  });

  it('replaying the same signed webhook 5 times causes exactly one state change', async () => {
    const { app, repo } = buildTestApp();

    const checkout = await request(app)
      .post('/api/v1/payments/checkout')
      .send({ planId: 'PRO_MONTHLY' });
    const orderId = checkout.body.data.order.id;

    const { payload, signature } = signStripeEvent({
      id: 'evt_replay_test_001',
      type: 'checkout.session.completed',
      data: {
        object: {
          id: `cs_test_${orderId}`,
          payment_intent: `pi_test_${orderId}`,
          metadata: { orderId },
        },
      },
    });

    const results = [];
    for (let i = 0; i < 5; i++) {
      const res = await request(app)
        .post('/api/v1/payments/webhook')
        .set('Content-Type', 'application/json')
        .set('Stripe-Signature', signature)
        .send(payload);
      results.push(res);
    }

    expect(results[0].status).toBe(200);
    expect(results[0].body).toEqual({ received: true, duplicate: false });

    for (let i = 1; i < 5; i++) {
      expect(results[i].status).toBe(200);
      expect(results[i].body).toEqual({ received: true, duplicate: true });
    }

    const order = await repo.findOrderById(orderId);
    expect(order.status).toBe('paid');
    expect(repo.userPlans.get(USER_ID)).toBe('PRO');
  });

  it('handles webhook arriving before client fetches order status & tab closed mid-payment', async () => {
    const { app } = buildTestApp();

    const checkout = await request(app)
      .post('/api/v1/payments/checkout')
      .send({ planId: 'PRO_YEARLY' });
    const orderId = checkout.body.data.order.id;

    // Tab closed mid-payment -> checkout.session.expired arrives
    const { payload, signature } = signStripeEvent({
      id: 'evt_expired_001',
      type: 'checkout.session.expired',
      data: {
        object: {
          id: `cs_test_${orderId}`,
          metadata: { orderId },
        },
      },
    });

    await request(app)
      .post('/api/v1/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('Stripe-Signature', signature)
      .send(payload);

    const statusRes = await request(app).get(`/api/v1/payments/orders/${orderId}`);
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.data.status).toBe('failed');
  });

  it('enforces legal state transitions and blocks double-refunds with 409', async () => {
    expect(() => assertTransition('created', 'refunded')).toThrow();
    expect(() => assertTransition('paid', 'failed')).toThrow();

    const { app, repo, gateway } = buildTestApp();
    const checkout = await request(app)
      .post('/api/v1/payments/checkout')
      .send({ planId: 'PRO_MONTHLY' });
    const orderId = checkout.body.data.order.id;

    // Cannot refund a pending order
    const earlyRefund = await request(app).post(`/api/v1/payments/orders/${orderId}/refund`);
    expect(earlyRefund.status).toBe(409);

    // Mark paid via webhook
    const { payload, signature } = signStripeEvent({
      id: 'evt_paid_for_refund',
      type: 'checkout.session.completed',
      data: {
        object: {
          id: `cs_test_${orderId}`,
          payment_intent: `pi_test_${orderId}`,
          metadata: { orderId },
        },
      },
    });
    await request(app)
      .post('/api/v1/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('Stripe-Signature', signature)
      .send(payload);

    // First refund succeeds
    const refund1 = await request(app).post(`/api/v1/payments/orders/${orderId}/refund`);
    expect(refund1.status).toBe(200);
    expect(refund1.body.data.status).toBe('refunded');
    expect(repo.userPlans.get(USER_ID)).toBe('FREE');
    expect(gateway.refundCalls).toBe(1);

    // Second refund is rejected
    const refund2 = await request(app).post(`/api/v1/payments/orders/${orderId}/refund`);
    expect(refund2.status).toBe(409);
    expect(gateway.refundCalls).toBe(1);
  });

  it('handles gateway timeout cleanly and honors Idempotency-Key on retry', async () => {
    const { app: failingApp } = buildTestApp({ shouldTimeout: true });
    const failedRes = await request(failingApp)
      .post('/api/v1/payments/checkout')
      .set('Idempotency-Key', 'idem_timeout_1')
      .send({ planId: 'PRO_MONTHLY' });
    expect(failedRes.status).toBe(502);
    expect(failedRes.body.error.code).toBe('GATEWAY_ERROR');

    const { app, gateway } = buildTestApp();
    const first = await request(app)
      .post('/api/v1/payments/checkout')
      .set('Idempotency-Key', 'idem_retry_1')
      .send({ planId: 'PRO_MONTHLY' });
    const second = await request(app)
      .post('/api/v1/payments/checkout')
      .set('Idempotency-Key', 'idem_retry_1')
      .send({ planId: 'PRO_MONTHLY' });

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(second.body.data.order.id).toBe(first.body.data.order.id);
    expect(gateway.checkoutCalls).toBe(1);
  });

  it('reconciles DB orders against Stripe records and reports all mismatch types', () => {
    const report = reconcileOrders({
      dbOrders: [
        { id: 'ord_1', status: 'pending', amount: 999, stripePaymentIntentId: 'pi_1' },
        { id: 'ord_2', status: 'paid', amount: 500, stripePaymentIntentId: 'pi_2' },
        { id: 'ord_3', status: 'paid', amount: 999, stripePaymentIntentId: 'pi_missing' },
      ],
      gatewayIntents: [
        { id: 'pi_1', status: 'succeeded', amount: 999, amount_refunded: 0 },
        { id: 'pi_2', status: 'succeeded', amount: 999, amount_refunded: 0 },
        { id: 'pi_orphan', status: 'succeeded', amount: 9900, amount_refunded: 0 },
      ],
    });

    expect(report.isClean).toBe(false);
    expect(report.mismatchCount).toBe(4);
    expect(report.mismatches.map((m) => m.type)).toEqual([
      'STATUS_MISMATCH',
      'AMOUNT_MISMATCH',
      'MISSING_IN_GATEWAY',
      'MISSING_IN_DB',
    ]);
  });
});
