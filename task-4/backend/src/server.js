import 'dotenv/config';
import { createApp } from './app.js';
import { ConfigValidationError, getConfig } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './lib/db.js';
import { logger } from './lib/logger.js';

async function bootstrap() {
  let config;
  try {
    config = getConfig();
  } catch (err) {
    if (err instanceof ConfigValidationError) {
      logger.fatal({
        msg: 'server.boot_aborted',
        reason: 'config_validation_failed',
        issues: err.issues,
      });
    } else {
      logger.fatal({ msg: 'server.boot_aborted', err });
    }
    process.exit(1);
  }

  try {
    await connectDatabase(config.MONGODB_URI);
    logger.info({ msg: 'database.connected' });
  } catch (err) {
    logger.fatal({
      msg: 'server.boot_aborted',
      reason: 'database_connection_failed',
      err: err instanceof Error ? err.message : err,
    });
    process.exit(1);
  }

  const app = createApp({ corsOrigin: config.CORS_ORIGIN });

  const server = app.listen(config.PORT, () => {
    logger.info({
      msg: 'server.listening',
      port: config.PORT,
      env: config.NODE_ENV,
    });
  });

  const shutdown = async (signal) => {
    logger.info({ msg: 'server.shutdown_started', signal });
    server.close(async () => {
      await disconnectDatabase();
      logger.info({ msg: 'server.shutdown_completed' });
      process.exit(0);
    });
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

bootstrap();
