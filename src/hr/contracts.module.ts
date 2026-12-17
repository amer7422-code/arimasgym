import { Module } from '@nestjs/common';
import { EmployeeContractsController } from './contracts.controller';
import { EmployeeContractsService } from './contracts.service';

@Module({
  controllers: [EmployeeContractsController],
  providers: [EmployeeContractsService],
  exports: [EmployeeContractsService],
})
export class EmployeeContractsModule {}
