import express from 'express';
import jwt from 'jsonwebtoken';

/**
 * Deliberately flawed auth router for Task 2 comparative security audit.
 * DO NOT mount in production.
 */
export function createFlawedAuthRouter() {
  const router = express.Router();
  const users = new Map();
  const SECRET = 'dev-secret';

  // Flaw 1: Accepts `role` directly from request body (mass assignment / privilege escalation)
  router.post('/register', (req, res) => {
    const { email, password, role = 'USER' } = req.body;
    const user = { id: String(users.size + 1), email, password, role };
    users.set(email, user);
    const token = jwt.sign({ sub: user.id, role: user.role }, SECRET, { expiresIn: '7d' });
    res.status(201).json({ user, token });
  });

  // Flaw 2: Uses jwt.decode instead of jwt.verify (accepts tampered / alg:none tokens)
  router.get('/me', (req, res) => {
    const token = (req.headers.authorization || '').replace('Bearer ', '');
    const payload = jwt.decode(token);
    if (!payload) return res.status(401).json({ error: 'Unauthorized' });
    return res.json({ user: payload });
  });

  // Flaw 3: Stateless refresh without rotation or revocation check (reusable indefinitely)
  router.post('/refresh', (req, res) => {
    const { refreshToken } = req.body;
    try {
      const payload = jwt.verify(refreshToken, SECRET);
      const accessToken = jwt.sign({ sub: payload.sub, role: payload.role }, SECRET, {
        expiresIn: '15m',
      });
      return res.json({ accessToken });
    } catch {
      return res.status(401).json({ error: 'Invalid refresh token' });
    }
  });

  return router;
}
