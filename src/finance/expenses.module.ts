import { Module } from '@nestjs/common';
import { FinanceModule } from '../domain.modules';
import { ExpensesController } from './expenses.controller';
import { ExpensesService } from './expenses.service';

// EXP-01: expenses. Money is written only through FinanceModule (LedgerService).
@Module({
  imports: [FinanceModule],
  controllers: [ExpensesController],
  providers: [ExpensesService],
})
export class ExpensesModule {}
