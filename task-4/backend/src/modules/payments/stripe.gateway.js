import Stripe from 'stripe';

export class StripeGateway {
  constructor({ secretKey, webhookSecret } = {}) {
    this.secretKey = secretKey ?? process.env.STRIPE_SECRET_KEY;
    this.webhookSecret = webhookSecret ?? process.env.STRIPE_WEBHOOK_SECRET;
    this.client = this.secretKey
      ? new Stripe(this.secretKey, { timeout: 10_000, maxNetworkRetries: 2 })
      : null;
  }

  _requireClient() {
    if (!this.client) {
      throw new Error('Stripe client is not configured');
    }
    return this.client;
  }

  async createCheckoutSession({
    orderId,
    userId,
    plan,
    successUrl,
    cancelUrl,
    idempotencyKey,
  }) {
    const stripe = this._requireClient();
    const session = await stripe.checkout.sessions.create(
      {
        mode: 'payment',
        payment_method_types: ['card'],
        line_items: [
          {
            price_data: {
              currency: plan.currency,
              product_data: { name: plan.name },
              unit_amount: plan.amount,
            },
            quantity: 1,
          },
        ],
        metadata: {
          orderId,
          userId,
          planId: plan.id,
        },
        payment_intent_data: {
          metadata: { orderId, userId, planId: plan.id },
        },
        success_url: successUrl,
        cancel_url: cancelUrl,
      },
      { idempotencyKey },
    );

    return {
      sessionId: session.id,
      paymentIntentId:
        typeof session.payment_intent === 'string'
          ? session.payment_intent
          : session.payment_intent?.id ?? null,
      url: session.url,
    };
  }

  async createRefund({ paymentIntentId, idempotencyKey }) {
    const stripe = this._requireClient();
    const refund = await stripe.refunds.create(
      { payment_intent: paymentIntentId },
      { idempotencyKey },
    );
    return {
      refundId: refund.id,
      status: refund.status,
    };
  }

  constructWebhookEvent(rawBody, signature) {
    const stripe = this._requireClient();
    return stripe.webhooks.constructEvent(rawBody, signature, this.webhookSecret);
  }

  async listRecentPaymentIntents(limit = 100) {
    const stripe = this._requireClient();
    const list = await stripe.paymentIntents.list({ limit });
    return list.data;
  }
}

export const stripeGateway = new StripeGateway();
