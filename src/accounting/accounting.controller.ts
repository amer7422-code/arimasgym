import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from "@nestjs/common";
import { CurrentStaff, RequirePermission } from "../auth/decorators";
import type { StaffContext } from "../auth/staff-scope";
import { Idempotent } from "../common/idempotency";
import { AccountingReportsService } from "./accounting-reports.service";
import {
  AccountingBranchDto,
  AccountingReasonDto,
  AccountingScopeDto,
  ApproveJournalDto,
  BalanceSheetQueryDto,
  CloseMonthDto,
  CreateAccountDto,
  CreateJournalDto,
  LedgerQueryDto,
  ListEntriesDto,
  ListIncomeDto,
  ListJournalsDto,
  MonthsQueryDto,
  RecordIncomeDto,
  RejectJournalDto,
  ReopenMonthDto,
  StatementQueryDto,
  UpdateAccountDto,
  UpdateAccountingSettingsDto,
} from "./accounting.dto";
import type {
  AccountingOptionsResponse,
  AccountingSettingsResponse,
  AccountResponse,
  BalanceSheetResponse,
  CashFlowResponse,
  EntryDetailResponse,
  EntryPageResponse,
  IncomePageResponse,
  IncomeResponse,
  IncomeStatementResponse,
  JournalPageResponse,
  JournalResponse,
  LedgerResponse,
  MonthsResponse,
  OverviewResponse,
  TrialBalanceResponse,
} from "./accounting.response";
import { AccountsService } from "./accounts.service";
import { JournalsService } from "./journals.service";
import { MonthsService } from "./months.service";
import { OtherIncomeService } from "./other-income.service";

// ACC-02: the accounting section. Every step has its own permission, and the services check it again for the row's own
// branch. The responses say what the reader may do next (actions, can), so a staff app can use them as they are.
@Controller("accounting")
export class AccountingController {
  constructor(
    private readonly reports: AccountingReportsService,
    private readonly chart: AccountsService,
    private readonly journals: JournalsService,
    private readonly income: OtherIncomeService,
    private readonly months: MonthsService,
  ) {}

  @Get("overview")
  @RequirePermission("accounting.read", { scope: "branch" })
  overview(
    @CurrentStaff() actor: StaffContext,
    @Query() q: AccountingScopeDto,
  ): Promise<OverviewResponse> {
    return this.reports.overview(actor, q.branchId);
  }

  @Get("options")
  @RequirePermission("accounting.read", { scope: "branch" })
  options(
    @CurrentStaff() actor: StaffContext,
    @Query() q: AccountingBranchDto,
  ): Promise<AccountingOptionsResponse> {
    return this.chart.options(actor, q.branchId);
  }

  @Get("settings")
  @RequirePermission("accounting.settings.manage", { scope: "org" })
  settings(
    @CurrentStaff() actor: StaffContext,
    @Query() q: AccountingBranchDto,
  ): Promise<AccountingSettingsResponse> {
    return this.chart.settings(actor, q.branchId);
  }

  @Put("settings")
  @RequirePermission("accounting.settings.manage", { scope: "org" })
  updateSettings(
    @CurrentStaff() actor: StaffContext,
    @Body() dto: UpdateAccountingSettingsDto,
  ): Promise<AccountingSettingsResponse> {
    return this.chart.updateSettings(actor, dto);
  }

  // ---------- Chart of accounts ----------

  @Get("accounts")
  @RequirePermission("accounting.read", { scope: "branch" })
  accounts(
    @CurrentStaff() actor: StaffContext,
    @Query() q: AccountingScopeDto,
  ): Promise<AccountResponse[]> {
    return this.chart.list(actor, q.branchId);
  }

  @Post("accounts")
  @RequirePermission("accounting.accounts.manage", { scope: "org" })
  createAccount(@Body() dto: CreateAccountDto): Promise<AccountResponse> {
    return this.chart.create(dto);
  }

  @Patch("accounts/:code")
  @RequirePermission("accounting.accounts.manage", { scope: "org" })
  updateAccount(
    @CurrentStaff() actor: StaffContext,
    @Param("code") code: string,
    @Body() dto: UpdateAccountDto,
  ): Promise<AccountResponse> {
    return this.chart.update(actor, code, dto);
  }

  // ---------- Entries, ledger and statements ----------

  @Get("entries")
  @RequirePermission("accounting.read", { scope: "branch" })
  entries(
    @CurrentStaff() actor: StaffContext,
    @Query() q: ListEntriesDto,
  ): Promise<EntryPageResponse> {
    return this.reports.entries(actor, q);
  }

