import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { authorize, createAuthenticate } from '../src/middleware/auth.middleware.js';
import { createAuthRateLimiter } from '../src/middleware/rate-limit.middleware.js';
import { AuthController } from '../src/modules/auth/auth.controller.js';
import { AuthService } from '../src/modules/auth/auth.service.js';
import { TaskController } from '../src/modules/tasks/task.controller.js';
import { TaskService } from '../src/modules/tasks/task.service.js';

const TEST_CONFIG = {
  JWT_ACCESS_SECRET: 'test-access-secret-minimum-32-characters-long',
  JWT_REFRESH_SECRET: 'test-refresh-secret-minimum-32-characters-long',
  JWT_ACCESS_EXPIRES_IN: '15m',
  JWT_REFRESH_EXPIRES_IN: '7d',
  BCRYPT_ROUNDS: 10,
};

class InMemoryAuthRepository {
  constructor() {
    this.users = new Map();
    this.refreshTokens = new Map();
    this.blacklist = new Set();
  }

  _toPublic(u) {
    const { passwordHash: _ph, ...rest } = u;
    return { ...rest, id: u._id };
  }

  async findUserByEmailWithPassword(email) {
    for (const u of this.users.values()) {
      if (u.email === email) {
        return {
          ...u,
          toJSON: () => this._toPublic(u),
        };
      }
    }
    return null;
  }

  async findUserById(id) {
    const u = this.users.get(id);
    return u ? this._toPublic(u) : null;
  }

  async listUsers() {
    return Array.from(this.users.values()).map((u) => this._toPublic(u));
  }

  async createUser({ name, email, passwordHash }) {
    const id = new mongoose.Types.ObjectId().toString();
    const user = {
      _id: id,
      name,
      email,
      passwordHash,
      role: 'USER',
      failedLoginAttempts: 0,
      lockUntil: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.users.set(id, user);
    return this._toPublic(user);
  }

  async updateUserRole(id, role) {
    const u = this.users.get(id);
    if (!u) return null;
    u.role = role;
    u.updatedAt = new Date();
    return this._toPublic(u);
  }

  async recordFailedLogin(id, failedLoginAttempts, lockUntil) {
    const u = this.users.get(id);
    if (u) {
      u.failedLoginAttempts = failedLoginAttempts;
      u.lockUntil = lockUntil;
    }
  }

  async resetFailedLogins(id) {
    const u = this.users.get(id);
    if (u) {
      u.failedLoginAttempts = 0;
      u.lockUntil = null;
    }
  }

  async saveRefreshToken({ jti, familyId, userId, expiresAt }) {
    this.refreshTokens.set(jti, {
      jti,
      familyId,
      userId,
      revoked: false,
      replacedByJti: null,
      expiresAt,
    });
  }

  async findRefreshTokenByJti(jti) {
    return this.refreshTokens.get(jti) ?? null;
  }

  async rotateRefreshToken(oldJti, newTokenData) {
    const old = this.refreshTokens.get(oldJti);
    if (old) {
      old.revoked = true;
      old.replacedByJti = newTokenData.jti;
    }
    await this.saveRefreshToken(newTokenData);
  }

  async revokeTokenFamily(familyId) {
    for (const token of this.refreshTokens.values()) {
      if (token.familyId === familyId) {
        token.revoked = true;
      }
    }
  }

  async blacklistAccessToken({ jti }) {
    this.blacklist.add(jti);
  }

  async isAccessTokenBlacklisted(jti) {
    return this.blacklist.has(jti);
  }
}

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

  async countByOwner(ownerId) {
    return Array.from(this.store.values()).filter((t) => t.ownerId === ownerId).length;
  }

