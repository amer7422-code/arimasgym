import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { PrismaModule } from '../prisma/prisma.module';
import { OutboxDeadLettersController } from './outbox.controller';
import { OutboxWorkersController } from './outbox-workers.controller';
import { OutboxDispatcher } from './outbox.dispatcher';
import { OutboxHandlerRegistry } from './outbox-handler.registry';
import { WorkerHeartbeatService } from './worker-heartbeat.service';

@Module({
  imports: [AuditModule, PrismaModule],
  controllers: [OutboxDeadLettersController, OutboxWorkersController],
  providers: [OutboxHandlerRegistry, OutboxDispatcher, WorkerHeartbeatService],
  exports: [OutboxHandlerRegistry, OutboxDispatcher, WorkerHeartbeatService],
})
export class OutboxModule {}
