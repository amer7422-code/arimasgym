import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { assertBranch, type StaffContext } from "../../auth/staff-scope";
import { isDateString, toDbDate, todayIn } from "../../common/dates";
import { employeesAt, type PlanEmployee } from "../shifts.service";
import type { HrFileContent, PersonName } from "./people.response";
import { decodeHrFile } from "./people.rules";

// HR-PEOPLE-09: what the hiring, documents, warnings, training and announcement services share.
export type Tx = Prisma.TransactionClient;
export type Db = Pick<
  Tx,
  "user" | "branch" | "employmentPlacement" | "employeeProfile" | "hrFile"
>;

export async function staffNames(
  db: Pick<Db, "user">,
  ids: readonly (string | null)[],
): Promise<(id: string) => PersonName> {
  const wanted = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  const people =
    wanted.length === 0
      ? []
      : await db.user.findMany({
          where: { id: { in: wanted } },
          select: { id: true, fullName: true, phone: true },
        });
  const names = new Map(people.map((p) => [p.id, p.fullName ?? p.phone]));
  return (id) => ({ id, name: names.get(id) ?? null });
}

// The branch's own calendar day; a closed branch keeps its records but takes nothing new.
export async function branchToday(
  db: Pick<Db, "branch">,
  branchId: string,
  now: Date,
  write = false,
): Promise<{ today: string; name: string }> {
  const branch = await db.branch.findUnique({
    where: { id: branchId },
    select: { timezone: true, isActive: true, name: true },
  });
  if (!branch || (write && !branch.isActive))
    throw new NotFoundException("Branch not found or inactive");
  return { today: todayIn(branch.timezone, now), name: branch.name };
}

export function dayOrNull(value: string | null | undefined): Date | null {
  if (!value) return null;
  if (!isDateString(value))
    throw new BadRequestException("The date must be a calendar date");
  return toDbDate(value);
}

// The employees named must work at the branch today.
export async function assertWorksAt(
  db: Db,
  branchId: string,
  employeeProfileIds: readonly string[],
  today: string,
): Promise<void> {
  const here = new Set(
    (await employeesAt(db as Tx, branchId, today, today)).map(
      (e) => e.employeeProfileId,
    ),
  );
  if (employeeProfileIds.some((id) => !here.has(id)))
    throw new BadRequestException("The employee does not work at this branch");
}

// The people a warning or a course can be given to: everybody who works at the branch today.
export async function branchStaff(
  db: Tx,
  actor: StaffContext,
  branchId: string,
  now = new Date(),
): Promise<PlanEmployee[]> {
  assertBranch(actor, branchId);
  const { today } = await branchToday(db, branchId, now);
  return employeesAt(db, branchId, today, today);
}

// The caller's own employee file. Null for an account without one, such as an owner who is not on the staff.
export async function ownProfileId(
  db: Pick<Db, "employeeProfile">,
  actor: StaffContext,
): Promise<string | null> {
  const profile = await db.employeeProfile.findUnique({
    where: { userId: actor.userId },
    select: { id: true },
  });
  return profile?.id ?? null;
}

export function refuseKiosk(actor: StaffContext): void {
  if (actor.roles.length === 1 && actor.roles[0] === "KIOSK")
    throw new ForbiddenException("The kiosk has no staff records of its own");
}

export async function saveFile(
  tx: Tx,
  actor: StaffContext,
  file: { name: string; contentType: string; dataBase64: string },
): Promise<string> {
  const checked = decodeHrFile(file);
  if (!checked.ok) throw new BadRequestException(checked.reason);
  const row = await tx.hrFile.create({
    data: {
      fileName: checked.fileName,
      contentType: checked.contentType,
      byteSize: checked.bytes.length,
      data: new Uint8Array(checked.bytes),
      uploadedById: actor.userId,
    },
    select: { id: true },
  });
  return row.id;
}

export async function readFile(
  db: Pick<Db, "hrFile">,
  id: string | null,
): Promise<HrFileContent> {
  const file = id ? await db.hrFile.findUnique({ where: { id } }) : null;
  if (!file) throw new NotFoundException("There is no file here");
  return {
    fileName: file.fileName,
    contentType: file.contentType,
    byteSize: file.byteSize,
    dataBase64: Buffer.from(file.data).toString("base64"),
  };
}

export const FILE_INFO = {
  select: { fileName: true, contentType: true, byteSize: true },
} as const;
