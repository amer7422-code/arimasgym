// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  apiRequest: vi.fn(),
  askConfirm: vi.fn(),
  downloadText: vi.fn(),
  hidden: { list: "" },
  marked: { on: false },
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
    user: { id: "u1" },
    hasPermission: () => true,
  }),
}));
vi.mock("../../shared/liveSync/useAutoRefresh", () => ({
  useAutoRefresh: () => undefined,
}));
vi.mock("../../shared/screenLayout/screenLayouts", () => ({
  useScreenLayout: () => ({}),
  isShown: (_layout: unknown, _group: string, key: string) =>
    !mocks.hidden.list.split(" ").includes(key),
}));
vi.mock("../../shared/ui/ConfirmDialog", () => ({
  askConfirm: mocks.askConfirm,
}));
vi.mock("../hr/attendanceCsv", () => ({ downloadText: mocks.downloadText }));

import { ApiError } from "../../api/client";
import TrainersPage from "./TrainersPage";

const trainer = (id: string, name: string, over: object = {}) => ({
  id,
  name,
  available: true,
  activeMembers: 1,
  branchMembers: 1,
  frozen: 0,
  sessionsLeft: 3,
  endingSoon: 0,
  ...over,
});
const member = (n: number, over: object = {}) => ({
  subscriptionId: `s${n}`,
  member: { id: `m${n}`, memberNo: n, fullName: `عضو ${n}` },
  plan: "تدريب خاص",
  status: "ACTIVE",
  startDate: "2026-12-01",
  endDate: "2026-12-31",
  sessionsLeft: 3,
  preferredTime: null,
  locked: false,
  ...over,
});
const session = {
  id: "x1",
  at: "2026-12-24T10:00:00.000Z",
  date: "2026-12-24",
  member: { id: "m1", memberNo: 1, fullName: "عضو 1" },
  plan: "تدريب خاص",
  source: "TRAINING_COMPLETED",
  trainerId: "t1",
  trainerName: "سامي",
  recordedByName: "منى",
  reversed: true,
};

const compared = {
  trainerId: "t1",
  trainerName: "سامي",
  sessions: 9,
  takenBack: 1,
  members: 3,
  newSubscriptions: 4,
  renewals: 2,
};

let root: Root | undefined;
let container: HTMLDivElement | undefined;

beforeEach(() => {
  mocks.hidden.list = "";
  for (const mock of [mocks.apiRequest, mocks.askConfirm, mocks.downloadText])
    mock.mockReset();
  mocks.askConfirm.mockResolvedValue(true);
  mocks.apiRequest.mockImplementation(async (path: string) => {
    if (path.startsWith("/trainers/load"))
      return {
        capacity: 2,
        unassigned: 1,
        trainers: [
          trainer("t1", "سامي", { available: false }),
          trainer("t2", "هدى"),
        ],
      };
    if (path.startsWith("/trainers/members"))
      return {
        rows: [member(1), member(2, { locked: true })],
        count: 2,
        truncated: false,
      };
    if (path.startsWith("/trainers/sessions"))
      return { rows: [session], count: 1, truncated: false };
    if (path.startsWith("/trainers/compare"))
      return { renewalsMarked: mocks.marked.on, rows: [compared] };
    return { moved: 1, skipped: 0 };
  });
});
afterEach(() => {
  if (root) act(() => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
});

const button = (text: string) =>
  Array.from(document.querySelectorAll("button")).find(
    (b) => b.textContent?.trim() === text,
  ) as HTMLButtonElement;
const moves = () =>
  mocks.apiRequest.mock.calls
    .filter(([path]) => path === "/trainers/move")
    .map(([, options]) => (options as { body: object }).body);

async function mount() {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<TrainersPage isArabic />));
  return container;
}