  async getUserPlan() {
    return 'FREE';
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
  const authRepo = new InMemoryAuthRepository();
  const authService = new AuthService(authRepo, () => TEST_CONFIG);
  const authController = new AuthController(authService);
  const authenticate = createAuthenticate(authService);
  const authRateLimiter = createAuthRateLimiter({
    windowMs: 60_000,
    max: opts.rateLimitMax ?? 100,
  });

  const taskRepo = new InMemoryTaskRepository();
  const taskService = new TaskService(taskRepo);
  const taskController = new TaskController(taskService);

  const app = createApp({
    authService,
    authController,
    authenticate,
    authorize,
    authRateLimiter,
    taskController,
    dbHealthCheck: async () => true,
  });

  return { app, authRepo };
}

function extractRefreshCookie(res) {
  const cookies = res.headers['set-cookie'] ?? [];
  const raw = cookies.find((c) => c.startsWith('refreshToken='));
  return raw ?? '';
}

describe('Auth, Refresh Rotation, RBAC & Security Controls', () => {
  it('registers with bcrypt, sets httpOnly cookie, and blocks role escalation in body', async () => {
    const { app, authRepo } = buildTestApp();

    const escalated = await request(app).post('/api/v1/auth/register').send({
      name: 'Hacker',
      email: 'hacker@example.com',
      password: 'Password123!',
      role: 'ADMIN',
    });
    expect(escalated.status).toBe(400);
    expect(escalated.body.error.code).toBe('VALIDATION_ERROR');

    const res = await request(app).post('/api/v1/auth/register').send({
      name: 'Alice',
      email: 'alice@example.com',
      password: 'Password123!',
    });

    expect(res.status).toBe(201);
    expect(res.body.data.user.role).toBe('USER');
    expect(res.body.data.user.passwordHash).toBeUndefined();
    expect(res.body.data.accessToken).toBeTypeOf('string');

    const cookie = extractRefreshCookie(res);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Strict');

    const stored = await authRepo.findUserByEmailWithPassword('alice@example.com');
    expect(stored.passwordHash).toMatch(/^\$2[aby]\$10\$/);
  });

  it('rotates refresh tokens and revokes entire family on reuse', async () => {
    const { app } = buildTestApp();

    const reg = await request(app).post('/api/v1/auth/register').send({
      name: 'Bob',
      email: 'bob@example.com',
      password: 'Password123!',
    });
    const cookie1 = extractRefreshCookie(reg).split(';')[0];

    const refresh1 = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookie1);
    expect(refresh1.status).toBe(200);
    const cookie2 = extractRefreshCookie(refresh1).split(';')[0];
    expect(cookie2).not.toBe(cookie1);

    // Attack: replay old refresh token cookie1
    const replay = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookie1);
    expect(replay.status).toBe(401);

    // Entire family is now revoked, so even cookie2 must be rejected
    const afterRevoke = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookie2);
    expect(afterRevoke.status).toBe(401);
  });

  it('invalidates both refresh family and access token on logout', async () => {
    const { app } = buildTestApp();

    const reg = await request(app).post('/api/v1/auth/register').send({
      name: 'Carol',
      email: 'carol@example.com',
      password: 'Password123!',
    });
    const token = reg.body.data.accessToken;
    const cookie = extractRefreshCookie(reg).split(';')[0];

    const meBefore = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${token}`);
    expect(meBefore.status).toBe(200);

    const logoutRes = await request(app)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${token}`)
      .set('Cookie', cookie);
    expect(logoutRes.status).toBe(204);

    // Access token is now blacklisted
    const meAfter = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${token}`);
    expect(meAfter.status).toBe(401);

    // Refresh cookie is also revoked
    const refreshAfter = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookie);
    expect(refreshAfter.status).toBe(401);
  });

  it('rejects tampered tokens, alg:none tokens, and refresh-as-access tokens', async () => {
    const { app } = buildTestApp();

    const unsignedHeader = Buffer.from(
      JSON.stringify({ alg: 'none', typ: 'JWT' }),
    ).toString('base64url');
    const forgedPayload = Buffer.from(
      JSON.stringify({
        sub: new mongoose.Types.ObjectId().toString(),
        role: 'ADMIN',
        jti: 'fake-jti',
        type: 'access',
      }),
    ).toString('base64url');
    const algNoneToken = `${unsignedHeader}.${forgedPayload}.`;

    const resAlgNone = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${algNoneToken}`);
    expect(resAlgNone.status).toBe(401);

    const wrongSecretToken = jwt.sign(
      { sub: '123', role: 'ADMIN', jti: 'x', type: 'access' },
      'wrong-secret',
    );
    const resTampered = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${wrongSecretToken}`);
    expect(resTampered.status).toBe(401);

    const wrongTypeToken = jwt.sign(
      { sub: '123', role: 'ADMIN', jti: 'x', type: 'refresh' },
      TEST_CONFIG.JWT_ACCESS_SECRET,
    );
    const resWrongType = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${wrongTypeToken}`);
    expect(resWrongType.status).toBe(401);
  });

  it('enforces account lockout after 5 failed login attempts', async () => {
    const { app } = buildTestApp();

    await request(app).post('/api/v1/auth/register').send({
      name: 'Dave',
      email: 'dave@example.com',
      password: 'CorrectPassword1!',
    });

    for (let i = 0; i < 4; i++) {
      const fail = await request(app).post('/api/v1/auth/login').send({
        email: 'dave@example.com',
        password: 'WrongPassword!',
      });
      expect(fail.status).toBe(401);
    }

    const fifthFail = await request(app).post('/api/v1/auth/login').send({
      email: 'dave@example.com',
      password: 'WrongPassword!',
    });
    expect(fifthFail.status).toBe(423);
    expect(fifthFail.body.error.code).toBe('ACCOUNT_LOCKED');

    // Even the correct password is blocked while locked
    const lockedAttempt = await request(app).post('/api/v1/auth/login').send({
      email: 'dave@example.com',
      password: 'CorrectPassword1!',
    });
    expect(lockedAttempt.status).toBe(423);
  });

  it('enforces rate limiting on auth endpoints', async () => {
    const { app } = buildTestApp({ rateLimitMax: 2 });

    await request(app).post('/api/v1/auth/login').send({
      email: 'a@b.com',
      password: 'x',
    });
    await request(app).post('/api/v1/auth/login').send({
      email: 'a@b.com',
      password: 'x',
    });
    const limited = await request(app).post('/api/v1/auth/login').send({
      email: 'a@b.com',
      password: 'x',
    });

    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
  });

  it('enforces RBAC (USER, MANAGER, ADMIN) and prevents IDOR on tasks', async () => {
    const { app, authRepo } = buildTestApp();

    const userARes = await request(app).post('/api/v1/auth/register').send({
      name: 'User A',
      email: 'a@example.com',
      password: 'Password123!',
    });
    const userAToken = userARes.body.data.accessToken;

    const userBRes = await request(app).post('/api/v1/auth/register').send({
      name: 'User B',
      email: 'b@example.com',
      password: 'Password123!',
    });
    const userBToken = userBRes.body.data.accessToken;

    const mgrRes = await request(app).post('/api/v1/auth/register').send({
      name: 'Manager',
      email: 'mgr@example.com',
      password: 'Password123!',
    });
    await authRepo.updateUserRole(mgrRes.body.data.user.id, 'MANAGER');
    const mgrLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'mgr@example.com',
      password: 'Password123!',
    });
    const mgrToken = mgrLogin.body.data.accessToken;

    const adminRes = await request(app).post('/api/v1/auth/register').send({
      name: 'Admin',
      email: 'admin@example.com',
      password: 'Password123!',
    });
    await authRepo.updateUserRole(adminRes.body.data.user.id, 'ADMIN');
    const adminLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'admin@example.com',
      password: 'Password123!',
    });
    const adminToken = adminLogin.body.data.accessToken;

    // User A creates a task
    const taskRes = await request(app)
      .post('/api/v1/tasks')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ title: 'Private Task A' });
    expect(taskRes.status).toBe(201);
    const taskId = taskRes.body.data.id;

    // IDOR: User B cannot read, update, or delete User A's task
    const bGet = await request(app)
      .get(`/api/v1/tasks/${taskId}`)
      .set('Authorization', `Bearer ${userBToken}`);
    expect(bGet.status).toBe(403);

    // MANAGER can view all tasks, but cannot access ADMIN user list or delete User A's task
    const mgrList = await request(app)
      .get('/api/v1/tasks')
      .set('Authorization', `Bearer ${mgrToken}`);
    expect(mgrList.status).toBe(200);
    expect(mgrList.body.data).toHaveLength(1);

    const mgrUsers = await request(app)
      .get('/api/v1/auth/users')
      .set('Authorization', `Bearer ${mgrToken}`);
    expect(mgrUsers.status).toBe(403);

    const mgrDelete = await request(app)
      .delete(`/api/v1/tasks/${taskId}`)
      .set('Authorization', `Bearer ${mgrToken}`);
    expect(mgrDelete.status).toBe(403);

    // ADMIN can list users and delete any task
    const adminUsers = await request(app)
      .get('/api/v1/auth/users')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminUsers.status).toBe(200);
    expect(adminUsers.body.data).toHaveLength(4);

    const adminDelete = await request(app)
      .delete(`/api/v1/tasks/${taskId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminDelete.status).toBe(204);
  });
});
