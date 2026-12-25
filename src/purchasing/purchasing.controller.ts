import {
  Body,
  Controller,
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
import { PurchasesService } from "./purchases.service";
import {
  CancelPurchaseDto,
  CancelTransferDto,
  CreateSupplierDto,
  ListPurchasesDto,
  ListTransfersDto,
  PayPurchaseDto,
  ReceiveTransferDto,
  RecordPurchaseDto,
  SendTransferDto,
  TransferBranchDto,
  UpdateSupplierDto,
} from "./purchasing.dto";
import type {
  PurchasePageResponse,
  PurchaseResponse,
  SupplierResponse,
  SupplierRow,
  TransferBranch,
  TransferPageResponse,
  TransferResponse,
} from "./purchasing.response";
import { TransfersService } from "./transfers.service";

// INV-01. The routes hold no screen of their own, so a staff app can use them as they are. Whatever moves goods or money
// needs an Idempotency-Key, so the same step sent twice happens once.
@Controller("suppliers")
export class SuppliersController {
  constructor(private readonly purchases: PurchasesService) {}

  @Get()
  @RequirePermission("purchase.read", { scope: "branch" })
  list(@CurrentStaff() actor: StaffContext): Promise<SupplierRow[]> {
    return this.purchases.suppliers(actor);
  }

  @Post()
  @RequirePermission("supplier.manage", { scope: "branch" })
  create(@Body() dto: CreateSupplierDto): Promise<SupplierResponse> {
    return this.purchases.createSupplier(dto);
  }

  @Patch(":id")
  @RequirePermission("supplier.manage", { scope: "branch" })
  update(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: UpdateSupplierDto,
  ): Promise<SupplierResponse> {
    return this.purchases.updateSupplier(id, dto);
  }
}

@Controller("purchases")
export class PurchasesController {
  constructor(private readonly purchases: PurchasesService) {}

  @Get()
  @RequirePermission("purchase.read", { scope: "branch" })
  list(
    @CurrentStaff() actor: StaffContext,
    @Query() q: ListPurchasesDto,
  ): Promise<PurchasePageResponse> {
    return this.purchases.list(actor, q);
  }

  @Get(":id")
  @RequirePermission("purchase.read", { scope: "branch" })
  get(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<PurchaseResponse> {
    return this.purchases.get(actor, id);
  }

  @Post()
  @Idempotent()
  @RequirePermission("purchase.read", "purchase.record", { scope: "branch" })
  record(
    @CurrentStaff() actor: StaffContext,
    @Body() dto: RecordPurchaseDto,
  ): Promise<PurchaseResponse> {
    return this.purchases.record(actor, dto);
  }

  // Paying is an expense, so it asks for the same permissions as recording one.
  @Post(":id/payments")
  @Idempotent()
  @RequirePermission("purchase.read", "expense.read", "expense.record", {
    scope: "branch",
  })
  pay(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: PayPurchaseDto,
  ): Promise<PurchaseResponse> {
    return this.purchases.pay(actor, id, dto);
  }

  @Post(":id/cancel")
  @HttpCode(200)
  @Idempotent()
  @RequirePermission("purchase.read", "purchase.cancel", { scope: "branch" })
  cancel(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: CancelPurchaseDto,
  ): Promise<PurchaseResponse> {
    return this.purchases.cancel(actor, id, dto);
  }
}

@Controller("stock-transfers")
export class StockTransfersController {
  constructor(private readonly transfers: TransfersService) {}

  @Get("branches")
  @RequirePermission("stock.transfer", { scope: "branch" })
  branches(
    @CurrentStaff() actor: StaffContext,
    @Query() q: TransferBranchDto,
  ): Promise<TransferBranch[]> {
    return this.transfers.branches(actor, q.branchId);
  }

  @Get()
  @RequirePermission("stock.transfer", { scope: "branch" })
  list(
    @CurrentStaff() actor: StaffContext,
    @Query() q: ListTransfersDto,
  ): Promise<TransferPageResponse> {
    return this.transfers.list(actor, q);
  }

  @Get(":id")
  @RequirePermission("stock.transfer", { scope: "branch" })
  get(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<TransferResponse> {
    return this.transfers.get(actor, id);
  }

  @Post()
  @Idempotent()
  @RequirePermission("stock.transfer", { scope: "branch" })
  send(
    @CurrentStaff() actor: StaffContext,
    @Body() dto: SendTransferDto,
  ): Promise<TransferResponse> {
    return this.transfers.send(actor, dto);
  }

  @Post(":id/receive")
  @HttpCode(200)
  @Idempotent()
  @RequirePermission("stock.transfer", { scope: "branch" })
  receive(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: ReceiveTransferDto,
  ): Promise<TransferResponse> {
    return this.transfers.receive(actor, id, dto);
  }

  @Post(":id/cancel")
  @HttpCode(200)
  @Idempotent()
  @RequirePermission("stock.transfer", { scope: "branch" })
  cancel(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: CancelTransferDto,
  ): Promise<TransferResponse> {
    return this.transfers.cancel(actor, id, dto);
  }
}
