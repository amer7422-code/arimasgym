import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { AuditService } from "../../audit/audit.service";
import { assertBranch, type StaffContext } from "../../auth/staff-scope";
import { fromDbDate, toDbDate } from "../../common/dates";
import { PrismaService } from "../../prisma/prisma.service";
import { loadScreenLayout } from "../../screen-layouts/screen-layouts";
import { employeesAt } from "../shifts.service";
import {
  FILE_INFO,
  branchToday,
  dayOrNull,
  readFile,
  saveFile,
  staffNames,
  type Tx,
} from "./people.common";
import type {
  AddDocumentDto,
  CreateDocumentTypeDto,
  RemoveDocumentDto,
  UpdateDocumentTypeDto,
} from "./people.dto";
import type {
  DocumentResponse,
  DocumentTypeResponse,
  DocumentsOverview,
  HrFileContent,
  PersonName,
} from "./people.response";
import { documentAttention, documentState } from "./people.rules";

// HR-PEOPLE-09: the papers of each employee, with their last day. Only somebody holding hr.documents.read in a branch
// where the employee is or was placed reads them; opening a file is written to the change log. Removing a document needs
// a reason, keeps the line and deletes the file itself.

const DOCUMENT_INCLUDE = {
  type: { select: { id: true, nameAr: true, nameEn: true } },
  file: FILE_INFO,
} satisfies Prisma.EmployeeDocumentInclude;
type DocumentRecord = Prisma.EmployeeDocumentGetPayload<{
  include: typeof DOCUMENT_INCLUDE;
}>;

const TYPE_SELECT = {
  id: true,
  nameAr: true,
  nameEn: true,
  isRequired: true,
  hasExpiry: true,
  isActive: true,
} as const;

function documentView(
  row: DocumentRecord,
  person: (id: string) => PersonName,
  today: string,
): DocumentResponse {
  const expiresOn = row.expiresOn ? fromDbDate(row.expiresOn) : null;
  return {
    id: row.id,
    employeeProfileId: row.employeeProfileId,
    type: row.type,
    issuedOn: row.issuedOn ? fromDbDate(row.issuedOn) : null,
    expiresOn,
    state: documentState(expiresOn, today),
    note: row.note,
    file: row.file,
    createdBy: person(row.createdById),
    createdAt: row.createdAt.toISOString(),
  };
}