  @Get("entries/:id")
  @RequirePermission("accounting.read", { scope: "branch" })
  entry(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<EntryDetailResponse> {
    return this.reports.entry(actor, id);
  }

  @Get("ledger")
  @RequirePermission("accounting.read", { scope: "branch" })
  ledger(
    @CurrentStaff() actor: StaffContext,
    @Query() q: LedgerQueryDto,
  ): Promise<LedgerResponse> {
    return this.reports.ledger(actor, q);
  }

  @Get("statements/trial-balance")
  @RequirePermission("accounting.read", { scope: "branch" })
  trialBalance(
    @CurrentStaff() actor: StaffContext,
    @Query() q: StatementQueryDto,
  ): Promise<TrialBalanceResponse> {
    return this.reports.trialBalance(actor, q);
  }

  @Get("statements/income")
  @RequirePermission("accounting.read", { scope: "branch" })
  incomeStatement(
    @CurrentStaff() actor: StaffContext,
    @Query() q: StatementQueryDto,
  ): Promise<IncomeStatementResponse> {
    return this.reports.incomeStatement(actor, q);
  }

  @Get("statements/balance-sheet")
  @RequirePermission("accounting.read", { scope: "branch" })
  balanceSheet(
    @CurrentStaff() actor: StaffContext,
    @Query() q: BalanceSheetQueryDto,
  ): Promise<BalanceSheetResponse> {
    return this.reports.balanceSheet(actor, q);
  }

  @Get("statements/cash-flow")
  @RequirePermission("accounting.read", { scope: "branch" })
  cashFlow(
    @CurrentStaff() actor: StaffContext,
    @Query() q: StatementQueryDto,
  ): Promise<CashFlowResponse> {
    return this.reports.cashFlow(actor, q);
  }

  // ---------- Manual journals ----------

  @Get("journals")
  @RequirePermission("accounting.read", { scope: "branch" })
  listJournals(
    @CurrentStaff() actor: StaffContext,
    @Query() q: ListJournalsDto,
  ): Promise<JournalPageResponse> {
    return this.journals.list(actor, q);
  }

  @Post("journals")
  @Idempotent()
  @RequirePermission("accounting.read", "accounting.journal.create", {
    scope: "branch",
  })
  createJournal(
    @CurrentStaff() actor: StaffContext,
    @Body() dto: CreateJournalDto,
  ): Promise<JournalResponse> {
    return this.journals.create(actor, dto);
  }

  @Post("journals/:id/approve")
  @HttpCode(200)
  @Idempotent()
  @RequirePermission("accounting.journal.approve", { scope: "branch" })
  approveJournal(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: ApproveJournalDto,
  ): Promise<JournalResponse> {
    return this.journals.approve(actor, id, dto.note);
  }

  @Post("journals/:id/reject")
  @HttpCode(200)
  @RequirePermission("accounting.journal.approve", { scope: "branch" })
  rejectJournal(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: RejectJournalDto,
  ): Promise<JournalResponse> {
    return this.journals.reject(actor, id, dto.note);
  }

  // The person who wrote it takes it back before anyone decides.
  @Post("journals/:id/withdraw")
  @HttpCode(200)
  @RequirePermission("accounting.journal.create", { scope: "branch" })
  withdrawJournal(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<JournalResponse> {
    return this.journals.withdraw(actor, id);
  }

  @Post("journals/:id/reverse")
  @HttpCode(200)
  @Idempotent()
  @RequirePermission("accounting.journal.reverse", { scope: "branch" })
  reverseJournal(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: AccountingReasonDto,
  ): Promise<JournalResponse> {
    return this.journals.reverse(actor, id, dto.reason);
  }

  // ---------- Other income ----------

  @Get("income")
  @RequirePermission("accounting.read", { scope: "branch" })
  listIncome(
    @CurrentStaff() actor: StaffContext,
    @Query() q: ListIncomeDto,
  ): Promise<IncomePageResponse> {
    return this.income.list(actor, q);
  }

  @Post("income")
  @Idempotent()
  @RequirePermission("accounting.read", "accounting.income.record", {
    scope: "branch",
  })
  recordIncome(
    @CurrentStaff() actor: StaffContext,
    @Body() dto: RecordIncomeDto,
  ): Promise<IncomeResponse> {
    return this.income.record(actor, dto);
  }

  @Post("income/:id/reverse")
  @HttpCode(200)
  @Idempotent()
  @RequirePermission("accounting.income.reverse", { scope: "branch" })
  reverseIncome(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: AccountingReasonDto,
  ): Promise<IncomeResponse> {
    return this.income.reverse(actor, id, dto.reason);
  }

  // ---------- Months ----------

  @Get("months")
  @RequirePermission("accounting.read", { scope: "branch" })
  listMonths(
    @CurrentStaff() actor: StaffContext,
    @Query() q: MonthsQueryDto,
  ): Promise<MonthsResponse> {
    return this.months.list(actor, q);
  }

  @Post("months/close")
  @HttpCode(200)
  @RequirePermission("accounting.read", "accounting.month.close", {
    scope: "branch",
  })
  closeMonth(
    @CurrentStaff() actor: StaffContext,
    @Body() dto: CloseMonthDto,
  ): Promise<MonthsResponse> {
    return this.months.close(actor, dto);
  }

  @Post("months/reopen")
  @HttpCode(200)
  @RequirePermission("accounting.read", "accounting.month.reopen", {
    scope: "branch",
  })
  reopenMonth(
    @CurrentStaff() actor: StaffContext,
    @Body() dto: ReopenMonthDto,
  ): Promise<MonthsResponse> {
    return this.months.reopen(actor, dto);
  }
}
