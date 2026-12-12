import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { EnvModule } from '../config/env.module';
import { PrismaModule } from '../prisma/prisma.module';
import { OutboxModule } from './outbox.module';
import { OUTBOX_CONSUMERS, OutboxConsumerRegistry } from './outbox-consumer.registry';
import { OutboxDispatcher } from './outbox-dispatcher.service';

@Module({
  imports: [EnvModule, PrismaModule, AuditModule, OutboxModule],
  providers: [
    { provide: OUTBOX_CONSUMERS, useValue: [] },
    OutboxConsumerRegistry,
    OutboxDispatcher,
  ],
})
export class OutboxWorkerModule {}
