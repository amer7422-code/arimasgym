import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { PaymentMethod } from "@prisma/client";
import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsUUID,
  ValidateNested,
} from "class-validator";
import { AuditService } from "../audit/audit.service";
import {
  assertBranch,
  hasPermission,
  type StaffContext,
} from "../auth/staff-scope";
import { PrismaService } from "../prisma/prisma.service";
import {
  PAYMENT_METHODS,
  readMethodRules,
  type MethodRule,
} from "./payment-methods";

// SMALL-01: Settings > Finance > Payment methods. See payment-methods.ts for the rule itself.

export class PaymentMethodsQueryDto {
  @IsUUID() branchId!: string;
}

export class MethodRuleDto {
  @IsIn(PAYMENT_METHODS) method!: PaymentMethod;
  @IsBoolean() enabled!: boolean;
  @IsBoolean() referenceRequired!: boolean;
}

export class SetPaymentMethodsDto {
  @IsUUID() branchId!: string;
  // Only the ones that change; the rest stay as they are.
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(4)
  @ArrayUnique((rule: MethodRuleDto) => rule?.method)
  @ValidateNested({ each: true })
  @Type(() => MethodRuleDto)
  methods!: MethodRuleDto[];
}

export interface PaymentMethodsResponse {
  branchId: string;
  methods: MethodRule[];
  actions: { manage: boolean };
}

@Injectable()
export class PaymentMethodsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async read(
    staff: StaffContext,
    branchId: string,
  ): Promise<PaymentMethodsResponse> {
    assertBranch(staff, branchId);
    return this.view(
      staff,
      branchId,
      await readMethodRules(this.prisma, branchId),
    );
  }

  async set(
    staff: StaffContext,
    dto: SetPaymentMethodsDto,
  ): Promise<PaymentMethodsResponse> {
    assertBranch(staff, dto.branchId);
    const after = await this.prisma.$transaction(async (tx) => {
      // One save at a time for a branch, so two people cannot switch off the last two ways together.
      const branch = await tx.$queryRaw<
        { id: string }[]
      >`SELECT "id" FROM "branches" WHERE "id" = ${dto.branchId}::uuid FOR UPDATE`;
      if (branch.length === 0) throw new NotFoundException("Branch not found");
      const before = await readMethodRules(tx, dto.branchId);
      const next = before.map((rule) => {
        const change = dto.methods.find((one) => one.method === rule.method);
        return change
          ? {
              method: rule.method,
              enabled: change.enabled,
              // Cash has no reference number.
              referenceRequired:
                rule.method !== "CASH" && change.referenceRequired,
            }
          : rule;
      });
      if (!next.some((rule) => rule.enabled))
        throw new BadRequestException("Keep at least one way of paying on");
      for (const rule of next) {
        const { method, enabled, referenceRequired } = rule;
        const data = { enabled, referenceRequired, updatedById: staff.userId };
        await tx.paymentMethodSetting.upsert({
          where: { branchId_method: { branchId: dto.branchId, method } },
          create: { branchId: dto.branchId, method, ...data },
          update: data,
        });
      }
      await this.audit.record(
        {
          action: "PAYMENT_METHODS_UPDATED",
          entity: "branch",
          entityId: dto.branchId,
          branchId: dto.branchId,
          data: {
            before: before.map((rule) => ({ ...rule })),
            after: next.map((rule) => ({ ...rule })),
          },
        },
        tx,
      );
      return next;
    });
    return this.view(staff, dto.branchId, after);
  }

  private view(
    staff: StaffContext,
    branchId: string,
    methods: MethodRule[],
  ): PaymentMethodsResponse {
    return {
      branchId,
      methods,
      actions: {
        manage: hasPermission(staff, "payment.methods.manage", branchId),
      },
    };
  }
}
