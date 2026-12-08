import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { OutboxConsumerRegistry } from './outbox-consumer.registry';
import { OutboxWorkerModule } from './outbox-worker.module';

async function bootstrap(): Promise<void> {
  const logger = new Logger('OutboxWorkerBootstrap');
  if (process.env.OUTBOX_WORKER_ENABLED !== 'true') {
    logger.error('Refusing to start: set OUTBOX_WORKER_ENABLED=true only after registering and reviewing production consumers');
    process.exitCode = 1;
    return;
  }

  const app = await NestFactory.createApplicationContext(OutboxWorkerModule, { bufferLogs: true });
  const registry = app.get(OutboxConsumerRegistry);
  if (registry.eventTypes().length === 0) {
    await app.close();
    throw new Error('No outbox consumers are registered; refusing to run an idle worker process');
  }
  app.enableShutdownHooks();
  logger.log('Outbox worker process initialized with ' + registry.eventTypes().length + ' event type(s)');
}

void bootstrap().catch((error: unknown) => {
  const logger = new Logger('OutboxWorkerBootstrap');
  logger.error('Outbox worker failed to initialize; error=' + (error instanceof Error ? error.message : 'UnknownError'));
  process.exitCode = 1;
});
