import { randomUUID } from 'node:crypto';
import {
  AppError,
  ForbiddenError,
  NotFoundError,
} from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';
import { PLANS } from './payment.catalog.js';
import { paymentRepository as defaultRepo } from './payment.repository.js';
import { assertTransition } from './payment.state.js';
import { stripeGateway as defaultGateway } from './stripe.gateway.js';

export class PaymentService {
  constructor(repository = defaultRepo, gateway = defaultGateway) {
    this.repository = repository;
    this.gateway = gateway;
  }

  async createCheckout({ userId, planId, idempotencyKey }) {
    const plan = PLANS[planId];
    const key = idempotencyKey?.trim() || `chk_${userId}_${randomUUID()}`;

    const existing = await this.repository.findOrderByIdempotencyKey(key);
    if (existing) {
      if (existing.userId !== userId) {
        throw new ForbiddenError('Idempotency key belongs to another user');
      }
      logger.info({
        msg: 'payment.checkout_idempotent_hit',
        orderId: existing.id,
        status: existing.status,
      });
      return { order: existing, checkoutUrl: null };
    }

    // 1. Create order server-side first (amount always comes from PLANS catalog)
    const order = await this.repository.createOrder({
      userId,
      planId: plan.id,
      amount: plan.amount,
      currency: plan.currency,
      idempotencyKey: key,
    });

    const baseUrl = process.env.APP_BASE_URL ?? 'http://localhost:3000';

    try {
      const session = await this.gateway.createCheckoutSession({
        orderId: order.id,
        userId,
        plan,
        successUrl: `${baseUrl}/payment/success?orderId=${order.id}`,
        cancelUrl: `${baseUrl}/payment/cancel?orderId=${order.id}`,
        idempotencyKey: key,
      });

      assertTransition(order.status, 'pending');
      const updated = await this.repository.updateOrder(order.id, {
        status: 'pending',
        stripeSessionId: session.sessionId,
        stripePaymentIntentId: session.paymentIntentId,
      });

      logger.info({
        msg: 'payment.checkout_created',
        orderId: updated.id,
        planId: plan.id,
        amount: plan.amount,
      });

      return { order: updated, checkoutUrl: session.url };
    } catch (err) {
      assertTransition(order.status, 'failed');
      await this.repository.updateOrder(order.id, {
        status: 'failed',
        failureReason: err instanceof Error ? err.message : 'Gateway error',
      });
      logger.error({
        msg: 'payment.checkout_gateway_failed',
        orderId: order.id,
        error: err instanceof Error ? err.message : String(err),
      });
      throw new AppError(502, 'GATEWAY_ERROR', 'Payment gateway unavailable, please retry');
    }
  }

  async handleWebhook(rawBody, signature) {
    if (!signature) {
      throw new AppError(400, 'WEBHOOK_SIGNATURE_INVALID', 'Missing Stripe-Signature header');
    }

    let event;
    try {
      event = this.gateway.constructWebhookEvent(rawBody, signature);
    } catch {
      throw new AppError(400, 'WEBHOOK_SIGNATURE_INVALID', 'Invalid webhook signature');
    }

    const obj = event.data?.object ?? {};
    const orderId = obj.metadata?.orderId ?? null;

    // Idempotency guard: if this event.id was already processed, exit with no state change
    const isNew = await this.repository.recordWebhookEventOnce({
      eventId: event.id,
      type: event.type,
      orderId,
    });

    if (!isNew) {
      logger.info({ msg: 'webhook.duplicate_ignored', eventId: event.id, type: event.type });
      return { received: true, duplicate: true };
    }

    const order = orderId
      ? await this.repository.findOrderById(orderId)
      : await this.repository.findOrderBySessionOrIntent({
          sessionId: obj.id,
          paymentIntentId: typeof obj.payment_intent === 'string' ? obj.payment_intent : obj.id,
        });

    if (!order) {
      logger.warn({ msg: 'webhook.order_not_found', eventId: event.id, type: event.type });
      return { received: true, duplicate: false };
    }

    if (event.type === 'checkout.session.completed' || event.type === 'payment_intent.succeeded') {
      if (order.status === 'paid') {
        return { received: true, duplicate: false };
      }
      assertTransition(order.status, 'paid');
      const paymentIntentId =
        typeof obj.payment_intent === 'string'
          ? obj.payment_intent
          : event.type === 'payment_intent.succeeded'
            ? obj.id
            : order.stripePaymentIntentId;

      await this.repository.updateOrder(order.id, {
        status: 'paid',
        stripePaymentIntentId: paymentIntentId,
      });
      await this.repository.updateUserPlan(order.userId, 'PRO');
      logger.info({ msg: 'payment.marked_paid', orderId: order.id, eventId: event.id });
    } else if (
      event.type === 'payment_intent.payment_failed' ||
      event.type === 'checkout.session.expired'
    ) {
      if (order.status === 'failed' || order.status === 'paid' || order.status === 'refunded') {
        return { received: true, duplicate: false };
      }
      assertTransition(order.status, 'failed');
      await this.repository.updateOrder(order.id, {
        status: 'failed',
        failureReason: obj.last_payment_error?.message ?? event.type,
      });
      logger.info({ msg: 'payment.marked_failed', orderId: order.id, eventId: event.id });
    } else if (event.type === 'charge.refunded') {
      if (order.status === 'refunded') {
        return { received: true, duplicate: false };
      }
      assertTransition(order.status, 'refunded');
      await this.repository.updateOrder(order.id, { status: 'refunded' });
      await this.repository.updateUserPlan(order.userId, 'FREE');
      logger.info({ msg: 'payment.marked_refunded', orderId: order.id, eventId: event.id });
    }

    return { received: true, duplicate: false };
  }

  async getOrderById(orderId, actor) {
    const order = await this.repository.findOrderById(orderId);
    if (!order) {
      throw new NotFoundError(`Order '${orderId}' was not found`);
    }
    if (actor.role !== 'ADMIN' && order.userId !== actor.id) {
      throw new ForbiddenError('You can only access your own orders');
    }
    return order;
  }

  async listOrders(actor) {
    const scopeUserId = actor.role === 'ADMIN' ? undefined : actor.id;
    return this.repository.listOrders(scopeUserId);
  }

  async refundOrder(orderId, actor) {
    const order = await this.repository.findOrderById(orderId);
    if (!order) {
      throw new NotFoundError(`Order '${orderId}' was not found`);
    }
    if (actor.role !== 'ADMIN' && order.userId !== actor.id) {
      throw new ForbiddenError('You can only refund your own orders');
    }

    assertTransition(order.status, 'refunded');

    if (!order.stripePaymentIntentId) {
      throw new AppError(409, 'MISSING_PAYMENT_INTENT', 'Order has no Stripe PaymentIntent to refund');
    }

    const refund = await this.gateway.createRefund({
      paymentIntentId: order.stripePaymentIntentId,
      idempotencyKey: `refund_${order.id}`,
    });

    const updated = await this.repository.updateOrder(order.id, {
      status: 'refunded',
      stripeRefundId: refund.refundId,
    });
    await this.repository.updateUserPlan(order.userId, 'FREE');

    logger.info({
      msg: 'payment.refunded',
      orderId: updated.id,
      refundId: refund.refundId,
    });
    return updated;
  }
}

export const paymentService = new PaymentService();
