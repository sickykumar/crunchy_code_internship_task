import { randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import {
  ConflictError,
  LockedError,
  NotFoundError,
  UnauthorizedError,
} from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';
import { authRepository as defaultRepo } from './auth.repository.js';

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000;
// Pre-computed dummy hash so missing-user logins still execute bcrypt.compare
const DUMMY_PASSWORD_HASH =
  '$2b$10$CwTycUXWue0Thq9StjUM0uJ8h7l6fZ8v8jK5pX2nY7zQ4rT9vK6aW';

export class AuthService {
  constructor(repository = defaultRepo, configProvider) {
    this.repository = repository;
    this.configProvider = configProvider;
  }

  getAuthConfig() {
    if (this.configProvider) {
      return this.configProvider();
    }
    return {
      JWT_ACCESS_SECRET: process.env.JWT_ACCESS_SECRET,
      JWT_REFRESH_SECRET: process.env.JWT_REFRESH_SECRET,
      JWT_ACCESS_EXPIRES_IN: process.env.JWT_ACCESS_EXPIRES_IN ?? '15m',
      JWT_REFRESH_EXPIRES_IN: process.env.JWT_REFRESH_EXPIRES_IN ?? '7d',
      BCRYPT_ROUNDS: Number(process.env.BCRYPT_ROUNDS ?? 12),
    };
  }

  issueTokens(user, familyId = randomUUID()) {
    const cfg = this.getAuthConfig();
    const accessJti = randomUUID();
    const refreshJti = randomUUID();

    const accessToken = jwt.sign(
      { sub: user.id, role: user.role, jti: accessJti, type: 'access' },
      cfg.JWT_ACCESS_SECRET,
      { algorithm: 'HS256', expiresIn: cfg.JWT_ACCESS_EXPIRES_IN },
    );

    const refreshToken = jwt.sign(
      { sub: user.id, jti: refreshJti, familyId, type: 'refresh' },
      cfg.JWT_REFRESH_SECRET,
      { algorithm: 'HS256', expiresIn: cfg.JWT_REFRESH_EXPIRES_IN },
    );

    const decodedRefresh = jwt.decode(refreshToken);
    const expiresAt = new Date(decodedRefresh.exp * 1000);

    return {
      accessToken,
      refreshToken,
      refreshMeta: { jti: refreshJti, familyId, userId: user.id, expiresAt },
    };
  }

  async register({ name, email, password }) {
    const existing = await this.repository.findUserByEmailWithPassword(email);
    if (existing) {
      throw new ConflictError('An account with this email already exists');
    }

    const cfg = this.getAuthConfig();
    const passwordHash = await bcrypt.hash(password, cfg.BCRYPT_ROUNDS);
    const user = await this.repository.createUser({ name, email, passwordHash });

    const { accessToken, refreshToken, refreshMeta } = this.issueTokens(user);
    await this.repository.saveRefreshToken(refreshMeta);

    logger.info({ msg: 'auth.registered', userId: user.id, role: user.role });
    return { user, accessToken, refreshToken };
  }

  async login({ email, password }) {
    const userDoc = await this.repository.findUserByEmailWithPassword(email);

    if (!userDoc) {
      await bcrypt.compare(password, DUMMY_PASSWORD_HASH);
      throw new UnauthorizedError('Invalid email or password');
    }

    if (userDoc.lockUntil && userDoc.lockUntil > new Date()) {
      logger.warn({ msg: 'auth.login_blocked_locked', userId: String(userDoc._id) });
      throw new LockedError();
    }

    const passwordMatches = await bcrypt.compare(password, userDoc.passwordHash);
    if (!passwordMatches) {
      const nextAttempts = (userDoc.failedLoginAttempts ?? 0) + 1;
      const lockUntil =
        nextAttempts >= MAX_FAILED_ATTEMPTS
          ? new Date(Date.now() + LOCK_DURATION_MS)
          : null;

      await this.repository.recordFailedLogin(
        String(userDoc._id),
        nextAttempts,
        lockUntil,
      );

      logger.warn({
        msg: 'auth.login_failed',
        userId: String(userDoc._id),
        attempts: nextAttempts,
        locked: Boolean(lockUntil),
      });

      if (lockUntil) {
        throw new LockedError();
      }
      throw new UnauthorizedError('Invalid email or password');
    }

    if (userDoc.failedLoginAttempts > 0 || userDoc.lockUntil) {
      await this.repository.resetFailedLogins(String(userDoc._id));
    }

    const user = userDoc.toJSON();
    const { accessToken, refreshToken, refreshMeta } = this.issueTokens(user);
    await this.repository.saveRefreshToken(refreshMeta);

    logger.info({ msg: 'auth.logged_in', userId: user.id });
    return { user, accessToken, refreshToken };
  }

  async refresh(rawRefreshToken) {
    if (!rawRefreshToken) {
      throw new UnauthorizedError('Refresh token is required');
    }

    const cfg = this.getAuthConfig();
    let payload;
    try {
      payload = jwt.verify(rawRefreshToken, cfg.JWT_REFRESH_SECRET, {
        algorithms: ['HS256'],
      });
    } catch {
      throw new UnauthorizedError('Invalid or expired refresh token');
    }

    if (payload.type !== 'refresh' || !payload.jti || !payload.familyId || !payload.sub) {
      throw new UnauthorizedError('Invalid refresh token payload');
    }

    const stored = await this.repository.findRefreshTokenByJti(payload.jti);
    if (!stored || stored.revoked) {
      // Reuse or unknown token in a family: revoke entire family immediately
      await this.repository.revokeTokenFamily(payload.familyId);
      logger.warn({
        msg: 'auth.refresh_reuse_detected',
        userId: payload.sub,
        familyId: payload.familyId,
      });
      throw new UnauthorizedError('Refresh token has been revoked');
    }

    const user = await this.repository.findUserById(payload.sub);
    if (!user) {
      await this.repository.revokeTokenFamily(payload.familyId);
      throw new UnauthorizedError('User no longer exists');
    }

    const { accessToken, refreshToken, refreshMeta } = this.issueTokens(
      user,
      payload.familyId,
    );
    await this.repository.rotateRefreshToken(payload.jti, refreshMeta);

    logger.info({ msg: 'auth.token_rotated', userId: user.id, familyId: payload.familyId });
    return { user, accessToken, refreshToken };
  }

  async logout({ rawRefreshToken, accessTokenPayload }) {
    const cfg = this.getAuthConfig();

    if (rawRefreshToken) {
      try {
        const payload = jwt.verify(rawRefreshToken, cfg.JWT_REFRESH_SECRET, {
          algorithms: ['HS256'],
          ignoreExpiration: true,
        });
        if (payload.familyId) {
          await this.repository.revokeTokenFamily(payload.familyId);
        }
      } catch {
        // Ignore invalid refresh cookie on logout
      }
    }

    if (accessTokenPayload?.jti && accessTokenPayload?.exp) {
      await this.repository.blacklistAccessToken({
        jti: accessTokenPayload.jti,
        expiresAt: new Date(accessTokenPayload.exp * 1000),
      });
    }

    logger.info({
      msg: 'auth.logged_out',
      userId: accessTokenPayload?.sub ?? accessTokenPayload?.id,
    });
  }

  async verifyAccessToken(token) {
    const cfg = this.getAuthConfig();
    let payload;
    try {
      payload = jwt.verify(token, cfg.JWT_ACCESS_SECRET, {
        algorithms: ['HS256'],
      });
    } catch {
      throw new UnauthorizedError('Invalid or expired access token');
    }

    if (payload.type !== 'access' || !payload.jti || !payload.sub || !payload.role) {
      throw new UnauthorizedError('Invalid access token payload');
    }

    const blacklisted = await this.repository.isAccessTokenBlacklisted(payload.jti);
    if (blacklisted) {
      throw new UnauthorizedError('Access token has been invalidated');
    }

    return {
      id: payload.sub,
      role: payload.role,
      jti: payload.jti,
      exp: payload.exp,
    };
  }

  async getMe(userId) {
    const user = await this.repository.findUserById(userId);
    if (!user) {
      throw new NotFoundError('User not found');
    }
    return user;
  }

  async listUsers() {
    return this.repository.listUsers();
  }

  async updateUserRole(userId, role) {
    const user = await this.repository.updateUserRole(userId, role);
    if (!user) {
      throw new NotFoundError(`User with id '${userId}' was not found`);
    }
    logger.info({ msg: 'admin.user_role_updated', targetUserId: userId, role });
    return user;
  }
}

export const authService = new AuthService();
