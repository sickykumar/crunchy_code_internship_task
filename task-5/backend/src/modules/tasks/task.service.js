import { ForbiddenError, NotFoundError } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';
import { taskRepository as defaultRepo } from './task.repository.js';

export const FREE_TASK_LIMIT = 5;

export class TaskService {
  constructor(repository = defaultRepo) {
    this.repository = repository;
  }

  async listTasks(query, actor) {
    const scopeOwnerId = actor.role === 'USER' ? actor.id : undefined;
    const { items, total } = await this.repository.findMany(query, scopeOwnerId);
    const totalPages = total === 0 ? 0 : Math.ceil(total / query.limit);

    logger.debug({
      msg: 'tasks.listed',
      page: query.page,
      limit: query.limit,
      total,
      actorRole: actor.role,
    });

    return {
      data: items,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages,
        hasNext: query.page < totalPages,
        hasPrev: query.page > 1 && totalPages > 0,
      },
    };
  }

  async getTaskById(id, actor) {
    const task = await this.repository.findById(id);
    if (!task) {
      throw new NotFoundError(`Task with id '${id}' was not found`);
    }
    if (actor.role === 'USER' && task.ownerId !== actor.id) {
      throw new ForbiddenError('You can only access your own tasks');
    }
    return task;
  }

  async createTask(input, actor) {
    if (actor.role === 'USER') {
      const plan = await this.repository.getUserPlan(actor.id);
      if (plan !== 'PRO') {
        const currentCount = await this.repository.countByOwner(actor.id);
        if (currentCount >= FREE_TASK_LIMIT) {
          throw new ForbiddenError(
            `Free plan limit reached (${FREE_TASK_LIMIT} tasks). Upgrade to Pro for unlimited tasks.`,
          );
        }
      }
    }

    const task = await this.repository.create(input, actor.id);
    logger.info({ msg: 'task.created', taskId: task.id, ownerId: actor.id });
    return task;
  }

  async updateTask(id, input, actor) {
    const existing = await this.repository.findById(id);
    if (!existing) {
      throw new NotFoundError(`Task with id '${id}' was not found`);
    }
    if (actor.role === 'USER' && existing.ownerId !== actor.id) {
      throw new ForbiddenError('You can only update your own tasks');
    }

    const updated = await this.repository.updateById(id, input);
    logger.info({ msg: 'task.updated', taskId: updated.id, status: updated.status });
    return updated;
  }

  async deleteTask(id, actor) {
    const existing = await this.repository.findById(id);
    if (!existing) {
      throw new NotFoundError(`Task with id '${id}' was not found`);
    }
    if (actor.role !== 'ADMIN' && existing.ownerId !== actor.id) {
      throw new ForbiddenError('Only the owner or an ADMIN can delete this task');
    }

    await this.repository.deleteById(id);
    logger.info({ msg: 'task.deleted', taskId: id, actorId: actor.id });
  }
}

export const taskService = new TaskService();
