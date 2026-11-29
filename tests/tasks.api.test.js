import mongoose from 'mongoose';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { TaskController } from '../src/modules/tasks/task.controller.js';
import { TaskModel } from '../src/modules/tasks/task.model.js';
import { createTaskRouter } from '../src/modules/tasks/task.routes.js';
import { TaskService } from '../src/modules/tasks/task.service.js';

class InMemoryTaskRepository {
  constructor() {
    this.store = new Map();
  }

  async findMany(query) {
    let items = Array.from(this.store.values());

    if (query.status) {
      items = items.filter((t) => t.status === query.status);
    }
    if (query.priority) {
      items = items.filter((t) => t.priority === query.priority);
    }

    items.sort((a, b) => {
      const aVal = a[query.sortBy];
      const bVal = b[query.sortBy];
      const aCmp = aVal instanceof Date ? aVal.getTime() : String(aVal ?? '');
      const bCmp = bVal instanceof Date ? bVal.getTime() : String(bVal ?? '');
      if (aCmp === bCmp) return 0;
      const order = aCmp < bCmp ? -1 : 1;
      return query.sortOrder === 'asc' ? order : -order;
    });

    const total = items.length;
    const skip = (query.page - 1) * query.limit;
    return { items: items.slice(skip, skip + query.limit), total };
  }

  async findById(id) {
    return this.store.get(id) ?? null;
  }

  async create(data) {
    const now = new Date();
    const task = {
      id: new mongoose.Types.ObjectId().toString(),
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

    const updated = {
      ...existing,
      ...data,
      updatedAt: new Date(),
    };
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
  const taskRouter = createTaskRouter(controller);

  return createApp({
    taskRouter,
    dbHealthCheck: async () => opts.dbHealthy ?? true,
  });
}

describe('Tasks API & Cross-Cutting Middleware', () => {
  it('defines proper Mongoose indexes on TaskModel', () => {
    const indexes = TaskModel.schema.indexes().map(([, opts]) => opts.name);
    expect(indexes).toContain('idx_tasks_status_priority');
    expect(indexes).toContain('idx_tasks_created_at_desc');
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
      title: '  Ship layered backend  ',
      description: 'Routes -> Controllers -> Services -> Repositories',
      priority: 'HIGH',
    });

    expect(createRes.status).toBe(201);
    expect(createRes.headers.location).toBe(`/api/v1/tasks/${createRes.body.data.id}`);
    expect(createRes.body.data.title).toBe('Ship layered backend');
    expect(createRes.body.data.status).toBe('TODO');

    const taskId = createRes.body.data.id;

    const listRes = await request(app).get('/api/v1/tasks?page=1&limit=10&priority=HIGH');
    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(1);
    expect(listRes.body.meta).toEqual({
      page: 1,
      limit: 10,
      total: 1,
      totalPages: 1,
      hasNext: false,
      hasPrev: false,
    });

    const getRes = await request(app).get(`/api/v1/tasks/${taskId}`);
    expect(getRes.status).toBe(200);
    expect(getRes.body.data.id).toBe(taskId);

    const patchRes = await request(app)
      .patch(`/api/v1/tasks/${taskId}`)
      .send({ status: 'DONE' });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.status).toBe('DONE');

    const deleteRes = await request(app).delete(`/api/v1/tasks/${taskId}`);
    expect(deleteRes.status).toBe(204);

    const afterDeleteRes = await request(app).get(`/api/v1/tasks/${taskId}`);
    expect(afterDeleteRes.status).toBe(404);
    expect(afterDeleteRes.body.error.code).toBe('NOT_FOUND');
  });

  it('returns consistent 400 VALIDATION_ERROR without stack trace on invalid input', async () => {
    const app = buildTestApp();
    const res = await request(app)
      .post('/api/v1/tasks')
      .set('X-Request-Id', 'req-val-001')
      .send({ title: '' });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Request validation failed',
        requestId: 'req-val-001',
        details: [{ path: 'body.title', message: 'Title cannot be empty' }],
      },
    });
    expect(JSON.stringify(res.body)).not.toContain('stack');
  });

  it('returns 400 VALIDATION_ERROR on invalid ObjectId param and empty PATCH body', async () => {
    const app = buildTestApp();

    const invalidIdRes = await request(app).get('/api/v1/tasks/not-an-object-id');
    expect(invalidIdRes.status).toBe(400);
    expect(invalidIdRes.body.error.code).toBe('VALIDATION_ERROR');

    const validObjectId = new mongoose.Types.ObjectId().toString();
    const emptyPatchRes = await request(app)
      .patch(`/api/v1/tasks/${validObjectId}`)
      .send({});
    expect(emptyPatchRes.status).toBe(400);
    expect(emptyPatchRes.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 400 MALFORMED_JSON on invalid JSON payload', async () => {
    const app = buildTestApp();
    const res = await request(app)
      .post('/api/v1/tasks')
      .set('Content-Type', 'application/json')
      .send('{"title":');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('MALFORMED_JSON');
  });

  it('returns 404 NOT_FOUND on unknown routes', async () => {
    const app = buildTestApp();
    const res = await request(app).get('/api/v1/unknown');

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('returns 500 INTERNAL_ERROR with safe message and no stack trace on unexpected error', async () => {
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
    expect(JSON.stringify(res.body)).not.toContain('Simulated database');
    expect(JSON.stringify(res.body)).not.toContain('stack');
  });
});
