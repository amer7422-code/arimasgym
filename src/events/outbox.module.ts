import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { PrismaModule } from '../prisma/prisma.module';
import { OutboxDeadLettersController } from './outbox.controller';

@Module({
  imports: [AuditModule, PrismaModule],
  controllers: [OutboxDeadLettersController],
})
export class OutboxModule {}
