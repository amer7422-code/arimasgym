import { Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { AuditService } from "../audit/audit.service";
import { assertBranch, type StaffContext } from "../auth/staff-scope";
import { PrismaService } from "../prisma/prisma.service";
import type {
  InvoiceLanguage,
  InvoicePaper,
  SaveInvoiceTemplateDto,
} from "./invoice-templates.dto";
import type { InvoiceTemplateResponse } from "./invoice-templates.response";

// FIN-PAGES-01: the look of a printed invoice, per branch. It changes the paper and never the invoice: its number, lines and
// amounts are printed as they were issued.

type Db = Prisma.TransactionClient | PrismaService;

type Template = Omit<
  InvoiceTemplateResponse,
  "branch" | "clubName" | "logo"
>;

const DEFAULTS: Template = {
  paper: "A4",
  language: "SCREEN",
  legalName: null,
  taxNumber: null,
  registrationNo: null,
  footer: null,
  showLogo: true,
  showAddress: true,
  showPhone: true,
  showMemberPhone: true,
  showDiscount: true,
  showPayments: false,
  showBalance: false,
};

const TEXTS = ["legalName", "taxNumber", "registrationNo", "footer"] as const;

@Injectable()
export class InvoiceTemplatesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async get(
    actor: StaffContext,
    branchId: string,
  ): Promise<InvoiceTemplateResponse> {
    assertBranch(actor, branchId);
    const [branch, brand, template] = await Promise.all([
      this.prisma.branch.findUnique({
        where: { id: branchId },
        select: {
          id: true,
          code: true,
          name: true,
          address: true,
          phone: true,
        },
      }),
      this.prisma.clubBranding.findFirst({
        select: { clubName: true, logo: true },
      }),
      this.template(this.prisma, branchId),
    ]);
    if (!branch) throw new NotFoundException("Branch not found");
    return {
      branch,
      clubName: brand?.clubName ?? null,
      logo: brand?.logo ?? null,
      ...template,
    };
  }

  async save(
    actor: StaffContext,
    dto: SaveInvoiceTemplateDto,
  ): Promise<InvoiceTemplateResponse> {
    const { branchId, ...changes } = dto;
    assertBranch(actor, branchId);
    await this.prisma.$transaction(async (tx) => {
      const before = await this.template(tx, branchId);
      const data = {
        ...changes,
        ...Object.fromEntries(
          TEXTS.filter((key) => changes[key] !== undefined).map((key) => [
            key,
            changes[key] || null,
          ]),
        ),
        updatedById: actor.userId,
      };
      await tx.invoiceTemplate.upsert({
        where: { branchId },
        create: { branchId, ...data },
        update: data,
      });
      await this.audit.record(
        {
          action: "INVOICE_TEMPLATE_UPDATED",
          entity: "invoice_template",
          entityId: branchId,
          branchId,
          data: {
            before: { ...before },
            after: { ...(await this.template(tx, branchId)) },
          },
        },
        tx,
      );
    });
    return this.get(actor, branchId);
  }

  private async template(db: Db, branchId: string): Promise<Template> {
    const row = await db.invoiceTemplate.findUnique({ where: { branchId } });
    if (!row) return DEFAULTS;
    return {
      paper: row.paper as InvoicePaper,
      language: row.language as InvoiceLanguage,
      legalName: row.legalName,
      taxNumber: row.taxNumber,
      registrationNo: row.registrationNo,
      footer: row.footer,
      showLogo: row.showLogo,
      showAddress: row.showAddress,
      showPhone: row.showPhone,
      showMemberPhone: row.showMemberPhone,
      showDiscount: row.showDiscount,
      showPayments: row.showPayments,
      showBalance: row.showBalance,
    };
  }
}
