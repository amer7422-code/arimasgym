import { Controller, Get } from '@nestjs/common';
import { CurrentStaff } from '../auth/decorators';
import { branchFilter, type StaffContext } from '../auth/staff-scope';
import { PrismaService } from '../prisma/prisma.service';

// Read-only for now; creating and editing branches comes with the
// branches-and-staff module. Each staff member sees only their branches.
@Controller('branches')
export class BranchesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  list(@CurrentStaff() staff: StaffContext) {
    return this.prisma.branch.findMany({
      where: { ...branchFilter(staff, 'id'), isActive: true },
      select: { id: true, code: true, name: true, timezone: true, currency: true },
      orderBy: { code: 'asc' },
    });
  }
}
