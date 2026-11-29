import { describe, expect, it } from 'vitest';
import { ConfigValidationError, parseEnv } from '../src/config/env.js';

const validEnv = {
  MONGODB_URI: 'mongodb://localhost:27017/taskflow_db',
  JWT_ACCESS_SECRET: 'a-very-secure-access-secret-at-least-32-chars',
  JWT_REFRESH_SECRET: 'a-different-refresh-secret-at-least-32-chars',
  STRIPE_SECRET_KEY: 'sk_test_mock_key_for_unit_tests',
  STRIPE_WEBHOOK_SECRET: 'whsec_mock_secret_for_unit_tests',
};

describe('parseEnv (boot config validation)', () => {
  it('parses valid test-mode environment variables', () => {
    const config = parseEnv(validEnv);
    expect(config.STRIPE_SECRET_KEY).toBe(validEnv.STRIPE_SECRET_KEY);
    expect(config.STRIPE_WEBHOOK_SECRET).toBe(validEnv.STRIPE_WEBHOOK_SECRET);
  });

  it('refuses to boot when a live Stripe key (sk_live_*) is provided', () => {
    expect(() =>
      parseEnv({
        ...validEnv,
        STRIPE_SECRET_KEY: 'sk_live_not_allowed',
      }),
    ).toThrow(ConfigValidationError);
  });

  it('refuses to boot when STRIPE_WEBHOOK_SECRET is missing', () => {
    const { STRIPE_WEBHOOK_SECRET: _removed, ...rest } = validEnv;
    expect(() => parseEnv(rest)).toThrow(ConfigValidationError);
  });
});
