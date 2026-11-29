function mapGatewayIntentStatus(intent) {
  if (intent.amount_refunded && intent.amount_refunded > 0) {
    return 'refunded';
  }
  if (intent.status === 'succeeded') return 'paid';
  if (intent.status === 'canceled') return 'failed';
  return 'pending';
}

/**
 * Compares DB orders against Stripe PaymentIntents and returns all discrepancies.
 */
export function reconcileOrders({ dbOrders, gatewayIntents }) {
  const mismatches = [];
  const intentById = new Map(gatewayIntents.map((pi) => [pi.id, pi]));
  const matchedIntentIds = new Set();

  for (const order of dbOrders) {
    if (!order.stripePaymentIntentId) {
      if (order.status === 'paid' || order.status === 'refunded') {
        mismatches.push({
          type: 'MISSING_IN_GATEWAY',
          orderId: order.id,
          dbStatus: order.status,
          dbAmount: order.amount,
          reason: 'Order marked paid/refunded in DB but has no stripePaymentIntentId',
        });
      }
      continue;
    }

    const intent = intentById.get(order.stripePaymentIntentId);
    if (!intent) {
      mismatches.push({
        type: 'MISSING_IN_GATEWAY',
        orderId: order.id,
        paymentIntentId: order.stripePaymentIntentId,
        dbStatus: order.status,
        dbAmount: order.amount,
        reason: 'PaymentIntent not found in Stripe gateway records',
      });
      continue;
    }

    matchedIntentIds.add(intent.id);
    const gatewayStatus = mapGatewayIntentStatus(intent);

    if (order.status !== gatewayStatus) {
      mismatches.push({
        type: 'STATUS_MISMATCH',
        orderId: order.id,
        paymentIntentId: intent.id,
        dbStatus: order.status,
        gatewayStatus,
      });
    }

    if (order.amount !== intent.amount) {
      mismatches.push({
        type: 'AMOUNT_MISMATCH',
        orderId: order.id,
        paymentIntentId: intent.id,
        dbAmount: order.amount,
        gatewayAmount: intent.amount,
      });
    }
  }

  for (const intent of gatewayIntents) {
    if (!matchedIntentIds.has(intent.id) && intent.status === 'succeeded') {
      mismatches.push({
        type: 'MISSING_IN_DB',
        paymentIntentId: intent.id,
        gatewayStatus: mapGatewayIntentStatus(intent),
        gatewayAmount: intent.amount,
        reason: 'Succeeded PaymentIntent in Stripe has no matching order in DB',
      });
    }
  }

  return {
    checkedOrders: dbOrders.length,
    checkedIntents: gatewayIntents.length,
    mismatchCount: mismatches.length,
    isClean: mismatches.length === 0,
    mismatches,
  };
}
