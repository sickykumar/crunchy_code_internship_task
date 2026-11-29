import rateLimit from 'express-rate-limit';

export function createAuthRateLimiter({
  windowMs = 15 * 60 * 1000,
  max = 15,
} = {}) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    handler(req, res) {
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many authentication attempts, please try again later',
          requestId: req.requestId ?? 'unknown',
        },
      });
    },
  });
}
