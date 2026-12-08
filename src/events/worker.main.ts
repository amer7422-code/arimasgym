import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { OutboxWorkerModule } from './outbox-worker.module';

async function bootstrap(): Promise<void> {
  const logger = new Logger('OutboxWorkerBootstrap');
  if (process.env.OUTBOX_WORKER_ENABLED !== 'true') {
    logger.error('Refusing to start: set OUTBOX_WORKER_ENABLED=true only after registering and reviewing production consumers');
    process.exitCode = 1;
    return;
  }

  const app = await NestFactory.createApplicationContext(OutboxWorkerModule, { bufferLogs: true });
  app.enableShutdownHooks();
  logger.log('Outbox worker process initialized; registered consumers determine which event types can be claimed');
}

void bootstrap().catch((error: unknown) => {
  const logger = new Logger('OutboxWorkerBootstrap');
  logger.error('Outbox worker failed to initialize; error=' + (error instanceof Error ? error.name : 'UnknownError'));
  process.exitCode = 1;
});
