import { NotFoundError } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';
import { taskRepository as defaultRepo } from './task.repository.js';

export class TaskService {
  constructor(repository = defaultRepo) {
    this.repository = repository;
  }

  async listTasks(query) {
    const { items, total } = await this.repository.findMany(query);
    const totalPages = total === 0 ? 0 : Math.ceil(total / query.limit);

    logger.debug({
      msg: 'tasks.listed',
      page: query.page,
      limit: query.limit,
      total,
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

  async getTaskById(id) {
    const task = await this.repository.findById(id);
    if (!task) {
      throw new NotFoundError(`Task with id '${id}' was not found`);
    }
    return task;
  }

  async createTask(input) {
    const task = await this.repository.create(input);
    logger.info({ msg: 'task.created', taskId: task.id, priority: task.priority });
    return task;
  }

  async updateTask(id, input) {
    const updated = await this.repository.updateById(id, input);
    if (!updated) {
      throw new NotFoundError(`Task with id '${id}' was not found`);
    }
    logger.info({ msg: 'task.updated', taskId: updated.id, status: updated.status });
    return updated;
  }

  async deleteTask(id) {
    const deleted = await this.repository.deleteById(id);
    if (!deleted) {
      throw new NotFoundError(`Task with id '${id}' was not found`);
    }
    logger.info({ msg: 'task.deleted', taskId: id });
  }
}

export const taskService = new TaskService();
