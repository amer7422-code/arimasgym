import { MS_PATTERN, UUID_PATTERN, type NotificationCard, type NotificationSource } from './types';

// HR-SCREENS-06: contract versions submitted and waiting for approval. Contracts are the organization's, so only
// organization-wide holders of hr.contracts.approve see these. One card per version, keyed by its submission time,
// and it opens that employee's file, where the contract tab approves it. Nobody approves their own contract; the
// card does not tell who may, the file does.
export const contractsSource: NotificationSource = {
  id: 'contracts.approval_pending',
  receiveKind: 'contracts',
  screen: 'hr.contracts.approve',
  organizationWide: true,
  keyPattern: `contracts\\.approval_pending:${UUID_PATTERN}:${MS_PATTERN}`,
  async collect({ prisma, truncation }) {
    const limit = 50;
    const rows = await prisma.employeeContractVersion.findMany({
      where: { status: 'UNDER_REVIEW', submittedAt: { not: null } },
      select: { id: true, submittedAt: true, contract: { select: { employeeProfile: { select: { id: true, fullName: true } } } } },
      orderBy: { submittedAt: 'asc' },
      take: limit + 1,
    });
    if (rows.length > limit) truncation.value = true;
    const items: NotificationCard[] = [];
    for (const row of rows.slice(0, limit)) {
      if (!row.submittedAt) continue;
      items.push({
        key: `contracts.approval_pending:${row.id}:${row.submittedAt.getTime()}`, kind: 'contracts.approval_pending', category: 'team',
        branchId: null, branchName: null, at: row.submittedAt.toISOString(),
        staffName: row.contract.employeeProfile.fullName, employeeProfileId: row.contract.employeeProfile.id,
      });
    }
    return items;
  },
};
