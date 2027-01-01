// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  apiRequest: vi.fn(),
  askConfirm: vi.fn(),
  askText: vi.fn(),
  notify: vi.fn(),
  downloadText: vi.fn(),
  hidden: { list: "" },
  can: { list: "" },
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
    user: { id: "t1" },
    hasPermission: (permission: string) =>
      mocks.can.list.split(" ").includes(permission),
  }),
}));
vi.mock("../../shared/liveSync/useAutoRefresh", () => ({
  useAutoRefresh: () => undefined,
}));
vi.mock("../../shared/screenLayout/screenLayouts", () => {
  const shown = (key: string) => !mocks.hidden.list.split(" ").includes(key);
  return {
    useScreenLayout: () => ({}),
    isShown: (_layout: unknown, _group: string, key: string) => shown(key),
    fieldShown: (_layout: unknown, key: string) => shown(key),
  };
});
vi.mock("../../shared/ui/ConfirmDialog", () => ({
  askConfirm: mocks.askConfirm,
  askText: mocks.askText,
}));
vi.mock("../../shared/ui/Toast", () => ({ notify: mocks.notify }));
vi.mock("../hr/attendanceCsv", () => ({ downloadText: mocks.downloadText }));

import { ApiError } from "../../api/client";
import { isoDay } from "../hr/hrShared";
import TrainerFilePage from "./TrainerFilePage";
import { hourRange, heatLevel, specialitiesOf } from "./trainerFile";

type Init = { method?: string; body?: Record<string, unknown> };
const today = isoDay(new Date());
const file = (over: object = {}) => ({
  branchId: "b1",
  trainer: { id: "t1", name: "سامي", available: true },
  profile: {
    specialities: ["قوة"],
    bio: "يدرّب المبتدئين",
    experienceSince: 2015,
    updatedAt: null,
  },
  certificates: [
    {
      id: "c1",
      title: "إسعافات أولية",
      issuer: "الهلال الأحمر",
      issuedOn: null,
      expiresOn: "2026-01-01",
      state: "EXPIRED",
    },
  ],
  load: { capacity: 40, activeMembers: 3, branchMembers: 3, sessionsLeft: 9 },
  knownSpecialities: ["قوة", "إصابات"],
  can: { manageProfile: true, plan: true },
  ...over,
});
const appointment = (over: object = {}) => ({
  id: "a1",
  branchId: "b1",
  trainerId: "t1",
  trainerName: "سامي",
  member: { id: "m1", memberNo: 1, fullName: "عضو 1" },
  subscriptionId: "s1",
  plan: "تدريب خاص",
  startsAt: new Date(Date.now() - 60_000).toISOString(),
  endsAt: new Date(Date.now() + 3_540_000).toISOString(),
  date: today,
  start: "18:00",
  end: "19:00",
  status: "PLANNED",
  note: null,
  reason: null,
  takesSession: true,
  sessionRecorded: false,
  makeUpForId: null,
  madeUp: false,
  problem: null,
  ...over,
});
const schedule = (rows: object[]) => ({
  branchId: "b1",
  from: today,
  to: today,
  today,
  trainers: [{ id: "t1", name: "سامي" }],
  appointments: rows,
  bookings: [],
  shifts: [],
  away: [],
  can: { planAll: false, planOwn: true },
});

let root: Root | undefined;
let container: HTMLDivElement | undefined;
let rows: object[] = [];

beforeEach(() => {
  mocks.hidden.list = "";
  mocks.can.list = "trainer.schedule.own";
  rows = [appointment()];
  for (const mock of [
    mocks.apiRequest,
    mocks.askConfirm,
    mocks.askText,
    mocks.notify,
    mocks.downloadText,
  ])
    mock.mockReset();
  mocks.askConfirm.mockResolvedValue(true);
  mocks.apiRequest.mockImplementation(async (path: string, init?: Init) => {
    if (init?.method && init.method !== "GET") return { id: "done" };
    if (path.startsWith("/trainers/t1/file")) return file();
    if (path.startsWith("/trainers/schedule")) return schedule(rows);
    if (path === "/hr/trainer/me")
      return {
        members: [
          {
            subscriptionId: "s1",
            memberId: "m1",
            memberName: "عضو 1",
            planName: "تدريب خاص",
            status: "ACTIVE",
            trainerSessions: 3,
          },
          {
            subscriptionId: "s2",
            memberId: "m2",
            memberName: "عضو 2",
            planName: "تدريب خاص",
            status: "ACTIVE",
            trainerSessions: 0,
          },
        ],
      };
    throw new Error(`unexpected ${path}`);
  });
});
afterEach(() => {
  if (root) act(() => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
});

const named = (text: string) =>
  Array.from(document.querySelectorAll("button, [role=tab]")).filter((b) =>
    b.textContent?.trim().startsWith(text),
  ) as HTMLButtonElement[];
const press = (text: string) =>
  act(async () => {
    named(text)[0]!.click();
  });
const writes = () =>
  mocks.apiRequest.mock.calls.filter(
    ([, init]) => ((init as Init | undefined)?.method ?? "GET") !== "GET",
  );
async function type(name: string, value: string) {
  const field = document.querySelector(`[name="${name}"]`) as
    HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
  await act(async () => {
    const proto = Object.getPrototypeOf(field) as object;
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(field, value);
    field.dispatchEvent(
      new Event(field.tagName === "SELECT" ? "change" : "input", {
        bubbles: true,
      }),
    );
  });
}
const submit = () =>
  act(async () => {
    document
      .querySelector("form")!
      .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });

async function mount() {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(<TrainerFilePage isArabic trainerId="t1" />),
  );
  return container;
}

