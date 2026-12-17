import { Module } from '@nestjs/common';
import { EmployeesController, EmploymentPeriodsController, EmploymentPlacementsController } from './employees.controller';
import { EmployeesService } from './employees.service';

@Module({
  controllers: [EmployeesController, EmploymentPeriodsController, EmploymentPlacementsController],
  providers: [EmployeesService],
  exports: [EmployeesService],
})
export class EmployeesModule {}
