// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  apiRequest: vi.fn(),
  notify: vi.fn(),
  confirm: vi.fn(),
  can: vi.fn(),
}));

vi.mock("../../api/client", () => ({
  ApiError: class ApiError extends Error {
    constructor(
      message: string,
      readonly status: number,
    ) {
      super(message);
    }
  },
  apiRequest: mocks.apiRequest,
}));
vi.mock("../../auth/AuthProvider", () => ({
  useAuth: () => ({
    branchId: "b1",
    branches: [
      { id: "b1", name: "الفرع الرئيسي" },
      { id: "b2", name: "فرع الرياض" },
    ],
    hasPermission: mocks.can,
    user: { id: "u1" },
  }),
}));
vi.mock("../../shared/ui/Toast", () => ({ notify: mocks.notify }));
vi.mock("../../shared/ui/ConfirmDialog", () => ({ askConfirm: mocks.confirm }));

import { membersCsv } from "../members/membersExport";
import DuplicatesPage from "./DuplicatesPage";
import type {
  DuplicateMember,
  DuplicatesAnswer,
  MergePreview,
  OverlapsAnswer,
} from "./duplicatesShared";

const file = (
  id: string,
  memberNo: number,
  fullName: string,
): DuplicateMember => ({
  id,
  memberNo,
  fullName,
  phone: "+249912345678",
  status: "ACTIVE",
  birthDate: null,
  homeBranchId: "b1",
  homeBranchName: "الفرع الرئيسي",
  createdAt: "2026-12-01T08:00:00.000Z",
  subscriptions: 1,
  lastEndDate: "2027-01-30",
});
const first = file("m1", 11, "سارة أحمد");
const second = file("m2", 12, "ساره احمد");
const found: DuplicatesAnswer = {
  total: 1,
  cut: false,
  pairs: [
    {
      reasons: ["PHONE", "NAME"],
      first,
      second,
      actions: { merge: true, dismiss: true },
    },
  ],
};
const preview: MergePreview = {
  keep: first,
  duplicate: second,
  moves: {
    subscriptions: 1,
    points: 40,
    bookings: 0,
    followUps: 0,
    fitnessPlans: 0,
    feedback: 0,
    tasks: 0,
  },
  stays: { payments: 2, invoices: 1, visits: 3 },
  fills: ["EMAIL"],
  blockers: [],
  balances: [],
};
const side = (id: string, startDate: string, endDate: string) => ({
  id,
  planName: "شهري",
  typeName: null,
  startDate,
  endDate,
  frozen: false,
});
const overlaps: OverlapsAnswer = {
  total: 1,
  cut: false,
  overlapByType: false,
  rows: [
    {
      memberId: "m3",
      memberNo: 13,
      fullName: "منى خالد",
      homeBranchId: "b1",
      homeBranchName: "الفرع الرئيسي",
      first: side("s1", "2027-01-01", "2027-01-30"),
      second: side("s2", "2027-01-21", "2027-02-20"),
      sameType: true,
      from: "2027-01-21",
      to: "2027-01-30",
      days: 10,
    },
  ],
};

type Init = { method?: string; body?: unknown };
const sent = () =>
  mocks.apiRequest.mock.calls
    .filter(([, init]) => (init as Init | undefined)?.method)
    .map(([url, init]) => ({ url: url as string, ...(init as Init) }));

let root: Root | null = null;
let now = preview;
async function show(): Promise<HTMLElement> {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<DuplicatesPage isArabic />));
  await settle();
  return container;
}
const settle = () =>
  act(async () => {
    await new Promise((done) => setTimeout(done, 0));
  });
