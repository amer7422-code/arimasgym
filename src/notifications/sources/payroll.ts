import { MS_PATTERN, UUID_PATTERN, type NotificationCard, type NotificationSource } from './types';

// HR-PAYROLL-05: per branch, the payroll months waiting for the next step: review after calculation, approval after
// review, and payment of approved payslips. Keyed by the step's time, so a month that moves on makes a new alert.
export const payrollSource: NotificationSource = {
  id: 'payroll',
  receiveKind: 'payroll',
  screen: 'hr.payroll.read',
  keyPattern: `payroll\\.(?:review_pending|approval_pending|payment_pending):${UUID_PATTERN}:${MS_PATTERN}`,
  async collect({ prisma, branches }) {
    const items: NotificationCard[] = [];
    if (branches.length === 0) return items;
    const periods = await prisma.payrollPeriod.findMany({
      where: { branchId: { in: branches.map((b) => b.id) }, status: { in: ['CALCULATED', 'REVIEWED', 'APPROVED'] } },
      select: { id: true, branchId: true, status: true, calculatedAt: true, reviewedAt: true, approvedAt: true, _count: { select: { slips: { where: { paidAt: null } } } } },
      orderBy: [{ year: 'asc' }, { month: 'asc' }],
    });
    for (const period of periods) {
      const branch = branches.find((b) => b.id === period.branchId);
      if (!branch) continue;
      const step = period.status === 'CALCULATED' ? 'review_pending' : period.status === 'REVIEWED' ? 'approval_pending' : 'payment_pending';
      const at = period.status === 'CALCULATED' ? period.calculatedAt : period.status === 'REVIEWED' ? period.reviewedAt : period.approvedAt;
      if (!at) continue;
      if (step === 'payment_pending' && period._count.slips === 0) continue;
      items.push({
        key: `payroll.${step}:${period.id}:${at.getTime()}`, kind: `payroll.${step}` as const, category: 'team',
        branchId: branch.id, branchName: branch.name, at: at.toISOString(),
        ...(step === 'payment_pending' ? { count: period._count.slips } : {}),
      });
    }
    return items;
  },
};
