import { videoLink } from "../guides/guides.service";
import {
  assertMethod,
  methodProblem,
  PAYMENT_METHODS,
  readMethodRules,
} from "./payment-methods";

const dbWith = (rows: object[]) =>
  ({
    paymentMethodSetting: { findMany: jest.fn().mockResolvedValue(rows) },
  }) as unknown as Parameters<typeof readMethodRules>[0];

describe("SMALL-01 payment methods", () => {
  it("takes all four ways without a reference until a branch saves its own", async () => {
    const rules = await readMethodRules(dbWith([]), "b1");
    expect(rules.map((rule) => rule.method)).toEqual([...PAYMENT_METHODS]);
    expect(rules.every((rule) => rule.enabled && !rule.referenceRequired)).toBe(
      true,
    );
  });

  it("refuses a way that is off, and a payment without the number it asks for", async () => {
    const db = dbWith([
      { method: "CARD", enabled: false, referenceRequired: false },
      { method: "BANK_TRANSFER", enabled: true, referenceRequired: true },
    ]);
    const rules = await readMethodRules(db, "b1");
    expect(methodProblem(rules, "CASH", undefined)).toBeNull();
    expect(methodProblem(rules, "CARD", "1")).toBe("OFF");
    expect(methodProblem(rules, "BANK_TRANSFER", "  ")).toBe("REFERENCE");
    expect(methodProblem(rules, "BANK_TRANSFER", "TR-1")).toBeNull();
    await expect(assertMethod(db, "b1", "CARD", null)).rejects.toThrow(
      "This branch does not take payments by CARD",
    );
    await expect(assertMethod(db, "b1", "BANK_TRANSFER", null)).rejects.toThrow(
      "reference number",
    );
    await expect(
      assertMethod(db, "b1", "MOBILE_WALLET", null),
    ).resolves.toBeUndefined();
  });
});

describe("SMALL-01 guide videos", () => {
  it("keeps only a plain https address", () => {
    expect(videoLink("https://example.com/watch?v=1")).toBe(
      "https://example.com/watch?v=1",
    );
    for (const bad of [
      "http://example.com/a",
      "javascript:alert(1)",
      "https://user:secret@example.com/a",
      "https://localhost/a",
      `https://example.com/${"a".repeat(500)}`,
      "not an address",
    ])
      expect(videoLink(bad)).toBeNull();
  });
});
