// @vitest-environment jsdom
import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Init = { method?: string; body?: unknown };
const mocks = vi.hoisted(() => ({
  apiRequest: vi.fn(),
  askConfirm: vi.fn(),
  askText: vi.fn(),
  notify: vi.fn(),
  can: vi.fn(),
  hidden: { list: "" },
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
    branches: [{ id: "b1", name: "الفرع الرئيسي" }],
    hasPermission: mocks.can,
    user: { id: "u1" },
  }),
}));
vi.mock("../../shared/screenLayout/screenLayouts", () => ({
  useScreenLayout: () => ({}),
  isShown: (_layout: unknown, _group: string, key: string) =>
    !mocks.hidden.list.split(" ").includes(key),
  fieldShown: () => true,
  fieldRequired: () => true,
}));
vi.mock("../../shared/ui/ConfirmDialog", () => ({
  askConfirm: mocks.askConfirm,
  askText: mocks.askText,
}));
vi.mock("../../shared/ui/Toast", () => ({ notify: mocks.notify }));

import { ApiError } from "../../api/client";
import { attendanceCsv } from "../hr/attendanceCsv";
import type { AttendanceDay, PlannedShift } from "../hr/hrShared";
import MyRequestsCard from "./MyRequestsCard";
import PermitMarks from "./PermitMarks";
import ShiftRequestsPage from "./ShiftRequestsPage";
import {
  instantIn,
  permitTimes,
  requestError,
  swapState,
  type BranchShiftRequests,
  type MyShift,
  type MyShiftRequests,
  type Permit,
  type Swap,
  type SwapColleagues,
} from "./shiftRequestsShared";

const ZONE = "Africa/Khartoum"; // UTC+2, no daylight saving
const DAY = 86_400_000;
// A shift in three days, 08:00 to 16:00 on the club's clock.
const base = new Date(Date.now() + 3 * DAY).toISOString().slice(0, 10);
const at = (day: string, hour: number) =>
  `${day}T${String(hour).padStart(2, "0")}:00:00.000Z`;
const planned: PlannedShift = {
  id: "s1",
  employeeProfileId: "e1",
  branchId: "b1",
  templateId: null,
  workDate: base,
  name: "الصباحية",
  color: "#0ea5e9",
  startsAt: at(base, 6),
  endsAt: at(base, 14),
  breakMinutes: 0,
  kind: "STRICT",
  overtimeAllowed: false,
};
const evening: PlannedShift = {
  ...planned,
  id: "s2",
  employeeProfileId: "e2",
  name: "المسائية",
  startsAt: at(base, 14),
  endsAt: at(base, 20),
};
const myShift: MyShift = {
  ...planned,
  onLeave: false,
  openSwapId: null,
  permits: [],
};
const none = {
  accept: false,
  decline: false,
  approve: false,
  reject: false,
  cancel: false,
};
const slot = (shift: PlannedShift) => ({
  name: shift.name,
  workDate: shift.workDate,
  startsAt: shift.startsAt,
  endsAt: shift.endsAt,
});
const swap: Swap = {
  id: "w1",
  branchId: "b1",
  branchName: "الفرع الرئيسي",
  timeZone: ZONE,
  kind: "SWAP",
  status: "WAITING_COLLEAGUE",
  problem: null,
  requester: { employeeProfileId: "e2", fullName: "هدى", userId: "u2" },
  colleague: { employeeProfileId: "e1", fullName: "سارة", userId: "u1" },
  shift: slot(evening),
  colleagueShift: slot(planned),
  reason: "موعد عائلي",
  answeredAt: null,
  answerNote: null,
  decidedByName: null,
  decidedAt: null,
  decisionNote: null,
  cancelledAt: null,
  createdAt: "2026-12-20T08:00:00.000Z",
  can: { ...none, accept: true, decline: true },
};
const permit: Permit = {
  id: "p1",
  branchId: "b1",
  branchName: "الفرع الرئيسي",
  timeZone: ZONE,
  kind: "LATE",
  status: "PENDING",
  employee: { employeeProfileId: "e3", fullName: "خالد", userId: "u3" },
  shift: slot(planned),
  fromAt: at(base, 6),
  toAt: at(base, 7),
  minutes: 60,
  reason: "كشف طبي للسيارة",
  requestedByName: "خالد",
  decidedByName: null,
  decidedAt: null,
  decisionNote: null,
  cancelledByName: null,
  cancelledAt: null,
  createdAt: "2026-12-21T08:00:00.000Z",
  can: { approve: true, reject: true, cancel: false },
};
const mine: MyShiftRequests = {
  employeeProfileId: "e1",
  fullName: "سارة",
  branches: [
    {
      id: "b1",
      name: "الفرع الرئيسي",
      timeZone: ZONE,
      permitMaxMinutes: 120,
      permitsPerMonth: 3,
      permitsThisMonth: 1,
      swapNoticeHours: 12,
    },
  ],
  shifts: [myShift],
  asked: [],
  swaps: [],
  permits: [],
};
const colleagues: SwapColleagues = {
  shiftId: "s1",
  colleagues: [
    {
      employeeProfileId: "e2",
      fullName: "هدى",
      title: null,
      obstacle: null,
      shifts: [evening],
    },
    {
      employeeProfileId: "e3",
      fullName: "خالد",
      title: null,
      obstacle: "ON_LEAVE",
      shifts: [],
    },
  ],
};
const branch: BranchShiftRequests = {
  branchId: "b1",
  approvesSwaps: true,
  approvesPermits: true,
  swaps: [],
  permits: [],
};

