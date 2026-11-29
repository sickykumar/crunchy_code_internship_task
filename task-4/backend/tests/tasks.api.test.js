import mongoose from 'mongoose';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { authorize } from '../src/middleware/auth.middleware.js';
import { TaskController } from '../src/modules/tasks/task.controller.js';
import { TaskModel } from '../src/modules/tasks/task.model.js';
import { createTaskRouter } from '../src/modules/tasks/task.routes.js';
import { TaskService } from '../src/modules/tasks/task.service.js';

class InMemoryTaskRepository {
  constructor() {
    this.store = new Map();
  }

  async findMany(query, ownerId) {
    let items = Array.from(this.store.values());
    if (ownerId) items = items.filter((t) => t.ownerId === ownerId);
    if (query.status) items = items.filter((t) => t.status === query.status);
    if (query.priority) items = items.filter((t) => t.priority === query.priority);
    const total = items.length;
    const skip = (query.page - 1) * query.limit;
    return { items: items.slice(skip, skip + query.limit), total };
  }

  async findById(id) {
    return this.store.get(id) ?? null;
  }

  async create(data, ownerId) {
    const now = new Date();
    const task = {
      id: new mongoose.Types.ObjectId().toString(),
      ownerId,
      title: data.title,
      description: data.description ?? null,
      status: data.status,
      priority: data.priority,
      dueDate: data.dueDate ?? null,
      createdAt: now,
      updatedAt: now,
    };
    this.store.set(task.id, task);
    return task;
  }

  async updateById(id, data) {
    const existing = this.store.get(id);
    if (!existing) return null;
    const updated = { ...existing, ...data, updatedAt: new Date() };
    this.store.set(id, updated);
    return updated;
  }

  async deleteById(id) {
    return this.store.delete(id);
  }
}

function buildTestApp(opts = {}) {
  const repo = new InMemoryTaskRepository();
  if (opts.throwOnList) {
    repo.findMany = async () => {
      throw new Error('Simulated database connection drop');
    };
  }
  const service = new TaskService(repo);
  const controller = new TaskController(service);
  const fakeAuthenticate = (req, _res, next) => {
    req.user = { id: '507f1f77bcf86cd799439011', role: 'USER', jti: 'j1', exp: 9999999999 };
    next();
  };

  return createApp({
    taskRouter: createTaskRouter({
      controller,
      authenticate: fakeAuthenticate,
      authorize,
    }),
    dbHealthCheck: async () => opts.dbHealthy ?? true,
  });
}

describe('Tasks API & Cross-Cutting Middleware', () => {
  it('defines proper Mongoose indexes on TaskModel', () => {
    const indexes = TaskModel.schema.indexes().map(([, opts]) => opts.name);
    expect(indexes).toContain('idx_tasks_owner_created_at');
    expect(indexes).toContain('idx_tasks_status_priority');
    expect(indexes).toContain('idx_tasks_due_date');
  });

  it('returns 200 on /health and echoes X-Request-Id', async () => {
    const app = buildTestApp();
    const res = await request(app)
      .get('/health')
      .set('X-Request-Id', 'trace-health-123');

    expect(res.status).toBe(200);
    expect(res.headers['x-request-id']).toBe('trace-health-123');
    expect(res.body.status).toBe('ok');
  });

  it('supports full CRUD lifecycle and pagination', async () => {
    const app = buildTestApp();

    const createRes = await request(app).post('/api/v1/tasks').send({
      title: '  Ship auth backend  ',
      priority: 'HIGH',
    });

    expect(createRes.status).toBe(201);
    const taskId = createRes.body.data.id;

    const listRes = await request(app).get('/api/v1/tasks?page=1&limit=10&priority=HIGH');
    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(1);

    const patchRes = await request(app)
      .patch(`/api/v1/tasks/${taskId}`)
      .send({ status: 'DONE' });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.status).toBe('DONE');

    const deleteRes = await request(app).delete(`/api/v1/tasks/${taskId}`);
    expect(deleteRes.status).toBe(204);
  });

  it('returns consistent 500 INTERNAL_ERROR without stack trace', async () => {
    const app = buildTestApp({ throwOnList: true });
    const res = await request(app)
      .get('/api/v1/tasks')
      .set('X-Request-Id', 'req-err-500');

    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'An unexpected error occurred',
        requestId: 'req-err-500',
      },
    });
  });
});
