import express from 'express';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createFlawedAuthRouter } from '../src/examples/flawed-auth.js';

describe('Comparative Audit — Flawed Reference vs Production Auth', () => {
  it('demonstrates Flaw 1: flawed /register allows role escalation via body', async () => {
    const app = express();
    app.use(express.json());
    app.use('/flawed', createFlawedAuthRouter());

    const res = await request(app).post('/flawed/register').send({
      email: 'attacker@example.com',
      password: 'Password123!',
      role: 'ADMIN',
    });

    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe('ADMIN');
  });

  it('demonstrates Flaw 2: flawed /me accepts unsigned alg:none JWT', async () => {
    const app = express();
    app.use('/flawed', createFlawedAuthRouter());

    const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(JSON.stringify({ sub: '1', role: 'ADMIN' })).toString('base64url');
    const forged = `${header}.${payload}.`;

    const res = await request(app)
      .get('/flawed/me')
      .set('Authorization', `Bearer ${forged}`);

    expect(res.status).toBe(200);
    expect(res.body.user.role).toBe('ADMIN');
  });

  it('demonstrates Flaw 3: flawed /refresh allows indefinite token replay without rotation', async () => {
    const app = express();
    app.use(express.json());
    app.use('/flawed', createFlawedAuthRouter());

    const refreshToken = jwt.sign({ sub: '1', role: 'USER' }, 'dev-secret', { expiresIn: '7d' });

    const first = await request(app).post('/flawed/refresh').send({ refreshToken });
    const second = await request(app).post('/flawed/refresh').send({ refreshToken });

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
  });
});
