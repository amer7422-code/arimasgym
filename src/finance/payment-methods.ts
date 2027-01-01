import { BadRequestException } from "@nestjs/common";
import type { PaymentMethod, Prisma } from "@prisma/client";

// SMALL-01: how a branch takes money from members (owner's rules, 2027-01-01): each of the four ways is on or off, and a
// way that is not cash may ask for its reference number. Nothing saved means all four on and no reference asked, as before.
// Only new money from members is checked: a refund goes back the way it came, and expenses, purchases, salaries and other
// income keep their own forms.

export const PAYMENT_METHODS = [
  "CASH",
  "CARD",
  "BANK_TRANSFER",
  "MOBILE_WALLET",
] as const satisfies readonly PaymentMethod[];

export interface MethodRule {
  method: PaymentMethod;
  enabled: boolean;
  referenceRequired: boolean;
}

type Db = Pick<Prisma.TransactionClient, "paymentMethodSetting">;

export async function readMethodRules(
  db: Db,
  branchId: string,
): Promise<MethodRule[]> {
  const saved = await db.paymentMethodSetting.findMany({ where: { branchId } });
  return PAYMENT_METHODS.map((method) => {
    const row = saved.find((one) => one.method === method);
    return {
      method,
      enabled: row?.enabled ?? true,
      referenceRequired: row?.referenceRequired ?? false,
    };
  });
}

/** What stops this payment, or null. */
export function methodProblem(
  rules: readonly MethodRule[],
  method: PaymentMethod,
  reference: string | null | undefined,
): "OFF" | "REFERENCE" | null {
  const rule = rules.find((one) => one.method === method);
  if (!rule) return null;
  if (!rule.enabled) return "OFF";
  return rule.referenceRequired && !reference?.trim() ? "REFERENCE" : null;
}

/** Called inside the payment's own transaction. Money that is not taken by a payment is never checked. */
export async function assertMethod(
  db: Db,
  branchId: string,
  method: PaymentMethod,
  reference: string | null | undefined,
): Promise<void> {
  const problem = methodProblem(
    await readMethodRules(db, branchId),
    method,
    reference,
  );
  if (problem === "OFF")
    throw new BadRequestException(
      `This branch does not take payments by ${method}`,
    );
  if (problem === "REFERENCE")
    throw new BadRequestException("Write the reference number of this payment");
}