describe("TRN-TEAM-01: the trainers page", () => {
  it("shows who left, and moves the ticked members to another trainer after a question", async () => {
    const view = await mount();
    expect(view.textContent).toContain("لم يعد مدرباً هنا");
    await act(async () => button("عرض الأعضاء").click());
    expect(mocks.apiRequest.mock.calls.at(-1)?.[0]).toBe(
      "/trainers/members?branchId=b1&trainerId=t1",
    );
    // "Choose all" leaves out the one the settings lock.
    await act(async () => button("اختيار الكل").click());
    const target = view.querySelector("select") as HTMLSelectElement;
    expect(Array.from(target.options, (o) => o.value)).toEqual(["", "t2"]);
    await act(async () => {
      target.value = "t2";
      target.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await act(async () => button("نقل المختارين (1)").click());
    expect(moves()).toEqual([
      {
        branchId: "b1",
        fromTrainerId: "t1",
        toTrainerId: "t2",
        subscriptionIds: ["s1"],
        reason: undefined,
        overCapacity: undefined,
      },
    ]);
    expect(view.textContent).toContain("نُقل 1 اشتراك إلى هدى");
  });

  it("shows renewals apart only when the club marks them", async () => {
    mocks.marked.on = false;
    const view = await mount();
    await act(async () => button("مقارنة المدربين").click());
    expect(view.textContent).toContain("اشتراكات بيعت");
    expect(view.textContent).not.toContain("تجديدات");
    await act(async () => button("تنزيل").click());
    expect(mocks.downloadText.mock.calls.at(-1)?.[1]).not.toContain("تجديدات");
    act(() => root?.unmount());
    container?.remove();

    mocks.marked.on = true;
    const again = await mount();
    await act(async () => button("مقارنة المدربين").click());
    expect(again.textContent).toContain("اشتراكات جديدة");
    expect(again.textContent).toContain("تجديدات");
    mocks.marked.on = false;
  });

  it("asks again before a trainer goes past the limit, and stops on a no", async () => {
    const view = await mount();
    await act(async () => button("عرضها").click());
    await act(async () => button("اختيار الكل").click());
    const target = view.querySelector("select") as HTMLSelectElement;
    await act(async () => {
      target.value = "t2";
      target.dispatchEvent(new Event("change", { bubbles: true }));
    });
    const answer = mocks.apiRequest.getMockImplementation()!;
    mocks.apiRequest.mockImplementation(
      async (path: string, options?: { body: { overCapacity?: boolean } }) => {
        if (path === "/trainers/move" && !options?.body.overCapacity)
          throw new ApiError("OVER_CAPACITY: too many", 409);
        return answer(path, options);
      },
    );
    mocks.askConfirm.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    await act(async () => button("نقل المختارين (1)").click());
    expect(moves()).toHaveLength(1);
    await act(async () => button("نقل المختارين (1)").click());
    expect(moves()).toHaveLength(3);
    expect(moves().at(-1)).toMatchObject({
      overCapacity: true,
      fromTrainerId: undefined,
    });
  });

  it("searches the sessions and downloads the rows on screen", async () => {
    const view = await mount();
    await act(async () => button("سجل الجلسات").click());
    expect(mocks.apiRequest.mock.calls.at(-1)?.[0]).toMatch(
      /^\/trainers\/sessions\?branchId=b1&from=\d{4}-\d{2}-01&to=\d{4}-\d{2}-\d{2}$/,
    );
    expect(view.textContent).toContain("أُلغيت");
    await act(async () => button("تنزيل").click());
    const [name, text] = mocks.downloadText.mock.calls[0] as [string, string];
    expect(name).toMatch(/^trainer-sessions-/);
    expect(text).toContain("سامي");
  });

  it("shows only what the club left on", async () => {
    mocks.hidden.list = "load today schedule move export";
    await mount();
    expect(button("الأعضاء والعبء")).toBeUndefined();
    expect(button("تنزيل")).toBeUndefined();
    expect(mocks.apiRequest.mock.calls[0]?.[0]).toContain("/trainers/sessions");
  });

  it("opens a trainer's file from their name", async () => {
    const view = await mount();
    const link = Array.from(view.querySelectorAll("a")).find(
      (a) => a.textContent === "هدى",
    );
    expect(link?.getAttribute("href")).toBe("#/hr/trainers/t2");
  });

  it("draws the busy hours as numbers and says which one is the busiest", async () => {
    const answer = mocks.apiRequest.getMockImplementation()!;
    mocks.apiRequest.mockImplementation(async (path: string) =>
      path.startsWith("/trainers/hours")
        ? {
            total: 5,
            cells: [
              { weekday: 6, hour: 18, count: 4 },
              { weekday: 1, hour: 9, count: 1 },
            ],
          }
        : answer(path),
    );
    const view = await mount();
    await act(async () => button("أوقات الازدحام").click());
    expect(view.textContent).toContain("الأكثر ازدحاماً: السبت");
    const cells = Array.from(view.querySelectorAll("td[data-heat]"));
    // Seven days, from nine in the morning to six in the evening.
    expect(cells).toHaveLength(70);
    expect(
      cells
        .filter((cell) => cell.textContent !== "0")
        .map((cell) => [cell.textContent, cell.getAttribute("data-heat")]),
    ).toEqual([
      ["4", "4"],
      ["1", "1"],
    ]);
  });
});
