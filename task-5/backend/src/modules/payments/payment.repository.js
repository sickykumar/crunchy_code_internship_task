import { OrderModel } from './order.model.js';
import { WebhookEventModel } from './webhook-event.model.js';
import { UserModel } from '../users/user.model.js';

export class PaymentRepository {
  async createOrder({ userId, planId, amount, currency, idempotencyKey }) {
    const doc = await OrderModel.create({
      userId,
      planId,
      amount,
      currency,
      status: 'created',
      idempotencyKey,
    });
    return doc.toJSON();
  }

  async findOrderById(id) {
    const doc = await OrderModel.findById(id).exec();
    return doc ? doc.toJSON() : null;
  }

  async findOrderByIdempotencyKey(idempotencyKey) {
    const doc = await OrderModel.findOne({ idempotencyKey }).exec();
    return doc ? doc.toJSON() : null;
  }

  async findOrderBySessionOrIntent({ sessionId, paymentIntentId }) {
    const clauses = [];
    if (sessionId) clauses.push({ stripeSessionId: sessionId });
    if (paymentIntentId) clauses.push({ stripePaymentIntentId: paymentIntentId });
    if (clauses.length === 0) return null;

    const doc = await OrderModel.findOne({ $or: clauses }).exec();
    return doc ? doc.toJSON() : null;
  }

  async listOrders(userId) {
    const filter = userId ? { userId } : {};
    const docs = await OrderModel.find(filter).sort({ createdAt: -1 }).exec();
    return docs.map((d) => d.toJSON());
  }

  async updateOrder(id, patch) {
    const doc = await OrderModel.findByIdAndUpdate(
      id,
      { $set: patch },
      { new: true, runValidators: true },
    ).exec();
    return doc ? doc.toJSON() : null;
  }

  async updateUserPlan(userId, plan) {
    await UserModel.updateOne({ _id: userId }, { $set: { plan } }).exec();
  }

  /**
   * Atomically records a webhook eventId. Returns true if newly inserted, false if duplicate.
   */
  async recordWebhookEventOnce({ eventId, type, orderId = null }) {
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    try {
      await WebhookEventModel.create({
        eventId,
        type,
        orderId,
        processedAt: new Date(),
        expiresAt,
      });
      return true;
    } catch (err) {
      if (err && err.code === 11000) {
        return false;
      }
      throw err;
    }
  }
}

export const paymentRepository = new PaymentRepository();
