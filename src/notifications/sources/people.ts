import { fromDbDate, todayIn, toDbDate } from "../../common/dates";
import { documentAttention } from "../../hr/people/people.rules";
import { employeesAt } from "../../hr/shifts.service";
import {
  DAY_PATTERN,
  MS_PATTERN,
  UUID_PATTERN,
  type NotificationCard,
  type NotificationSource,
} from "./types";

// HR-PEOPLE-09: what the HR page is waiting for, one card per branch and matter. Each is keyed by its newest record, so
// one more applicant, paper or report raises the card again.
export const newApplicantsSource: NotificationSource = {
  id: "people.applicants",
  receiveKind: "people",
  screen: "hr.hiring.read",
  keyPattern: `people\\.new_applicants:${UUID_PATTERN}:${MS_PATTERN}`,
  async collect({ prisma, branches }) {
    const items: NotificationCard[] = [];
    for (const branch of branches) {
      const found = await prisma.jobApplicant.aggregate({
        where: {
          stage: "NEW",
          opening: { branchId: branch.id, status: "OPEN" },
        },
        _count: { _all: true },
        _max: { createdAt: true },
      });
      const newest = found._max.createdAt;
      if (found._count._all === 0 || !newest) continue;
      items.push({
        key: `people.new_applicants:${branch.id}:${newest.getTime()}`,
        kind: "people.new_applicants",
        category: "team",
        branchId: branch.id,
        branchName: branch.name,
        at: newest.toISOString(),
        count: found._count._all,
      });
    }
    return items;
  },
};

// Papers of the branch's present staff that ran out or have 30 days left. A renewed paper silences the old one.
export const staffDocumentsSource: NotificationSource = {
  id: "people.documents",
  receiveKind: "people",
  screen: "hr.documents.read",
  keyPattern: `people\\.documents_expiring:${UUID_PATTERN}:${DAY_PATTERN}`,
  async collect({ prisma, branches, now }) {
    const items: NotificationCard[] = [];
    if (branches.length === 0) return items;
    const types = await prisma.employeeDocumentType.findMany({
      where: { isActive: true },
      select: { id: true, isRequired: true },
    });
    for (const branch of branches) {
      const today = todayIn(branch.timezone, now);
      const staff = await employeesAt(prisma, branch.id, today, today);
      const papers = await prisma.employeeDocument.findMany({
        where: {
          employeeProfileId: { in: staff.map((s) => s.employeeProfileId) },
          removedAt: null,
        },
        select: { employeeProfileId: true, typeId: true, expiresOn: true },
      });
      let count = 0;
      let outCount = 0;
      const days: string[] = [];
      for (const person of staff) {
        const own = papers
          .filter((p) => p.employeeProfileId === person.employeeProfileId)
          .map((p) => ({
            typeId: p.typeId,
            expiresOn: p.expiresOn ? fromDbDate(p.expiresOn) : null,
          }));
        const { expiring, expired } = documentAttention(own, types, today);
        count += expiring.length + expired.length;
        outCount += expired.length;
        for (const p of own)
          if (
            p.expiresOn &&
            (expiring.includes(p.typeId) || expired.includes(p.typeId))
          )
            days.push(p.expiresOn);
      }
      days.sort();
      const first = days[0];
      const last = days[days.length - 1];
      if (count === 0 || !first || !last) continue;
      items.push({
        key: `people.documents_expiring:${branch.id}:${last}`,
        kind: "people.documents_expiring",
        category: "team",
        branchId: branch.id,
        branchName: branch.name,
        at: toDbDate(first).toISOString(),
        count,
        outCount,
      });
    }
    return items;
  },
};

// Training past its last day, and training an employee says they finished that nobody has confirmed.
export const staffTrainingSource: NotificationSource = {
  id: "people.training",
  receiveKind: "people",
  screen: "hr.training.read",
  keyPattern: `people\\.training_(?:overdue:${UUID_PATTERN}:${DAY_PATTERN}|reported:${UUID_PATTERN}:${MS_PATTERN})`,
  async collect({ prisma, branches, now }) {
    const items: NotificationCard[] = [];
    for (const branch of branches) {
      const today = todayIn(branch.timezone, now);
      const [late, reported] = await Promise.all([
        prisma.trainingAssignment.aggregate({
          where: {
            branchId: branch.id,
            status: "ASSIGNED",
            reportedAt: null,
            dueOn: { lt: toDbDate(today) },
          },
          _count: { _all: true },
          _max: { dueOn: true },
        }),
        prisma.trainingAssignment.aggregate({
          where: {
            branchId: branch.id,
            status: "ASSIGNED",
            reportedAt: { not: null },
          },
          _count: { _all: true },
          _max: { reportedAt: true },
        }),
      ]);
      const here = {
        category: "team" as const,
        branchId: branch.id,
        branchName: branch.name,
      };
      if (late._max.dueOn)
        items.push({
          ...here,
          key: `people.training_overdue:${branch.id}:${fromDbDate(late._max.dueOn)}`,
          kind: "people.training_overdue",
          at: late._max.dueOn.toISOString(),
          count: late._count._all,
        });
      if (reported._max.reportedAt)
        items.push({
          ...here,
          key: `people.training_reported:${branch.id}:${reported._max.reportedAt.getTime()}`,
          kind: "people.training_reported",
          at: reported._max.reportedAt.toISOString(),
          count: reported._count._all,
        });
    }
    return items;
  },
};
