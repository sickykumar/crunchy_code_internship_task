import { ForbiddenError, UnauthorizedError } from '../lib/errors.js';
import { authService as defaultAuthService } from '../modules/auth/auth.service.js';

export function createAuthenticate(authService = defaultAuthService) {
  return async (req, _res, next) => {
    try {
      const header = req.header('authorization');
      if (!header || !header.startsWith('Bearer ')) {
        throw new UnauthorizedError('Missing or invalid Authorization header');
      }

      const token = header.slice('Bearer '.length).trim();
      if (!token) {
        throw new UnauthorizedError('Missing Bearer token');
      }

      req.user = await authService.verifyAccessToken(token);
      next();
    } catch (err) {
      next(err);
    }
  };
}

export function authorize(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      next(new UnauthorizedError('Authentication required'));
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      next(new ForbiddenError('Insufficient permissions for this resource'));
      return;
    }

    next();
  };
}
