import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import { CurrentStaff, RequirePermission } from "../auth/decorators";
import type { StaffContext } from "../auth/staff-scope";
import { Idempotent } from "../common/idempotency";
import {
  AddStatementLinesDto,
  BankBranchDto,
  BankReasonDto,
  CloseStatementDto,
  CreateStatementDto,
  ListStatementsDto,
  MatchLineDto,
  OffsetEntriesDto,
  UpdateStatementDto,
} from "./bank.dto";
import type {
  BankOptionsResponse,
  StatementDetailResponse,
  StatementPageResponse,
} from "./bank.response";
import { BankService } from "./bank.service";

// FIN-PAGES-01: matching the bank with the books. Every change answers with the whole statement, so a screen never adds up
// figures of its own.
@Controller("bank")
export class BankController {
  constructor(private readonly bank: BankService) {}

  @Get("options")
  @RequirePermission("bank.read", { scope: "branch" })
  options(
    @CurrentStaff() actor: StaffContext,
    @Query() q: BankBranchDto,
  ): Promise<BankOptionsResponse> {
    return this.bank.options(actor, q.branchId);
  }

  @Get("statements")
  @RequirePermission("bank.read", { scope: "branch" })
  list(
    @CurrentStaff() actor: StaffContext,
    @Query() q: ListStatementsDto,
  ): Promise<StatementPageResponse> {
    return this.bank.list(actor, q);
  }

  @Get("statements/:id")
  @RequirePermission("bank.read", { scope: "branch" })
  get(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<StatementDetailResponse> {
    return this.bank.get(actor, id);
  }

  @Post("statements")
  @Idempotent()
  @RequirePermission("bank.read", "bank.reconcile", { scope: "branch" })
  create(
    @CurrentStaff() actor: StaffContext,
    @Body() dto: CreateStatementDto,
  ): Promise<StatementDetailResponse> {
    return this.bank.create(actor, dto);
  }

  @Patch("statements/:id")
  @RequirePermission("bank.read", "bank.reconcile", { scope: "branch" })
  update(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: UpdateStatementDto,
  ): Promise<StatementDetailResponse> {
    return this.bank.update(actor, id, dto);
  }

  @Delete("statements/:id")
  @RequirePermission("bank.reconcile", { scope: "branch" })
  remove(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<{ removed: true }> {
    return this.bank.remove(actor, id);
  }

  @Post("statements/:id/lines")
  @Idempotent()
  @RequirePermission("bank.read", "bank.reconcile", { scope: "branch" })
  addLines(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: AddStatementLinesDto,
  ): Promise<StatementDetailResponse> {
    return this.bank.addLines(actor, id, dto);
  }

  @Delete("statements/:id/lines/:lineId")
  @RequirePermission("bank.read", "bank.reconcile", { scope: "branch" })
  removeLine(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Param("lineId", ParseUUIDPipe) lineId: string,
  ): Promise<StatementDetailResponse> {
    return this.bank.removeLine(actor, id, lineId);
  }

  @Post("statements/:id/lines/:lineId/match")
  @HttpCode(200)
  @Idempotent()
  @RequirePermission("bank.read", "bank.reconcile", { scope: "branch" })
  match(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Param("lineId", ParseUUIDPipe) lineId: string,
    @Body() dto: MatchLineDto,
  ): Promise<StatementDetailResponse> {
    return this.bank.match(actor, id, lineId, dto);
  }

  @Post("statements/:id/lines/:lineId/unmatch")
  @HttpCode(200)
  @Idempotent()
  @RequirePermission("bank.read", "bank.reconcile", { scope: "branch" })
  unmatch(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Param("lineId", ParseUUIDPipe) lineId: string,
  ): Promise<StatementDetailResponse> {
    return this.bank.unmatch(actor, id, lineId);
  }

  @Post("statements/:id/auto-match")
  @HttpCode(200)
  @RequirePermission("bank.read", "bank.reconcile", { scope: "branch" })
  autoMatch(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<StatementDetailResponse> {
    return this.bank.autoMatch(actor, id);
  }

  @Post("statements/:id/offsets")
  @HttpCode(200)
  @RequirePermission("bank.read", "bank.reconcile", { scope: "branch" })
  offset(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: OffsetEntriesDto,
  ): Promise<StatementDetailResponse> {
    return this.bank.offset(actor, id, dto.entries);
  }

  @Delete("statements/:id/offsets/:groupId")
  @RequirePermission("bank.read", "bank.reconcile", { scope: "branch" })
  undoOffset(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Param("groupId", ParseUUIDPipe) groupId: string,
  ): Promise<StatementDetailResponse> {
    return this.bank.undoOffset(actor, id, groupId);
  }

  @Post("statements/:id/close")
  @HttpCode(200)
  @RequirePermission("bank.read", "bank.reconcile", { scope: "branch" })
  close(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: CloseStatementDto,
  ): Promise<StatementDetailResponse> {
    return this.bank.close(actor, id, dto.note);
  }

  @Post("statements/:id/reopen")
  @HttpCode(200)
  @RequirePermission("bank.read", "bank.reconcile", { scope: "branch" })
  reopen(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: BankReasonDto,
  ): Promise<StatementDetailResponse> {
    return this.bank.reopen(actor, id, dto.reason);
  }
}