@Injectable()
export class StaffDocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  types(): Promise<DocumentTypeResponse[]> {
    return this.prisma.employeeDocumentType.findMany({
      select: TYPE_SELECT,
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    });
  }

  async createType(dto: CreateDocumentTypeDto): Promise<DocumentTypeResponse> {
    return this.prisma.$transaction(async (tx) => {
      await this.assertNameFree(tx, dto.nameAr, null);
      const row = await tx.employeeDocumentType.create({
        data: {
          nameAr: dto.nameAr,
          nameEn: dto.nameEn,
          isRequired: dto.isRequired,
          hasExpiry: dto.hasExpiry,
        },
        select: TYPE_SELECT,
      });
      await this.audit.record(
        {
          action: "HR_DOCUMENT_TYPE_CREATED",
          entity: "employee_document_type",
          entityId: row.id,
          data: { ...row },
        },
        tx,
      );
      return row;
    });
  }

  async updateType(
    id: string,
    dto: UpdateDocumentTypeDto,
  ): Promise<DocumentTypeResponse> {
    if (Object.values(dto).every((v) => v === undefined))
      throw new BadRequestException("Change at least one field");
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.employeeDocumentType.findUnique({
        where: { id },
        select: TYPE_SELECT,
      });
      if (!before) throw new NotFoundException("Document type not found");
      if (dto.nameAr) await this.assertNameFree(tx, dto.nameAr, id);
      const row = await tx.employeeDocumentType.update({
        where: { id },
        data: {
          nameAr: dto.nameAr,
          nameEn: dto.nameEn,
          isRequired: dto.isRequired,
          hasExpiry: dto.hasExpiry,
          isActive: dto.isActive,
        },
        select: TYPE_SELECT,
      });
      await this.audit.record(
        {
          action: "HR_DOCUMENT_TYPE_UPDATED",
          entity: "employee_document_type",
          entityId: id,
          data: { before: { ...before }, after: { ...row } },
        },
        tx,
      );
      return row;
    });
  }

  // Everybody who works at the branch today, with their papers and what is missing or running out.
  async overview(
    actor: StaffContext,
    branchId: string,
    now = new Date(),
  ): Promise<DocumentsOverview> {
    assertBranch(actor, branchId);
    const { today } = await branchToday(this.prisma, branchId, now);
    const [types, employees] = await Promise.all([
      this.types(),
      employeesAt(this.prisma, branchId, today, today),
    ]);
    const rows = await this.prisma.employeeDocument.findMany({
      where: {
        employeeProfileId: { in: employees.map((e) => e.employeeProfileId) },
        removedAt: null,
      },
      include: DOCUMENT_INCLUDE,
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    });
    const person = await staffNames(
      this.prisma,
      rows.map((r) => r.createdById),
    );
    const active = types.filter((t) => t.isActive);
    return {
      branchId,
      today,
      types,
      rows: employees.map((employee) => {
        const documents = rows
          .filter((r) => r.employeeProfileId === employee.employeeProfileId)
          .map((r) => documentView(r, person, today));
        return {
          employee,
          documents,
          attention: documentAttention(
            documents.map((d) => ({
              typeId: d.type.id,
              expiresOn: d.expiresOn,
            })),
            active,
            today,
          ),
        };
      }),
    };
  }

  // One employee's papers for their file and for themselves; the caller has already checked who may read them.
  async forEmployee(
    employeeProfileId: string,
    today: string,
  ): Promise<DocumentResponse[]> {
    const rows = await this.prisma.employeeDocument.findMany({
      where: { employeeProfileId, removedAt: null },
      include: DOCUMENT_INCLUDE,
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    });
    const person = await staffNames(
      this.prisma,
      rows.map((r) => r.createdById),
    );
    return rows.map((r) => documentView(r, person, today));
  }

  async add(
    actor: StaffContext,
    dto: AddDocumentDto,
    now = new Date(),
  ): Promise<DocumentResponse> {
    const issuedOn = dayOrNull(dto.issuedOn);
    const expiresOn = dayOrNull(dto.expiresOn);
    if (issuedOn && expiresOn && expiresOn < issuedOn)
      throw new BadRequestException(
        "The last day comes after the day it was issued",
      );
    return this.prisma.$transaction(async (tx) => {
      const branchId = await this.branchOf(tx, actor, dto.employeeProfileId);
      const { today } = await branchToday(tx, branchId, now);
      if (issuedOn && issuedOn > toDbDate(today))
        throw new BadRequestException("The day of issue is in the future");
      const type = await tx.employeeDocumentType.findUnique({
        where: { id: dto.typeId },
        select: TYPE_SELECT,
      });
      if (!type?.isActive)
        throw new NotFoundException("Document type not found or not in use");
      if (type.hasExpiry && !expiresOn)
        throw new BadRequestException("Write the last day of this document");
      const { fields } = await loadScreenLayout(tx, "people");
      if (fields.documentFile === "REQUIRED" && !dto.file)
        throw new BadRequestException("Add the file of the document");
      const fileId = dto.file ? await saveFile(tx, actor, dto.file) : null;
      const row = await tx.employeeDocument.create({
        data: {
          employeeProfileId: dto.employeeProfileId,
          typeId: type.id,
          issuedOn,
          expiresOn,
          note: dto.note ?? null,
          fileId,
          createdById: actor.userId,
        },
        include: DOCUMENT_INCLUDE,
      });
      await this.audit.record(
        {
          action: "HR_DOCUMENT_ADDED",
          entity: "employee_document",
          entityId: row.id,
          branchId,
          data: {
            employeeProfileId: row.employeeProfileId,
            type: type.nameEn,
            expiresOn: dto.expiresOn ?? null,
            withFile: fileId !== null,
          },
        },
        tx,
      );
      return documentView(row, await staffNames(tx, [row.createdById]), today);
    });
  }

  async remove(
    actor: StaffContext,
    id: string,
    dto: RemoveDocumentDto,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM employee_documents WHERE id = ${id}::uuid FOR UPDATE`;
      const row = await tx.employeeDocument.findUnique({ where: { id } });
      if (!row) throw new NotFoundException("Document not found");
      const branchId = await this.branchOf(tx, actor, row.employeeProfileId);
      if (row.removedAt)
        throw new ConflictException("This document is already removed");
      await tx.employeeDocument.update({
        where: { id },
        data: {
          removedById: actor.userId,
          removedAt: new Date(),
          removedReason: dto.reason,
          fileId: null,
        },
      });
      if (row.fileId) await tx.hrFile.delete({ where: { id: row.fileId } });
      await this.audit.record(
        {
          action: "HR_DOCUMENT_REMOVED",
          entity: "employee_document",
          entityId: id,
          branchId,
          data: {
            employeeProfileId: row.employeeProfileId,
            reason: dto.reason,
          },
        },
        tx,
      );
    });
  }

  async file(actor: StaffContext, id: string): Promise<HrFileContent> {
    const row = await this.prisma.employeeDocument.findUnique({
      where: { id },
      select: { fileId: true, employeeProfileId: true },
    });
    if (!row) throw new NotFoundException("Document not found");
    const branchId = await this.branchOf(
      this.prisma,
      actor,
      row.employeeProfileId,
    );
    const file = await readFile(this.prisma, row.fileId);
    await this.audit.record({
      action: "HR_DOCUMENT_OPENED",
      entity: "employee_document",
      entityId: id,
      branchId,
      data: { employeeProfileId: row.employeeProfileId },
    });
    return file;
  }

  // The branch the reader reaches this employee through. An employee outside their branches is not found.
  private async branchOf(
    db: Tx | PrismaService,
    actor: StaffContext,
    employeeProfileId: string,
  ): Promise<string> {
    const placement = await db.employmentPlacement.findFirst({
      where: {
        employeeProfileId,
        ...(actor.branchScope.kind === "all"
          ? {}
          : { branchId: { in: actor.branchScope.branchIds } }),
      },
      select: { branchId: true },
      orderBy: [{ startsOn: "desc" }, { isPrimary: "desc" }],
    });
    if (!placement) throw new NotFoundException("Employee not found");
    return placement.branchId;
  }

  private async assertNameFree(
    tx: Tx,
    nameAr: string,
    exceptId: string | null,
  ): Promise<void> {
    const same = await tx.employeeDocumentType.findFirst({
      where: { nameAr, ...(exceptId ? { id: { not: exceptId } } : {}) },
      select: { id: true },
    });
    if (same)
      throw new ConflictException("A document type already has this name");
  }
}
