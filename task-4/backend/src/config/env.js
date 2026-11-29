import { z } from 'zod';

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    MONGODB_URI: z
      .string({ required_error: 'MONGODB_URI is required' })
      .min(1, 'MONGODB_URI cannot be empty')
      .refine(
        (val) => val.startsWith('mongodb://') || val.startsWith('mongodb+srv://'),
        'MONGODB_URI must be a valid MongoDB connection string',
      ),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    CORS_ORIGIN: z.string().min(1).default('http://localhost:3000'),
    APP_BASE_URL: z.string().url().default('http://localhost:3000'),
    JWT_ACCESS_SECRET: z
      .string({ required_error: 'JWT_ACCESS_SECRET is required' })
      .min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
    JWT_REFRESH_SECRET: z
      .string({ required_error: 'JWT_REFRESH_SECRET is required' })
      .min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
    JWT_ACCESS_EXPIRES_IN: z.string().min(1).default('15m'),
    JWT_REFRESH_EXPIRES_IN: z.string().min(1).default('7d'),
    BCRYPT_ROUNDS: z.coerce.number().int().min(10).max(14).default(12),
    STRIPE_SECRET_KEY: z
      .string({ required_error: 'STRIPE_SECRET_KEY is required' })
      .refine(
        (val) => !val.startsWith('sk_live_'),
        'Live Stripe keys (sk_live_*) are not allowed; use test mode (sk_test_*)',
      )
      .refine(
        (val) => val.startsWith('sk_test_'),
        'STRIPE_SECRET_KEY must be a Stripe test key (sk_test_*)',
      ),
    STRIPE_WEBHOOK_SECRET: z
      .string({ required_error: 'STRIPE_WEBHOOK_SECRET is required' })
      .refine(
        (val) => val.startsWith('whsec_'),
        'STRIPE_WEBHOOK_SECRET must start with whsec_',
      ),
  })
  .refine((data) => data.JWT_ACCESS_SECRET !== data.JWT_REFRESH_SECRET, {
    path: ['JWT_REFRESH_SECRET'],
    message: 'JWT_REFRESH_SECRET must be different from JWT_ACCESS_SECRET',
  });

export class ConfigValidationError extends Error {
  constructor(issues) {
    const summary = issues.map((i) => `${i.path}: ${i.message}`).join('; ');
    super(`Invalid environment configuration: ${summary}`);
    this.name = 'ConfigValidationError';
    this.issues = issues;
  }
}

export function parseEnv(rawEnv) {
  const result = envSchema.safeParse(rawEnv);
  if (!result.success) {
    const issues = result.error.issues.map((issue) => ({
      path: issue.path.join('.') || 'env',
      message: issue.message,
    }));
    throw new ConfigValidationError(issues);
  }
  return result.data;
}

let cachedConfig = null;

export function getConfig() {
  if (!cachedConfig) {
    cachedConfig = parseEnv(process.env);
  }
  return cachedConfig;
}
