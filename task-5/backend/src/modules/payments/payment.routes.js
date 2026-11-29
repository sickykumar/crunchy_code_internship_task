import { Router } from 'express';
import { validate } from '../../middleware/validate.js';
import { paymentController } from './payment.controller.js';
import { createCheckoutBodySchema, orderIdParamsSchema } from './payment.schemas.js';

function asyncHandler(fn) {
  return (req, res, next) => {
    fn(req, res, next).catch(next);
  };
}

export function createPaymentRouter({
  controller = paymentController,
  authenticate,
  authorize,
}) {
  const router = Router();
  const anyRole = authorize('USER', 'MANAGER', 'ADMIN');

  router.use(authenticate, anyRole);

  router.post(
    '/checkout',
    validate({ body: createCheckoutBodySchema }),
    asyncHandler(controller.checkout),
  );

  router.get('/orders', asyncHandler(controller.listOrders));

  router.get(
    '/orders/:orderId',
    validate({ params: orderIdParamsSchema }),
    asyncHandler(controller.getOrder),
  );

  router.post(
    '/orders/:orderId/refund',
    validate({ params: orderIdParamsSchema }),
    asyncHandler(controller.refund),
  );

  return router;
}
