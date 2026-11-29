import { Router } from 'express';
import { validate } from '../../middleware/validate.js';
import { taskController } from './task.controller.js';
import {
  createTaskBodySchema,
  listTasksQuerySchema,
  taskIdParamsSchema,
  updateTaskBodySchema,
} from './task.schemas.js';

function asyncHandler(fn) {
  return (req, res, next) => {
    fn(req, res, next).catch(next);
  };
}

export function createTaskRouter(controller = taskController) {
  const router = Router();

  router.get(
    '/',
    validate({ query: listTasksQuerySchema }),
    asyncHandler(controller.list),
  );

  router.post(
    '/',
    validate({ body: createTaskBodySchema }),
    asyncHandler(controller.create),
  );

  router.get(
    '/:id',
    validate({ params: taskIdParamsSchema }),
    asyncHandler(controller.getById),
  );

  router.patch(
    '/:id',
    validate({ params: taskIdParamsSchema, body: updateTaskBodySchema }),
    asyncHandler(controller.update),
  );

  router.delete(
    '/:id',
    validate({ params: taskIdParamsSchema }),
    asyncHandler(controller.remove),
  );

  return router;
}
