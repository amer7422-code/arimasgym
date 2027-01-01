import { useEffect, useMemo, useState } from "react";
import { apiRequest } from "../api/client";

// SMALL-01: the ways a branch takes money from members (Settings → Finance → Payment methods). Each screen that takes a
// payment offers only the ways that are on, and asks for the reference number where the branch wants it. The server
// checks both again. Until the answer arrives, or when it cannot be read, all four show as they always did.

export const PAYMENT_WAYS = [
  "CASH",
  "CARD",
  "BANK_TRANSFER",
  "MOBILE_WALLET",
] as const;
export type PaymentWay = (typeof PAYMENT_WAYS)[number];

export type PaymentWayRule = {
  method: PaymentWay;
  enabled: boolean;
  referenceRequired: boolean;
};

export type PaymentWaysAnswer = {
  branchId: string;
  methods: PaymentWayRule[];
  actions: { manage: boolean };
};

type Line = { method: PaymentWay; amount?: string; reference: string };

export type PaymentWays = {
  on: PaymentWay[];
  /** What a new payment starts with. */
  first: PaymentWay;
  isOn: (method: PaymentWay) => boolean;
  needsReference: (method: PaymentWay) => boolean;
  /** One of the payments misses a reference number the branch asks for. */
  missesReference: (lines: readonly Line[]) => boolean;
  /** The same payments, with a way that is off changed to the first one that is on. */
  keepAllowed: <T extends Line>(lines: readonly T[]) => T[] | null;
};

const ALL_ON: readonly PaymentWayRule[] = PAYMENT_WAYS.map((method) => ({
  method,
  enabled: true,
  referenceRequired: false,
}));

export function paymentWays(rules: readonly PaymentWayRule[]): PaymentWays {
  const ruleOf = (method: PaymentWay) =>
    rules.find((rule) => rule.method === method);
  const isOn = (method: PaymentWay) => ruleOf(method)?.enabled ?? true;
  const needsReference = (method: PaymentWay) =>
    method !== "CASH" && (ruleOf(method)?.referenceRequired ?? false);
  const on = PAYMENT_WAYS.filter(isOn);
  const first = on[0] ?? "CASH";
  return {
    on,
    first,
    isOn,
    needsReference,
    missesReference: (lines) =>
      lines.some(
        (line) =>
          needsReference(line.method) &&
          !line.reference.trim() &&
          // A line without an amount is not sent.
          (line.amount === undefined || Number(line.amount) > 0),
      ),
    keepAllowed: (lines) =>
      lines.every((line) => isOn(line.method))
        ? null
        : lines.map((line) =>
            isOn(line.method) ? line : { ...line, method: first },
          ),
  };
}

async function readRules(branchId: string): Promise<PaymentWayRule[] | null> {
  try {
    const answer = await apiRequest<PaymentWaysAnswer>(
      `/payment-methods?branchId=${encodeURIComponent(branchId)}`,
    );
    return Array.isArray(answer?.methods) ? answer.methods : null;
  } catch {
    return null;
  }
}

export function usePaymentWays(
  branchId: string | null | undefined,
): PaymentWays {
  const [read, setRead] = useState<{
    branchId: string;
    rules: PaymentWayRule[];
  } | null>(null);
  useEffect(() => {
    if (!branchId) return undefined;
    let active = true;
    void readRules(branchId).then((rules) => {
      if (active && rules) setRead({ branchId, rules });
    });
    return () => {
      active = false;
    };
  }, [branchId]);
  const rules = read && read.branchId === branchId ? read.rules : ALL_ON;
  return useMemo(() => paymentWays(rules), [rules]);
}

/** The name of the reference field: optional, or asked for by the branch. */
export function referenceLabel(required: boolean, isArabic: boolean): string {
  if (required) return isArabic ? "رقم المرجع (مطلوب)" : "Reference (required)";
  return isArabic ? "رقم المرجع (اختياري)" : "Reference (optional)";
}

export const missingReferenceText = (isArabic: boolean): string =>
  isArabic
    ? "اكتب رقم مرجع الدفعة."
    : "Write the reference number of the payment.";
