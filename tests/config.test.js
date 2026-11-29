import { describe, expect, it } from 'vitest';
import { ConfigValidationError, parseEnv } from '../src/config/env.js';

describe('parseEnv (boot config validation)', () => {
  it('parses valid environment variables and applies defaults', () => {
    const config = parseEnv({
      MONGODB_URI: 'mongodb://localhost:27017/crunchycode_tasks',
    });

    expect(config).toEqual({
      NODE_ENV: 'development',
      PORT: 3000,
      MONGODB_URI: 'mongodb://localhost:27017/crunchycode_tasks',
      LOG_LEVEL: 'info',
      CORS_ORIGIN: '*',
    });
  });

  it('refuses to boot when MONGODB_URI is missing', () => {
    expect(() => parseEnv({})).toThrow(ConfigValidationError);
  });

  it('refuses to boot when MONGODB_URI is not a MongoDB URI', () => {
    expect(() =>
      parseEnv({ MONGODB_URI: 'postgresql://localhost:5432/db' }),
    ).toThrow(ConfigValidationError);
  });

  it('refuses to boot when PORT is out of range', () => {
    expect(() =>
      parseEnv({
        MONGODB_URI: 'mongodb://localhost:27017/crunchycode_tasks',
        PORT: '99999',
      }),
    ).toThrow(ConfigValidationError);
  });
});