describe("TRN-FILE-01: the trainer's file", () => {
  it("shows the specialities and the certificates with how each one stands", async () => {
    const view = await mount();
    expect(view.textContent).toContain("قوة");
    expect(view.textContent).toContain("يدرّب منذ 2015");
    expect(view.textContent).toContain("منتهية");
  });

  it("saves the file as it was typed, with each speciality once", async () => {
    await mount();
    await press("تعديل");
    await type("specialities", "قوة، إصابات , قوة");
    await submit();
    expect(writes()[0]).toEqual([
      "/trainers/t1/profile",
      {
        method: "PUT",
        body: {
          branchId: "b1",
          specialities: ["قوة", "إصابات"],
          bio: "يدرّب المبتدئين",
          experienceSince: 2015,
        },
      },
    ]);
  });

  it("hides what Settings hides, and the edit buttons from a reader", async () => {
    mocks.hidden.list = "certificates report bio";
    mocks.apiRequest.mockImplementation(async () =>
      file({ can: { manageProfile: false, plan: false } }),
    );
    const view = await mount();
    expect(view.textContent).not.toContain("إسعافات أولية");
    expect(view.textContent).not.toContain("يدرّب المبتدئين");
    expect(named("تعديل")).toHaveLength(0);
    expect(named("التقرير الشهري")).toHaveLength(0);
  });
});

describe("TRN-FILE-01: the schedule", () => {
  it("marks a session done after a question, and asks again for a second one on the same day", async () => {
    await mount();
    await press("الجدول");
    const answer = mocks.apiRequest.getMockImplementation()!;
    mocks.apiRequest.mockImplementation(async (path: string, init?: Init) => {
      if (path.endsWith("/done") && !init?.body?.again)
        throw new ApiError("ALREADY_TODAY: recorded", 409);
      return answer(path, init);
    });
    await press("تمت");
    expect(mocks.askConfirm).toHaveBeenCalledTimes(2);
    expect(writes().map(([path, init]) => [path, (init as Init).body])).toEqual(
      [
        ["/trainers/appointments/a1/done", {}],
        ["/trainers/appointments/a1/done", { again: true }],
      ],
    );
  });

  it("offers only what can still be done with a session", async () => {
    rows = [
      appointment({ startsAt: new Date(Date.now() + 3_600_000).toISOString() }),
    ];
    await mount();
    await press("الجدول");
    expect(named("تمت")).toHaveLength(0);
    expect(named("نقل")).toHaveLength(1);
    expect(named("إلغاء")).toHaveLength(1);
  });

  it("plans a session for a member who has some left, and names the weeks left out", async () => {
    await mount();
    await press("الجدول");
    await press("حجز جلسة");
    const member = document.querySelector(
      '[name="member"]',
    ) as HTMLSelectElement;
    expect(Array.from(member.options, (o) => o.value)).toEqual(["", "s1"]);
    const answer = mocks.apiRequest.getMockImplementation()!;
    mocks.apiRequest.mockImplementation(async (path: string, init?: Init) =>
      path === "/trainers/appointments"
        ? {
            created: [appointment()],
            skipped: [{ date: "2027-02-01", problem: "TRAINER_AWAY" }],
          }
        : answer(path, init),
    );
    await type("weeks", "2");
    await type("time", "17:30");
    await submit();
    expect((writes()[0]![1] as Init).body).toMatchObject({
      branchId: "b1",
      subscriptionId: "s1",
      minute: 1050,
      duration: 60,
      weeks: 2,
    });
    expect(document.body.textContent).toContain("المدرب في إجازة هذا اليوم.");
  });
});

describe("TRN-FILE-01: plain helpers", () => {
  it("reads a list of specialities", () => {
    expect(specialitiesOf(" قوة ،إصابات\nقوة, weight  loss")).toEqual([
      "قوة",
      "إصابات",
      "weight loss",
    ]);
  });

  it("spreads the hours and the strength of a cell", () => {
    expect(hourRange([{ weekday: 1, hour: 22, count: 1 }])).toEqual([
      18, 19, 20, 21, 22, 23,
    ]);
    expect(hourRange([])).toEqual([]);
    expect([0, 1, 5, 10].map((count) => heatLevel(count, 10))).toEqual([
      0, 1, 2, 4,
    ]);
  });
});
