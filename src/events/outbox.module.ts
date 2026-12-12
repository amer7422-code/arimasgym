import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { PrismaModule } from '../prisma/prisma.module';
import { OutboxDeadLettersController } from './outbox.controller';
import { OutboxDispatcher } from './outbox.dispatcher';
import { OutboxHandlerRegistry } from './outbox-handler.registry';

@Module({
  imports: [AuditModule, PrismaModule],
  controllers: [OutboxDeadLettersController],
  providers: [OutboxHandlerRegistry, OutboxDispatcher],
  exports: [OutboxHandlerRegistry, OutboxDispatcher],
})
export class OutboxModule {}
