import { Body, Controller, Get, Put, Query } from "@nestjs/common";
import { CurrentStaff, RequirePermission } from "../auth/decorators";
import type { StaffContext } from "../auth/staff-scope";
import {
  InvoiceTemplateBranchDto,
  SaveInvoiceTemplateDto,
} from "./invoice-templates.dto";
import type { InvoiceTemplateResponse } from "./invoice-templates.response";
import { InvoiceTemplatesService } from "./invoice-templates.service";

// FIN-PAGES-01: read by everyone who may open an invoice, changed from Settings > Finance > Invoice templates.
@Controller("invoice-templates")
export class InvoiceTemplatesController {
  constructor(private readonly templates: InvoiceTemplatesService) {}

  @Get()
  @RequirePermission("invoice.read", { scope: "branch" })
  get(
    @CurrentStaff() actor: StaffContext,
    @Query() q: InvoiceTemplateBranchDto,
  ): Promise<InvoiceTemplateResponse> {
    return this.templates.get(actor, q.branchId);
  }

  @Put()
  @RequirePermission("invoice.template.manage", { scope: "org" })
  save(
    @CurrentStaff() actor: StaffContext,
    @Body() dto: SaveInvoiceTemplateDto,
  ): Promise<InvoiceTemplateResponse> {
    return this.templates.save(actor, dto);
  }
}
