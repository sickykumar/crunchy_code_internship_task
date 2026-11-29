import { Router } from 'express';
import { validate } from '../../middleware/validate.js';
import { authController } from './auth.controller.js';
import {
  loginBodySchema,
  registerBodySchema,
  updateUserRoleBodySchema,
  userIdParamsSchema,
} from './auth.schemas.js';

function asyncHandler(fn) {
  return (req, res, next) => {
    fn(req, res, next).catch(next);
  };
}

export function createAuthRouter({
  controller = authController,
  authenticate,
  authorize,
  authRateLimiter,
}) {
  const router = Router();

  router.post(
    '/register',
    authRateLimiter,
    validate({ body: registerBodySchema }),
    asyncHandler(controller.register),
  );

  router.post(
    '/login',
    authRateLimiter,
    validate({ body: loginBodySchema }),
    asyncHandler(controller.login),
  );

  router.post('/refresh', authRateLimiter, asyncHandler(controller.refresh));

  router.post('/logout', authenticate, asyncHandler(controller.logout));

  router.get('/me', authenticate, asyncHandler(controller.me));

  router.get(
    '/users',
    authenticate,
    authorize('ADMIN'),
    asyncHandler(controller.listUsers),
  );

  router.patch(
    '/users/:id/role',
    authenticate,
    authorize('ADMIN'),
    validate({ params: userIdParamsSchema, body: updateUserRoleBodySchema }),
    asyncHandler(controller.updateUserRole),
  );

  return router;
}