let root: Root | undefined;
let container: HTMLDivElement | undefined;
let own: MyShiftRequests | Error = mine;
let waiting: BranchShiftRequests = branch;

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  window.location.hash = "";
  mocks.hidden.list = "";
  own = mine;
  waiting = branch;
  for (const mock of [
    mocks.apiRequest,
    mocks.askConfirm,
    mocks.askText,
    mocks.notify,
    mocks.can,
  ])
    mock.mockReset();
  // A receptionist: asks for their own, decides nothing.
  mocks.can.mockImplementation((p: string) => p === "hr.requests.create");
  mocks.apiRequest.mockImplementation(async (path: string, init?: Init) => {
    if (init?.method) return path.startsWith("/hr/shift-swaps") ? swap : permit;
    if (path === "/hr/shift-requests/me") {
      if (own instanceof Error) throw own;
      return own;
    }
    if (path.startsWith("/hr/shift-requests/colleagues")) return colleagues;
    if (path.startsWith("/hr/shift-requests?"))
      return path.includes("view=closed") ? branch : waiting;
    if (path.startsWith("/hr/shifts?"))
      return {
        branchId: "b1",
        timeZone: ZONE,
        weekStartsOn: 6,
        from: base,
        to: base,
        employees: [
          { employeeProfileId: "e1", fullName: "سارة", userId: "u1" },
          { employeeProfileId: "e2", fullName: "هدى", userId: "u2" },
        ],
        shifts: [planned, evening],
        templates: [],
        leaves: [],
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

async function mount(element: ReactElement) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(element));
}
const page = () => document.body.textContent ?? "";
const button = (text: string) =>
  Array.from(document.querySelectorAll("button")).find(
    (b) => b.textContent?.trim() === text,
  ) as HTMLButtonElement;
const click = (target: HTMLElement) => act(async () => target.click());
const named = <T extends HTMLElement>(name: string) =>
  document.querySelector(`[name="${name}"]`) as T;
type Box = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
async function fill(name: string, value: string) {
  const element = named<Box>(name);
  const proto = Object.getPrototypeOf(element) as object;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(element, value);
    element.dispatchEvent(
      new Event(element instanceof HTMLSelectElement ? "change" : "input", {
        bubbles: true,
      }),
    );
  });
}
const posts = () =>
  mocks.apiRequest.mock.calls
    .filter(([, init]) => (init as Init | undefined)?.method === "POST")
    .map(([path, init]) => [path, (init as Init).body]);