const button = (text: string) => {
  const one = [...document.querySelectorAll("button")].find((item) =>
    (item.textContent ?? "").includes(text),
  );
  if (!one) throw new Error(`no button: ${text}`);
  return one;
};
const press = async (text: string) => {
  await act(async () => button(text).click());
  await settle();
};

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  now = preview;
  window.location.hash = "";
  mocks.can.mockReset().mockReturnValue(true);
  mocks.notify.mockReset();
  mocks.confirm.mockReset().mockResolvedValue(true);
  mocks.apiRequest.mockReset().mockImplementation(async (url: string) => {
    if (url.startsWith("/members/merge-preview")) return now;
    if (url.startsWith("/members/subscription-overlaps")) return overlaps;
    if (url === "/members/merge")
      return {
        keptId: "m1",
        closedId: "m2",
        closedMemberNo: 12,
        moves: preview.moves,
      };
    if (url === "/members/duplicates/dismiss") return { dismissed: true };
    return found;
  });
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

describe("SMALL-01 review of duplicates", () => {
  it("shows why two files look alike, and remembers that they are two people", async () => {
    const text = (await show()).textContent ?? "";
    expect(text).toContain("سارة أحمد");
    expect(text).toContain("الهاتف نفسه");
    await press("شخصان مختلفان");
    expect(sent()).toEqual([
      {
        url: "/members/duplicates/dismiss",
        method: "POST",
        body: { firstId: "m1", secondId: "m2" },
      },
    ]);
  });

  it("shows what moves and what stays, asks for a reason, then merges", async () => {
    await show();
    await press("مراجعة الدمج");
    const text = document.querySelector('[role="dialog"]')?.textContent ?? "";
    expect(text).toContain("اشتراكات: ");
    expect(text).toContain("البريد");
    expect(text).toContain("الدفعات: ");
    await press("دمج الملفين");
    expect(sent()).toEqual([]);
    expect(document.body.textContent).toContain("اكتب سبب الدمج.");

    const reason =
      document.querySelector<HTMLTextAreaElement>('[name="reason"]')!;
    const setter = Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      "value",
    )?.set;
    await act(async () => {
      setter?.call(reason, "سُجّل مرتين");
      reason.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await press("دمج الملفين");
    expect(mocks.confirm).toHaveBeenCalled();
    expect(sent()).toEqual([
      {
        url: "/members/merge",
        method: "POST",
        body: { keepId: "m1", duplicateId: "m2", reason: "سُجّل مرتين" },
      },
    ]);
    expect(window.location.hash).toContain("m1");
  });

  it("does not offer a merge that is stopped, and says why", async () => {
    now = {
      ...preview,
      blockers: ["BALANCE_NOT_ZERO"],
      balances: [{ currency: "SDG", amount: "9000.00" }],
    };
    await show();
    await press("مراجعة الدمج");
    expect(document.body.textContent).toContain("سوِّ الحساب أولاً");
    expect(document.body.textContent).toContain("9,000.00");
    expect(button("دمج الملفين").disabled).toBe(true);
  });

  it("shows only the overlapping subscriptions to staff who may not merge", async () => {
    mocks.can.mockImplementation((code: string) => code !== "member.merge");
    const container = await show();
    expect(container.textContent).toContain("منى خالد");
    expect(
      mocks.apiRequest.mock.calls.some(([url]) =>
        (url as string).startsWith("/members/duplicates"),
      ),
    ).toBe(false);
  });
});

describe("SMALL-01 the members list as a file", () => {
  const row = {
    memberNo: 11,
    fullName: "سارة, أحمد",
    phone: "+249912345678",
    status: "ACTIVE",
    gender: "FEMALE",
    birthDate: null,
    branch: "الفرع الرئيسي",
    joinedOn: "2026-12-01",
    planName: "شهري",
    startDate: "2027-01-01",
    endDate: "2027-01-30",
    points: 40,
  };

  it("writes the words, not the codes, and no formula", () => {
    const [, line] = membersCsv([row], true).split("\n");
    expect(line).toContain('"سارة, أحمد"');
    expect(line).toContain("نشط");
    expect(line).toContain("'+249912345678");
    expect(line).not.toContain("ACTIVE");
  });

  it("leaves out the columns the staff member may not read", () => {
    expect(membersCsv([row], false)).not.toContain("Balance due");
    const full = membersCsv(
      [{ ...row, email: null, balance: "0.00", currency: "SDG" }],
      false,
    );
    expect(full).toContain("Email");
    expect(full).toContain("Balance due");
  });
});
