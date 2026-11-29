import { describe, expect, it } from 'vitest';
import { ConfigValidationError, parseEnv } from '../src/config/env.js';

const validSecrets = {
  MONGODB_URI: 'mongodb://localhost:27017/taskflow_db',
  JWT_ACCESS_SECRET: 'a-very-secure-access-secret-at-least-32-chars',
  JWT_REFRESH_SECRET: 'a-different-refresh-secret-at-least-32-chars',
};

describe('parseEnv (boot config validation)', () => {
  it('parses valid environment variables and applies defaults', () => {
    const config = parseEnv(validSecrets);

    expect(config).toEqual({
      NODE_ENV: 'development',
      PORT: 3000,
      MONGODB_URI: validSecrets.MONGODB_URI,
      LOG_LEVEL: 'info',
      CORS_ORIGIN: 'http://localhost:3000',
      JWT_ACCESS_SECRET: validSecrets.JWT_ACCESS_SECRET,
      JWT_REFRESH_SECRET: validSecrets.JWT_REFRESH_SECRET,
      JWT_ACCESS_EXPIRES_IN: '15m',
      JWT_REFRESH_EXPIRES_IN: '7d',
      BCRYPT_ROUNDS: 12,
    });
  });

  it('refuses to boot when JWT secrets are missing or too short', () => {
    expect(() =>
      parseEnv({
        MONGODB_URI: validSecrets.MONGODB_URI,
        JWT_ACCESS_SECRET: 'short',
        JWT_REFRESH_SECRET: 'short',
      }),
    ).toThrow(ConfigValidationError);
  });

  it('refuses to boot when access and refresh secrets are identical', () => {
    expect(() =>
      parseEnv({
        MONGODB_URI: validSecrets.MONGODB_URI,
        JWT_ACCESS_SECRET: validSecrets.JWT_ACCESS_SECRET,
        JWT_REFRESH_SECRET: validSecrets.JWT_ACCESS_SECRET,
      }),
    ).toThrow(ConfigValidationError);
  });

  it('refuses to boot when MONGODB_URI is missing', () => {
    expect(() =>
      parseEnv({
        JWT_ACCESS_SECRET: validSecrets.JWT_ACCESS_SECRET,
        JWT_REFRESH_SECRET: validSecrets.JWT_REFRESH_SECRET,
      }),
    ).toThrow(ConfigValidationError);
  });
});
