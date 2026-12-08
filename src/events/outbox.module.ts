import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { PrismaModule } from '../prisma/prisma.module';
import { OutboxDeadLettersController } from './outbox.controller';
import { OutboxConsumerRegistry } from './outbox-consumer.registry';
import { OutboxDispatcherService } from './outbox-dispatcher.service';

@Module({
  imports: [AuditModule, PrismaModule],
  controllers: [OutboxDeadLettersController],
  providers: [OutboxConsumerRegistry, OutboxDispatcherService],
  exports: [OutboxConsumerRegistry, OutboxDispatcherService],
})
export class OutboxModule {}