describe("Shift requests: my side", () => {
  it("asks a colleague to exchange a shift, after every answer is there", async () => {
    await mount(<ShiftRequestsPage isArabic />);
    await click(button("تبديل"));
    expect(named<HTMLSelectElement>("colleague").textContent).not.toContain(
      "خالد",
    );
    await click(button("إرسال الطلب"));
    expect(posts()).toEqual([]);
    expect(page()).toContain("اختر الزميل.");
    await fill("colleague", "e2");
    await fill("colleagueShift", "s2");
    await fill("reason", " موعد ");
    await click(button("إرسال الطلب"));
    expect(posts()).toEqual([
      [
        "/hr/shift-swaps",
        {
          shiftId: "s1",
          colleagueId: "e2",
          colleagueShiftId: "s2",
          reason: "موعد",
        },
      ],
    ]);
    expect(
      mocks.apiRequest.mock.calls.find(([, i]) => i?.method)?.[1],
    ).toHaveProperty("headers.Idempotency-Key");
  });

  it("asks a colleague to cover, and says why somebody cannot", async () => {
    await mount(<ShiftRequestsPage isArabic />);
    await click(button("تبديل"));
    await click(button("زميل يغطيها"));
    const options = Array.from(named<HTMLSelectElement>("colleague").options);
    expect(options.map((o) => [o.textContent, o.disabled])).toEqual([
      ["اختر زميلاً…", false],
      ["هدى", false],
      ["خالد (في إجازة)", true],
    ]);
    await fill("colleague", "e2");
    await fill("reason", "سفر");
    await click(button("إرسال الطلب"));
    expect(posts()[0]?.[1]).toMatchObject({
      colleagueId: "e2",
      colleagueShiftId: null,
    });
  });

  it("asks for a permit with the club's clock and keeps to the branch's longest one", async () => {
    await mount(<ShiftRequestsPage isArabic />);
    await click(button("إذن"));
    expect(page()).toContain("المتبقي لك هذا الشهر: 2.");
    await fill("reason", "بنك");
    await fill("to", "17:00");
    await click(button("إرسال الطلب"));
    // The club's clock, with the hour and its half on one line.
    expect(page()).toMatch(/اكتب وقتاً بعد 0?8:00[\u00a0\u202f]ص وقبل 0?4:00[\u00a0\u202f]م\./);
    await fill("to", "11:00");
    await click(button("إرسال الطلب"));
    expect(posts()).toEqual([]);
    expect(page()).toContain("أطول إذن في هذا الفرع");
    await fill("to", "09:30");
    await click(button("إرسال الطلب"));
    expect(posts()).toEqual([
      [
        "/hr/time-permits",
        {
          shiftId: "s1",
          kind: "LATE",
          fromAt: null,
          toAt: `${base}T07:30:00.000Z`,
          reason: "بنك",
        },
      ],
    ]);
  });

  it("answers a colleague, with the plan unchanged until a manager agrees", async () => {
    own = { ...mine, asked: [swap] };
    await mount(<ShiftRequestsPage isArabic />);
    expect(page()).toContain("زملاء ينتظرون ردك");
    expect(page()).toContain("موعد عائلي");
    // One part alone has no switch, and what comes to the reader says so.
    expect(document.querySelector('[role="tab"]')).toBeNull();
    expect(page()).toContain("تنتقل إليك");
    expect(page()).toContain("تنتقل إلى هدى");
    expect(page()).toContain("سُجّل\u00a0في\u00a020\u00a0ديسمبر");
    mocks.askConfirm.mockResolvedValue(true);
    await click(button("أوافق"));
    mocks.askText.mockResolvedValue("  لدي التزام ");
    await click(button("أعتذر"));
    expect(posts()).toEqual([
      ["/hr/shift-swaps/w1/answer", { accept: true }],
      ["/hr/shift-swaps/w1/answer", { accept: false, note: "لدي التزام" }],
    ]);
  });

  it("hides what Settings switched off and what no longer fits", async () => {
    mocks.hidden.list = "swap cover permitLate permitEarly permitOut";
    await mount(<ShiftRequestsPage isArabic />);
    expect(button("تبديل")).toBeUndefined();
    expect(button("إذن")).toBeUndefined();
    act(() => root?.unmount());
    container?.remove();
    mocks.hidden.list = "";
    own = { ...mine, shifts: [{ ...myShift, openSwapId: "w9" }] };
    await mount(<ShiftRequestsPage isArabic />);
    expect(button("تبديل")).toBeUndefined();
    expect(page()).toContain("في طلب تبديل");
    expect(button("إذن")).toBeDefined();
  });
});

