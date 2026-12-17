import { Module } from '@nestjs/common';
import { LeaveTypesController, LeavesController } from './leaves.controller';
import { LeavesService } from './leaves.service';

// HR-LEAVES-04: leave types, requests and yearly balances.
@Module({
  controllers: [LeaveTypesController, LeavesController],
  providers: [LeavesService],
  exports: [LeavesService],
})
export class LeavesModule {}
