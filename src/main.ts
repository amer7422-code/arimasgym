import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { parseEnv } from './config/env';

async function bootstrap(): Promise<void> {
  const logger = new Logger('Bootstrap');
  const parsed = parseEnv(process.env);
  if (!parsed.ok) {
    for (const error of parsed.errors) logger.error(error);
    process.exit(1);
  }
  const { env } = parsed;

  const app = await NestFactory.create(AppModule);
  app.enableCors({ origin: env.corsOrigins, credentials: false });
  app.enableShutdownHooks();

  if (!env.databaseConfigured) logger.warn('DATABASE_URL is not set; /health/ready will report the database as down');

  await app.listen(env.port, '0.0.0.0');
  logger.log(`Listening on port ${env.port} (${env.nodeEnv})`);
}

void bootstrap();