describe("Shift requests: the manager's side", () => {
  beforeEach(() => {
    mocks.can.mockReturnValue(true);
    waiting = {
      ...branch,
      swaps: [
        {
          ...swap,
          status: "WAITING_MANAGER",
          can: { ...none, approve: true, reject: true },
        },
      ],
      permits: [permit],
    };
  });

  it("opens on what waits, also for a manager without an employee file", async () => {
    own = new ApiError("Your account has no employee file yet", 404);
    await mount(<ShiftRequestsPage isArabic />);
    expect(
      document.querySelector('[role="tab"][aria-selected="true"]')?.textContent,
    ).toContain("تنتظر القرار");
    expect(page()).toContain("تنتقل إلى هدى");
    expect(page()).toContain("إذن تأخير");
  });

  it("approves a swap after a question and refuses a permit only with a reason", async () => {
    await mount(<ShiftRequestsPage isArabic />);
    mocks.askConfirm.mockResolvedValue(true);
    const [swapApproves] = Array.from(
      document.querySelectorAll("button"),
    ).filter((b) => b.textContent?.trim() === "موافقة");
    await click(swapApproves as HTMLElement);
    const refuse = () =>
      Array.from(document.querySelectorAll("button"))
        .filter((b) => b.textContent?.trim() === "رفض")
        .at(-1) as HTMLElement;
    mocks.askText.mockResolvedValueOnce("لا");
    await click(refuse());
    mocks.askText.mockResolvedValueOnce("ضغط العمل");
    await click(refuse());
    expect(posts()).toEqual([
      ["/hr/shift-swaps/w1/approve", {}],
      ["/hr/time-permits/p1/reject", { note: "ضغط العمل" }],
    ]);
  });

  it("puts what still waits for the colleague after what waits for the manager", async () => {
    waiting = {
      ...waiting,
      swaps: [{ ...swap, reason: "ينتظر الزميل", can: none }, ...waiting.swaps],
    };
    await mount(<ShiftRequestsPage isArabic />);
    const text = page();
    expect(text.indexOf("كشف طبي للسيارة")).toBeGreaterThan(-1);
    expect(text.indexOf("تنتظر رد الزميل أولاً")).toBeGreaterThan(
      text.indexOf("كشف طبي للسيارة"),
    );
    expect(text.indexOf("ينتظر الزميل")).toBeGreaterThan(
      text.indexOf("تنتظر رد الزميل أولاً"),
    );
  });

  it("reads the history only when its tab opens", async () => {
    await mount(<ShiftRequestsPage isArabic />);
    const closed = () =>
      mocks.apiRequest.mock.calls.filter(([path]) =>
        String(path).includes("view=closed"),
      ).length;
    expect(closed()).toBe(0);
    await click(button("السجل"));
    expect(closed()).toBe(1);
    expect(page()).toContain("لا طلبات سابقة");
  });

  it("writes a permit for a staff member, never for the manager", async () => {
    await mount(<ShiftRequestsPage isArabic />);
    await click(button("إذن لموظف"));
    const options = Array.from(named<HTMLSelectElement>("shift").options);
    expect(options.map((o) => o.value)).toEqual(["", "s2"]);
    await fill("shift", "s2");
    await click(button("التالي"));
    await fill("kind", "EARLY");
    await fill("from", "20:00");
    await fill("reason", "ظرف");
    await click(button("حفظ الإذن"));
    expect(posts()[0]).toEqual([
      "/hr/time-permits",
      {
        shiftId: "s2",
        kind: "EARLY",
        fromAt: `${base}T18:00:00.000Z`,
        toAt: null,
        reason: "ظرف",
      },
    ]);
  });
});

