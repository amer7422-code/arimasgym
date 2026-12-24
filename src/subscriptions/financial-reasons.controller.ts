import { Controller, Get } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { type FinancialReasons, readFinancialReasons } from './financial-reasons';

// SUB-REASONS-01: the ready-made reasons for financial changes (subscription settings, section 10).
// Any signed-in staff member reads the lists, since every money form offers them.
@Controller('financial-reasons')
export class FinancialReasonsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  get(): Promise<FinancialReasons> {
    return readFinancialReasons(this.prisma);
  }
}
