import mongoose from 'mongoose';
import { PAYMENT_STATES } from './payment.state.js';

const orderSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    planId: {
      type: String,
      required: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 1,
    },
    currency: {
      type: String,
      default: 'usd',
      required: true,
    },
    status: {
      type: String,
      enum: PAYMENT_STATES,
      default: 'created',
      required: true,
      index: true,
    },
    idempotencyKey: {
      type: String,
      required: true,
      unique: true,
    },
    stripeSessionId: {
      type: String,
      default: null,
      index: true,
    },
    stripePaymentIntentId: {
      type: String,
      default: null,
      index: true,
    },
    stripeRefundId: {
      type: String,
      default: null,
    },
    failureReason: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
    toJSON: {
      transform(_doc, ret) {
        ret.id = String(ret._id);
        ret.userId = String(ret.userId);
        delete ret._id;
        return ret;
      },
    },
  },
);

orderSchema.index({ userId: 1, createdAt: -1 }, { name: 'idx_orders_user_created' });

export const OrderModel =
  mongoose.models.Order ?? mongoose.model('Order', orderSchema);