describe("Shift requests in the rest of the app", () => {
  it("opens from My attendance for whoever may ask", async () => {
    await mount(<MyRequestsCard isArabic />);
    await click(button("فتح طلبات الورديات"));
    expect(window.location.hash).toBe("#/hr/requests");
    act(() => root?.unmount());
    container?.remove();
    mocks.can.mockReturnValue(false);
    await mount(<MyRequestsCard isArabic />);
    expect(container?.textContent).toBe("");
  });

  it("shows an approved permit in the attendance list and its file", async () => {
    const marks = [
      {
        id: "p1",
        kind: "LATE" as const,
        fromAt: at(base, 6),
        toAt: at(base, 7),
      },
    ];
    await mount(
      <PermitMarks isArabic={false} permits={marks} timeZone={ZONE} />,
    );
    expect(page()).toMatch(/Late arrival: Arrives at 0?9:00/);
    const day: AttendanceDay = {
      employee: {
        employeeProfileId: "e3",
        employeeNo: 3,
        fullName: "خالد",
        userId: null,
        hasPhoto: false,
        title: null,
      },
      workDate: base,
      shift: planned,
      status: "PRESENT",
      leave: null,
      permits: marks,
      firstIn: at(base, 7),
      lastOut: at(base, 14),
      lateMinutes: 0,
      earlyLeaveMinutes: 0,
      overtimeMinutes: 0,
      workedMinutes: 420,
      events: [],
    };
    expect(attendanceCsv([day], ZONE, true)).toContain("إذن تأخير 08:00-09:00");
  });
});

describe("Times and words of a request", () => {
  const night = { startsAt: at("2026-12-20", 20), endsAt: at("2026-12-21", 4) };

  it("finds a time after midnight inside an overnight shift", () => {
    expect(instantIn(night, "23:00", ZONE)).toBe("2026-12-20T21:00:00.000Z");
    expect(instantIn(night, "01:15", ZONE)).toBe("2026-12-20T23:15:00.000Z");
    expect(instantIn(night, "12:00", ZONE)).toBeNull();
    expect(instantIn(night, "", ZONE)).toBeNull();
  });

  it("keeps a permit inside the shift and shorter than it", () => {
    const times = (kind: "LATE" | "EARLY" | "OUT", from: string, to: string) =>
      permitTimes(kind, night, { from, to }, ZONE);
    expect(times("OUT", "23:00", "01:00")).toEqual({
      fromAt: "2026-12-20T21:00:00.000Z",
      toAt: "2026-12-20T23:00:00.000Z",
      minutes: 120,
    });
    expect(times("OUT", "23:00", "")).toEqual({ problem: "MISSING" });
    expect(times("OUT", "01:00", "23:00")).toEqual({ problem: "OUTSIDE" });
    // All of the shift is a day off, not a permit.
    expect(times("LATE", "", "06:00")).toEqual({ problem: "OUTSIDE" });
    expect(times("EARLY", "22:00", "")).toEqual({ problem: "OUTSIDE" });
  });

  it("says why an open request ended by itself, and translates a refusal", () => {
    expect(
      swapState({ status: "WAITING_MANAGER", problem: "EXPIRED" }).ar,
    ).toBe("انتهى وقته");
    expect(swapState({ status: "DECLINED", problem: null }).ar).toBe(
      "اعتذر الزميل",
    );
    expect(
      requestError(new Error("A permit is at most 90 minutes"), true, ""),
    ).toBe("أطول إذن في هذا الفرع 90 دقيقة.");
    expect(
      requestError(new Error("The colleague is on leave that day"), true, ""),
    ).toBe("الزميل في إجازة ذلك اليوم.");
    expect(requestError(new Error("Shift not found"), false, "")).toBe(
      "Shift not found",
    );
  });
});
