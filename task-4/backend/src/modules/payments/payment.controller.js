import { paymentService as defaultService } from './payment.service.js';

export class PaymentController {
  constructor(service = defaultService) {
    this.service = service;
  }

  checkout = async (req, res) => {
    const idempotencyKey = req.header('idempotency-key');
    const result = await this.service.createCheckout({
      userId: req.user.id,
      planId: req.body.planId,
      idempotencyKey,
    });
    res.status(201).json({ data: result });
  };

  webhook = async (req, res) => {
    const signature = req.header('stripe-signature');
    const result = await this.service.handleWebhook(req.body, signature);
    res.status(200).json(result);
  };

  listOrders = async (req, res) => {
    const orders = await this.service.listOrders(req.user);
    res.status(200).json({ data: orders });
  };

  getOrder = async (req, res) => {
    const order = await this.service.getOrderById(req.params.orderId, req.user);
    res.status(200).json({ data: order });
  };

  refund = async (req, res) => {
    const order = await this.service.refundOrder(req.params.orderId, req.user);
    res.status(200).json({ data: order });
  };
}

export const paymentController = new PaymentController();
