import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { addDays, todayIn, toDbDate } from '../src/common/dates';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, idem, resetDatabase, staffWithToken } from './helpers';

// HR-PAYROLL-05: monthly payroll. Calculated by one person, reviewed by another, approved by the owner after the month
// ends (posted through LedgerService), each payslip paid once; automatic deductions for absence and unpaid leave;
// frozen after approval; cash salaries from the open drawer when the settings say so.
describe('staff payroll (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const ids: Record<string, string> = {};
  const tok: Record<string, string> = {};
  const today = todayIn('Africa/Khartoum');
  const firstOfMonth = `${today.slice(0, 7)}-01`;
  const lastMonthEnd = addDays(firstOfMonth, -1);
  const year = Number(lastMonthEnd.slice(0, 4));
  const month = Number(lastMonthEnd.slice(5, 7));
  const twoAgoEnd = addDays(`${lastMonthEnd.slice(0, 7)}-01`, -1);
  const year2 = Number(twoAgoEnd.slice(0, 4));
  const month2 = Number(twoAgoEnd.slice(5, 7));
  const day = (n: number) => `${lastMonthEnd.slice(0, 7)}-${String(n).padStart(2, '0')}`;
  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({
    get: (url: string) => http().get(url).set('Authorization', `Bearer ${token}`),
    post: (url: string, body: object = {}) => http().post(url).set('Authorization', `Bearer ${token}`).send(body),
    put: (url: string, body: object = {}) => http().put(url).set('Authorization', `Bearer ${token}`).set('Idempotency-Key', idem()).send(body),
  });

  async function employ(userId: string | null, fullName: string, branchId: string): Promise<{ profile: string; period: string }> {
    const profile = await prisma.employeeProfile.create({ data: { fullName, userId }, select: { id: true } });
    const period = await prisma.employmentPeriod.create({ data: { employeeProfileId: profile.id, startsOn: toDbDate('2020-01-01') }, select: { id: true } });
    await prisma.employmentPlacement.create({
      data: { employmentPeriodId: period.id, employeeProfileId: profile.id, branchId, title: 'Coach', isPrimary: true, startsOn: toDbDate('2020-01-01') },
    });
    return { profile: profile.id, period: period.id };
  }

  async function salary(employee: { profile: string; period: string }, amount: string, currency: string, number: string): Promise<void> {
    const contract = await prisma.employeeContract.create({
      data: { employeeProfileId: employee.profile, employmentPeriodId: employee.period, contractNumber: number, contractType: 'EMPLOYMENT', status: 'ACTIVE', createdById: ids.ownerUser },
    });
    await prisma.employeeContractVersion.create({
      data: {
        contractId: contract.id, version: 1, startsOn: toDbDate('2020-01-01'), employmentType: 'FULL_TIME', compensationType: 'SALARY',
        compensationAmount: amount, compensationCurrency: currency, compensationFrequency: 'MONTHLY', status: 'APPROVED',
        createdById: ids.ownerUser, submittedById: ids.ownerUser, submittedAt: new Date(), approvedById: ids.ownerUser, approvedAt: new Date(),
      },
    });
  }

  async function grant(role: 'BRANCH_MANAGER' | 'ACCOUNTANT', permissions: string[]): Promise<void> {
    for (const permission of permissions) {
      await prisma.rolePermissionSetting.create({ data: { role, branchId: null, permission, granted: true, updatedById: ids.ownerUser } });
    }
  }

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    const owner = await staffWithToken(app, prisma, '+249900007201', [{ role: 'OWNER' }]);
    tok.owner = owner.token;
    ids.ownerUser = owner.userId;
    ids.b1 = (await as(tok.owner).post('/branches', { code: 'PY1', name: 'Payroll 1' }).expect(201)).body.id;
    ids.b2 = (await as(tok.owner).post('/branches', { code: 'PY2', name: 'Payroll 2' }).expect(201)).body.id;
    tok.manager = (await staffWithToken(app, prisma, '+249900007202', [{ role: 'BRANCH_MANAGER', branchId: ids.b1 }])).token;
    tok.accountant = (await staffWithToken(app, prisma, '+249900007203', [{ role: 'ACCOUNTANT', branchId: ids.b1 }])).token;
    tok.managerB = (await staffWithToken(app, prisma, '+249900007205', [{ role: 'BRANCH_MANAGER', branchId: ids.b2 }])).token;
    const accountantB = await staffWithToken(app, prisma, '+249900007206', [{ role: 'ACCOUNTANT', branchId: ids.b2 }]);
    tok.accountantB = accountantB.token;
    ids.accountantBUserId = accountantB.userId;
    tok.accountantReviewerB = (await staffWithToken(app, prisma, '+249900007207', [{ role: 'ACCOUNTANT', branchId: ids.b2 }])).token;
    const coach = await staffWithToken(app, prisma, '+249900007204', [{ role: 'TRAINER', branchId: ids.b1 }]);
    tok.coach = coach.token;
    const coachEmployee = await employ(coach.userId, 'Coach Paid', ids.b1);
    ids.coach = coachEmployee.profile;
    await salary(coachEmployee, '3000.00', 'SDG', 'PAY-TEST-001');
    ids.foreign = (await employ(null, 'Coach Dollar', ids.b1)).profile;
    await salary({ profile: ids.foreign, period: (await prisma.employmentPeriod.findFirstOrThrow({ where: { employeeProfileId: ids.foreign } })).id }, '100.00', 'USD', 'PAY-TEST-002');
    ids.unsalaried = (await employ(null, 'Coach Without Salary', ids.b1)).profile;

    // One missed shift and two days of approved unpaid leave last month.
    await prisma.employeeShift.create({
      data: {
        employeeProfileId: ids.coach, branchId: ids.b1, workDate: toDbDate(day(10)), name: 'Morning', color: '#6366f1',
        startsAt: new Date(`${day(10)}T06:00:00.000Z`), endsAt: new Date(`${day(10)}T12:00:00.000Z`),
      },
    });
    const unpaid = await prisma.leaveType.create({ data: { name: 'Unpaid (test)', color: '#64748b', paid: false } });
    await prisma.leaveRequest.create({
      data: {
        employeeProfileId: ids.coach, branchId: ids.b1, leaveTypeId: unpaid.id, startsOn: toDbDate(day(15)), endsOn: toDbDate(day(16)), days: 2, paid: false,
        reason: 'Personal', status: 'APPROVED', requestedById: coach.userId, decidedById: ids.ownerUser, decidedAt: new Date(),
      },
    });
    await grant('BRANCH_MANAGER', ['hr.payroll.read', 'hr.payroll.calculate']);
    await grant('ACCOUNTANT', ['hr.payroll.read', 'hr.payroll.review', 'hr.payroll.disburse']);
  });

  afterAll(async () => {
    await app.close();
  });

  it('adds seven permissions and two ledger accounts, with nothing outside the owner by default', async () => {
    const codes = await prisma.$queryRaw<{ code: string; level: string }[]>`
      SELECT code, level::text AS level FROM permission_catalog WHERE code LIKE 'hr.payroll.%' OR code = 'notify.payroll' ORDER BY code`;
    expect(codes).toEqual([
      { code: 'hr.payroll.approve', level: 'ORG' },
      { code: 'hr.payroll.calculate', level: 'BRANCH' },
      { code: 'hr.payroll.disburse', level: 'BRANCH' },
      { code: 'hr.payroll.manage', level: 'ORG' },
      { code: 'hr.payroll.read', level: 'BRANCH' },
      { code: 'hr.payroll.review', level: 'BRANCH' },
      { code: 'notify.payroll', level: 'BRANCH' },
    ]);
    const accounts = await prisma.ledgerAccount.findMany({ where: { code: { in: ['2100', '5100'] } }, orderBy: { code: 'asc' } });
    expect(accounts.map((a) => [a.code, a.type])).toEqual([['2100', 'LIABILITY'], ['5100', 'EXPENSE']]);
    const settings = (await as(tok.coach).get('/hr/payroll/settings').expect(200)).body;
    expect(settings).toMatchObject({ dayDivisor: 'THIRTY', cashSource: 'OUTSIDE_DRAWER', deductUnpaidLeave: true, deductAbsence: true, staffSeePayslips: true, referenceRequired: true, reviewerMayApprove: false });
    await as(tok.coach).get(`/hr/payroll/periods?branchId=${ids.b1}`).expect(403);
    await as(tok.manager).put('/hr/payroll/settings', { dayDivisor: 'MONTH_DAYS' }).expect(403);
  });

  it('calculates from approved monthly salaries and deducts absence and unpaid leave at the day rate', async () => {
    const res = await as(tok.manager).post('/hr/payroll/periods/calculate', { branchId: ids.b1, year, month }).expect(200);
    ids.period = res.body.id;
    expect(res.body).toMatchObject({ status: 'CALCULATED', currency: 'SDG', dayDivisor: 'THIRTY', total: '2700.00' });
    expect(res.body.slips).toHaveLength(1);
    const slip = res.body.slips[0];
    ids.slip = slip.id;
    expect(slip).toMatchObject({ employeeProfileId: ids.coach, monthlySalary: '3000.00', dayRate: '100.0000', basePay: '3000.00', deductions: '300.00', net: '2700.00', paid: false });
    expect(slip.lines.map((l: { kind: string; days: number; amount: string }) => [l.kind, l.days, l.amount]).sort()).toEqual([['ABSENCE', 1, '100.00'], ['UNPAID_LEAVE', 2, '200.00']]);
    ids.absence = slip.lines.find((l: { kind: string }) => l.kind === 'ABSENCE').id;
    const excluded = (res.body.excluded as { employeeProfileId: string; reason: string }[]).map((x) => [x.employeeProfileId, x.reason]).sort();
    expect(excluded).toEqual([[ids.foreign, 'OTHER_CURRENCY'], [ids.unsalaried, 'NO_APPROVED_SALARY']].sort());
    // A month that has not started is not calculated.
    const next = addDays(firstOfMonth, 40);
    await as(tok.manager).post('/hr/payroll/periods/calculate', { branchId: ids.b1, year: Number(next.slice(0, 4)), month: Number(next.slice(5, 7)) }).expect(400);
  });

  it('takes manual lines and removed deductions with a reason, and keeps them on a new calculation', async () => {
    await as(tok.manager).post(`/hr/payroll/periods/${ids.period}/lines`, { slipId: ids.slip, kind: 'ALLOWANCE', label: 'Transport', amount: '-10', reason: 'Wrong sign' }).expect(400);
    const added = await as(tok.manager).post(`/hr/payroll/periods/${ids.period}/lines`, { slipId: ids.slip, kind: 'ALLOWANCE', label: 'Transport', amount: '150', reason: 'Monthly transport' }).expect(200);
    expect(added.body.slips[0].net).toBe('2850.00');
    await as(tok.manager).post(`/hr/payroll/periods/${ids.period}/lines/${ids.absence}/remove`, { reason: 'x' }).expect(400);
    const waived = await as(tok.manager).post(`/hr/payroll/periods/${ids.period}/lines/${ids.absence}/remove`, { reason: 'Was at an outside event' }).expect(200);
    expect(waived.body.slips[0].net).toBe('2950.00');
    const again = await as(tok.manager).post('/hr/payroll/periods/calculate', { branchId: ids.b1, year, month }).expect(200);
    expect(again.body.id).toBe(ids.period);
    expect(again.body.slips[0]).toMatchObject({ net: '2950.00', additions: '150.00', deductions: '200.00' });
    expect(again.body.slips[0].lines.find((l: { kind: string }) => l.kind === 'ABSENCE')).toMatchObject({ waived: true, waiveReason: 'Was at an outside event' });
  });

  it('is reviewed by someone other than the calculator, then frozen for the calculator', async () => {
    const own = (await as(tok.manager).get(`/hr/payroll/periods/${ids.period}`).expect(200)).body;
    expect(own.actions).toMatchObject({ calculate: true, review: false });
    await as(tok.manager).post(`/hr/payroll/periods/${ids.period}/review`).expect(403);
    const reviewed = await as(tok.accountant).post(`/hr/payroll/periods/${ids.period}/review`).expect(200);
    expect(reviewed.body.status).toBe('REVIEWED');
    await as(tok.manager).post(`/hr/payroll/periods/${ids.period}/lines`, { slipId: ids.slip, kind: 'BONUS', label: 'Late', amount: '10', reason: 'After review' }).expect(409);
    await as(tok.manager).post('/hr/payroll/periods/calculate', { branchId: ids.b1, year, month }).expect(409);
    await as(tok.accountant).post(`/hr/payroll/periods/${ids.period}/approve`).expect(403);
  });

  it('is approved by the owner, posts debit 5100 and credit 2100, and then never changes', async () => {
    const approved = await as(tok.owner).post(`/hr/payroll/periods/${ids.period}/approve`).expect(200);
    expect(approved.body).toMatchObject({ status: 'APPROVED', total: '2950.00', unpaidCount: 1 });
    const entry = await prisma.journalEntry.findFirstOrThrow({ where: { sourceType: 'PAYROLL_ACCRUAL', sourceId: ids.period }, include: { lines: true } });
    expect(entry.currency).toBe('SDG');
    expect(entry.lines.map((l) => [l.accountCode, l.debit.toFixed(2), l.credit.toFixed(2)]).sort()).toEqual([['2100', '0.00', '2950.00'], ['5100', '2950.00', '0.00']]);
    await expect(prisma.payrollSlipLine.create({ data: { slipId: ids.slip, kind: 'BONUS', label: 'Sneaky', amount: '5', createdById: ids.ownerUser } })).rejects.toThrow();
    await expect(prisma.payrollSlip.update({ where: { id: ids.slip }, data: { net: '1.00' } })).rejects.toThrow();
    await as(tok.owner).post(`/hr/payroll/periods/${ids.period}/approve`).expect(409);
  });

  it('pays each payslip once, with a reference for a transfer, and closes the month', async () => {
    await as(tok.coach).post(`/hr/payroll/periods/${ids.period}/slips/${ids.slip}/pay`, { method: 'CASH' }).expect(403);
    await as(tok.accountant).post(`/hr/payroll/periods/${ids.period}/slips/${ids.slip}/pay`, { method: 'BANK_TRANSFER' }).expect(400);
    const paid = await as(tok.accountant).post(`/hr/payroll/periods/${ids.period}/slips/${ids.slip}/pay`, { method: 'BANK_TRANSFER', reference: 'TRX-55' }).expect(200);
    expect(paid.body.status).toBe('CLOSED');
    expect(paid.body.slips[0]).toMatchObject({ paid: true, paymentMethod: 'BANK_TRANSFER', paymentReference: 'TRX-55', fromDrawer: false });
    const entry = await prisma.journalEntry.findFirstOrThrow({ where: { sourceType: 'PAYROLL_PAYMENT', sourceId: ids.slip }, include: { lines: true } });
    expect(entry.lines.map((l) => [l.accountCode, l.debit.toFixed(2), l.credit.toFixed(2)]).sort()).toEqual([['1020', '0.00', '2950.00'], ['2100', '2950.00', '0.00']]);
    await as(tok.accountant).post(`/hr/payroll/periods/${ids.period}/slips/${ids.slip}/pay`, { method: 'CASH' }).expect(409);
  });

  it('shows the employee their own approved payslip only while the owner allows it', async () => {
    const mine = (await as(tok.coach).get(`/hr/payroll/me?year=${year}`).expect(200)).body;
    expect(mine.visible).toBe(true);
    expect(mine.slips).toHaveLength(1);
    expect(mine.slips[0]).toMatchObject({ net: '2950.00', month, paid: true });
    await as(tok.owner).put('/hr/payroll/settings', { staffSeePayslips: false }).expect(200);
    expect((await as(tok.coach).get(`/hr/payroll/me?year=${year}`).expect(200)).body).toMatchObject({ visible: false, slips: [] });
    await as(tok.owner).put('/hr/payroll/settings', { staffSeePayslips: true }).expect(200);
  });

  it('takes cash salaries out of the open drawer when the settings say so', async () => {
    await as(tok.owner).put('/hr/payroll/settings', { cashSource: 'OPEN_DRAWER' }).expect(200);
    const period = (await as(tok.manager).post('/hr/payroll/periods/calculate', { branchId: ids.b1, year: year2, month: month2 }).expect(200)).body;
    expect(period.total).toBe('3000.00');
    await as(tok.accountant).post(`/hr/payroll/periods/${period.id}/review`).expect(200);
    await as(tok.owner).post(`/hr/payroll/periods/${period.id}/approve`).expect(200);
    const slipId = period.slips[0].id;
    await as(tok.accountant).post(`/hr/payroll/periods/${period.id}/slips/${slipId}/pay`, { method: 'CASH' }).expect(409);
    const session = (await as(tok.accountant).post('/cash-sessions/open', { branchId: ids.b1, openingFloat: '5000.00' }).expect(201)).body;
    const paid = await as(tok.accountant).post(`/hr/payroll/periods/${period.id}/pay-all`, { method: 'CASH' }).expect(200);
    expect(paid.body.slips[0]).toMatchObject({ paid: true, fromDrawer: true });
    const closed = await as(tok.accountant).post(`/cash-sessions/${session.id}/close`, { countedCash: '2000.00' }).expect(200);
    expect(closed.body).toMatchObject({ expectedCash: '2000.00', difference: '0.00' });
  });
  it('[P0-A02..A06] hides foreign payroll periods, enforces org approval and blocks self-payment', async () => {
    const employee = await employ(ids.accountantBUserId, 'Accountant Own Payslip', ids.b2);
    await salary(employee, '750.00', 'SDG', 'PAY-TEST-BRANCH-001');
    // Grant only the branch-level permissions required to reach the protected payroll operations.
    // This ensures the self-payment assertion reaches PayrollService.paySlip rather than failing at the route guard.
    for (const permission of ['hr.payroll.read', 'hr.payroll.calculate'] as const) {
      await prisma.rolePermissionSetting.create({
        data: { role: 'BRANCH_MANAGER', branchId: ids.b2, permission, granted: true, updatedById: ids.ownerUser },
      });
    }
    for (const permission of ['hr.payroll.read', 'hr.payroll.review', 'hr.payroll.disburse'] as const) {
      await prisma.rolePermissionSetting.create({
        data: { role: 'ACCOUNTANT', branchId: ids.b2, permission, granted: true, updatedById: ids.ownerUser },
      });
    }
    for (const permission of ['hr.payroll.read', 'hr.payroll.disburse'] as const) {
      await prisma.rolePermissionSetting.create({
        data: { role: 'BRANCH_MANAGER', branchId: ids.b1, permission, granted: true, updatedById: ids.ownerUser },
      });
    }

    const calculated = (await as(tok.managerB).post('/hr/payroll/periods/calculate', {
      branchId: ids.b2, year: year2, month: month2,
    }).expect(200)).body;
    expect(calculated.slips).toHaveLength(1);
    const foreignPeriodId = calculated.id as string;
    const ownSlipId = calculated.slips[0].id as string;

    await as(tok.manager).get(`/hr/payroll/periods?branchId=${ids.b2}`).expect(403);
    await as(tok.manager).get(`/hr/payroll/periods/${foreignPeriodId}`).expect(404);
    await as(tok.manager).post(`/hr/payroll/periods/${foreignPeriodId}/slips/${ownSlipId}/pay`, {
      method: 'BANK_TRANSFER', reference: 'CROSS-BRANCH',
    }).expect(404);

    await as(tok.accountantReviewerB).post(`/hr/payroll/periods/${foreignPeriodId}/review`).expect(200);
    await as(tok.owner).put('/roles/ACCOUNTANT/permissions', {
      branchId: ids.b2,
      changes: [{ permission: 'hr.payroll.approve', granted: true }],
      reason: 'An organization-level approval cannot be granted to one branch',
    }).expect(422);
    await as(tok.accountantB).post(`/hr/payroll/periods/${foreignPeriodId}/approve`).expect(403);
    await as(tok.owner).post(`/hr/payroll/periods/${foreignPeriodId}/approve`).expect(200);
    const paymentsBefore = await prisma.journalEntry.count({ where: { sourceType: 'PAYROLL_PAYMENT' } });
    await as(tok.accountantB).post(`/hr/payroll/periods/${foreignPeriodId}/slips/${ownSlipId}/pay`, {
      method: 'BANK_TRANSFER', reference: 'SELF-PAY',
    }).expect(403);
    const slip = await prisma.payrollSlip.findUniqueOrThrow({ where: { id: ownSlipId }, select: { paidAt: true } });
    expect(slip.paidAt).toBeNull();
    expect(await prisma.journalEntry.count({ where: { sourceType: 'PAYROLL_PAYMENT' } })).toBe(paymentsBefore);
  });

});
