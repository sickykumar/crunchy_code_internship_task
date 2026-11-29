import { z } from 'zod';

export const createCheckoutBodySchema = z
  .object({
    planId: z.enum(['PRO_MONTHLY', 'PRO_YEARLY']),
  })
  .strict();

export const orderIdParamsSchema = z.object({
  orderId: z
    .string()
    .regex(/^[0-9a-fA-F]{24}$/, 'orderId must be a valid MongoDB ObjectId'),
});
