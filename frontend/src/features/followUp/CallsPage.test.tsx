// @vitest-environment jsdom
import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  apiRequest: vi.fn(),
  notify: vi.fn(),
  can: vi.fn(),
  hidden: { list: "" },
  required: { list: "" },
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
    branches: [{ id: "b1", name: "فرع الرياض" }],
    hasPermission: mocks.can,
    user: { id: "u1", fullName: "سارة" },
  }),
}));
vi.mock("../../shared/liveSync/useAutoRefresh", () => ({
  useAutoRefresh: () => undefined,
}));
vi.mock("../../shared/screenLayout/screenLayouts", () => ({
  useScreenLayout: () => ({}),
  isShown: (_layout: unknown, _group: string, key: string) =>
    !mocks.hidden.list.split(" ").includes(key),
  fieldShown: (_layout: unknown, key: string) =>
    !mocks.hidden.list.split(" ").includes(key),
  fieldRequired: (_layout: unknown, key: string) =>
    mocks.required.list.split(" ").includes(key),
}));
vi.mock("../../shared/ui/Toast", () => ({ notify: mocks.notify }));

import { ApiError } from "../../api/client";
import CallsPage from "./CallsPage";
import ContactForm from "./ContactForm";
import {
  afterText,
  fillText,
  followUpError,
  type ContactLogPage,
  type OnTime,
  type Sequences,
  type Templates,
} from "./followUpShared";

const sara = { id: "u1", name: "سارة" };
const log: ContactLogPage = {
  items: [
    {
      id: "f1",
      kind: "LEAD",
      person: { id: "l1", name: "منى علي", memberNo: null },
      channel: "CALL",
      result: "NO_ANSWER",
      note: null,
      staff: sara,
      at: "2027-01-02T09:00:00.000Z",
      dueAt: null,
    },
    {
      id: "f2",
      kind: "MEMBER",
      person: { id: "m1", name: "أحمد حسن", memberNo: 12 },
      channel: "WHATSAPP",
      result: "INTERESTED",
      note: "يريد التجديد",
      staff: sara,
      at: "2027-01-02T08:00:00.000Z",
      dueAt: null,
    },
  ],
  total: 2,
  page: 1,
  pageSize: 50,
  summary: {
    withResult: 2,
    reached: 1,
    results: [
      { result: "NO_ANSWER", count: 1 },
      { result: "INTERESTED", count: 1 },
    ],
  },
  staff: [sara],
};
const templates: Templates = {
  templates: [
    {
      id: "t1",
      situation: "GENERAL",
      title: "نص عام",
      body: "مرحباً {name}",
      isActive: true,
      sortOrder: 1,
      updatedAt: "2027-01-02T08:00:00.000Z",
    },
    {
      id: "t2",
      situation: "NEW_LEAD",
      title: "ترحيب",
      body: "أهلاً {first_name}، معك {staff} من {club}",
      isActive: true,
      sortOrder: 2,
      updatedAt: "2027-01-02T08:00:00.000Z",
    },
  ],
  actions: { manage: true },
};
const sequences: Sequences = { sequences: [], actions: { manage: true } };
const none = { onTime: 0, late: 0, missed: 0, waiting: 0 };
const onTime: OnTime = {
  branchId: "b1",
  from: "2027-01-01",
  to: "2027-01-02",
  graceDays: 1,
  goalPercent: 90,
  total: { onTime: 3, late: 1, missed: 0, waiting: 2 },
  percent: 75,
  rows: [
    {
      staff: sara,
      leads: { ...none, onTime: 1, late: 1 },
      members: { ...none, onTime: 2, waiting: 2 },
      percent: 75,
    },
  ],
  ownOnly: false,
};
const answer = (path: string): unknown => {
  if (path.startsWith("/follow-up/contacts")) return log;
  if (path.startsWith("/follow-up/templates")) return templates;
  if (path.startsWith("/follow-up/sequences")) return sequences;
  if (path.startsWith("/follow-up/on-time")) return onTime;
  return { runs: [] };
};

type Init = { method?: string; body?: unknown };
const sent = () =>
  mocks.apiRequest.mock.calls
    .filter(([, init]) => (init as Init | undefined)?.method)
    .map(([url, init]) => ({ url: url as string, ...(init as Init) }));
const asked = () => mocks.apiRequest.mock.calls.map(([path]) => String(path));

let root: Root | null = null;
async function show(screen: ReactElement): Promise<HTMLElement> {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(screen));
  await act(async () => {
    await Promise.resolve();
  });
  return container;
}
const press = (text: string) =>
  act(async () => {
    const found = [...document.querySelectorAll("button")].find(
      (one) => one.textContent?.trim() === text,
    );
    if (!found) throw new Error(`no button: ${text}`);
    found.click();
  });
/** Writes into the field whose label starts with these words. */
const fill = (label: string, value: string) =>
  act(async () => {
    const found = [...document.querySelectorAll("label")].find((one) =>
      one.textContent?.trim().startsWith(label),
    );
    const field =
      found?.control ?? found?.querySelector("input, select, textarea");
    if (!field) throw new Error(`no field: ${label}`);
    const kind =
      field instanceof HTMLSelectElement
        ? HTMLSelectElement
        : field instanceof HTMLTextAreaElement
          ? HTMLTextAreaElement
          : HTMLInputElement;
    Object.getOwnPropertyDescriptor(kind.prototype, "value")?.set?.call(
      field,
      value,
    );
    field.dispatchEvent(
      new Event(kind === HTMLSelectElement ? "change" : "input", {
        bubbles: true,
      }),
    );
  });

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  for (const mock of [mocks.apiRequest, mocks.notify, mocks.can])
    mock.mockReset();
  mocks.hidden.list = "";
  mocks.required.list = "";
  mocks.can.mockReturnValue(true);
  mocks.apiRequest.mockImplementation(async (path: string) => answer(path));
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  document.body.replaceChildren();
});

describe("FOLLOW-UP-01 the calls page", () => {
  it("lists every contact with what came of it, and narrows the list", async () => {
    const screen = await show(<CallsPage isArabic />);
    const rows = [...screen.querySelectorAll("tbody tr")].map(
      (row) => row.textContent ?? "",
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]).toContain("منى علي");
    expect(rows[0]).toContain("لم يرد");
    expect(rows[1]).toContain("يريد التجديد");
    expect(screen.querySelector("tbody a")?.getAttribute("href")).toBe(
      "#/members/m1",
    );
    expect(screen.textContent).toContain("تم الحديث مع 1 من 2");
    await fill("النتيجة", "NO_ANSWER");
    expect(asked().at(-1)).toContain("result=NO_ANSWER");
    expect(asked().at(-1)).toContain("branchId=b1");
  });

  it("shows the tabs that the role and Settings leave", async () => {
    const tabs = () =>
      [...document.querySelectorAll('[role="tab"]')].map(
        (tab) => tab.textContent,
      );
    await show(<CallsPage isArabic />);
    expect(tabs()).toEqual([
      "السجل",
      "النصوص الجاهزة",
      "خطوات المتابعة",
      "الالتزام",
      "قمع المبيعات",
    ]);
    await act(async () => root?.unmount());
    mocks.can.mockImplementation((code: string) => code === "lead.manage");
    mocks.hidden.list = "templates";
    await show(<CallsPage isArabic />);
    expect(tabs()).toEqual(["السجل", "خطوات المتابعة", "الالتزام"]);
  });

  it("shows the ready texts as they will read, and adds the suggested ones to an empty list", async () => {
    const screen = await show(<CallsPage isArabic />);
    await press("النصوص الجاهزة");
    expect(screen.textContent).toContain("أهلاً أحمد، معك سارة من فرع الرياض");
    await act(async () => root?.unmount());
    mocks.apiRequest.mockImplementation(async (path: string) =>
      path === "/follow-up/templates"
        ? { ...templates, templates: [] }
        : answer(path),
    );
    await show(<CallsPage isArabic />);
    await press("النصوص الجاهزة");
    await press("إضافة نصوص مقترحة");
    expect(sent()).toEqual([
      { url: "/follow-up/templates/starters", method: "POST" },
    ]);
  });

  it("never leaves the figures of one period under another that was refused", async () => {
    const screen = await show(<CallsPage isArabic />);
    await press("الالتزام");
    expect(screen.querySelectorAll("tbody tr")).toHaveLength(1);
    mocks.apiRequest.mockImplementation(async (path: string) => {
      if (path.startsWith("/follow-up/on-time"))
        throw new ApiError("The period is a year at most", 400);
      return answer(path);
    });
    await fill("من تاريخ", "2020-01-01");
    expect(screen.textContent).toContain("اختر فترة لا تزيد على سنة");
    expect(screen.querySelectorAll("tbody tr")).toHaveLength(0);
  });

  it("writes the steps, and refuses days that go back", async () => {
    await show(<CallsPage isArabic />);
    await press("خطوات المتابعة");
    await press("كتابة الخطوات الأولى");
    await fill("الاسم", "استفسار جديد");
    await fill("بعد كم يوم من البدء", "9");
    await press("حفظ");
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain(
      "لا تسبق خطوة ما قبلها",
    );
    expect(sent()).toEqual([]);
    await fill("بعد كم يوم من البدء", "1");
    await press("حفظ");
    const step = (afterDays: number, channel: string) => ({
      afterDays,
      channel,
      templateId: null,
      note: null,
    });
    expect(sent()).toEqual([
      {
        url: "/follow-up/sequences",
        method: "POST",
        body: {
          branchId: null,
          name: "استفسار جديد",
          audience: "LEAD",
          starts: "MANUAL",
          isActive: true,
          steps: [step(1, "CALL"), step(2, "WHATSAPP"), step(5, "CALL")],
        },
      },
    ]);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it("says who keeps to the days, with the goal and the days of grace of the branch", async () => {
    const screen = await show(<CallsPage isArabic />);
    await press("الالتزام");
    expect(screen.textContent).toContain("تمت في موعدها 3 من 4");
    expect(screen.textContent).toContain("المطلوب في هذا الفرع 90%");
    expect(screen.textContent).toContain("خلال يوم بعده");
    expect(screen.querySelector("tbody tr")?.textContent).toContain("75%");
  });
});

describe("FOLLOW-UP-01 recording a contact", () => {
  const form = (over: Partial<Parameters<typeof ContactForm>[0]> = {}) => {
    const onSave = vi.fn(async () => undefined);
    return {
      onSave,
      screen: (
        <ContactForm
          isArabic
          onCancel={() => undefined}
          onSave={onSave}
          person="منى علي"
          phone="+249 913 000101"
          situation="NEW_LEAD"
          {...over}
        />
      ),
    };
  };

  it("opens WhatsApp with the chosen text, and keeps that a message was sent", async () => {
    const { onSave, screen } = form();
    const view = await show(screen);
    // The texts of the situation come first.
    const options = [...view.querySelectorAll("select option")].map(
      (one) => one.textContent,
    );
    expect(options).toEqual(["بلا نص", "استفسار جديد: ترحيب", "عام: نص عام"]);
    await fill("نص جاهز", "t2");
    const link = view.querySelector<HTMLAnchorElement>(
      'a[href^="https://wa.me/"]',
    );
    expect(link?.href).toBe(
      `https://wa.me/249913000101?text=${encodeURIComponent("أهلاً منى، معك سارة من فرع الرياض")}`,
    );
    expect(view.querySelector('a[href^="tel:"]')?.getAttribute("href")).toBe(
      "tel:+249913000101",
    );
    link?.addEventListener("click", (event) => event.preventDefault());
    await act(async () => link?.click());
    await press("حفظ التواصل");
    expect(onSave).toHaveBeenCalledWith({
      channel: "WHATSAPP",
      result: "MESSAGE_SENT",
    });
  });

  it("asks for a result or a note, and for both where Settings require them", async () => {
    const { onSave, screen } = form();
    const view = await show(screen);
    await press("حفظ التواصل");
    expect(view.textContent).toContain("اختر نتيجة التواصل أو اكتب ملاحظة");
    mocks.required.list = "result note";
    await press("رد وتحدثنا");
    await press("حفظ التواصل");
    expect(view.textContent).toContain("اكتب ملاحظة عن التواصل");
    expect(onSave).not.toHaveBeenCalled();
    await fill("ملاحظة", "تريد باقة شهر");
    await fill("الموعد القادم", "2027-01-10T10:00");
    await press("حفظ التواصل");
    expect(onSave).toHaveBeenCalledWith({
      channel: "CALL",
      result: "ANSWERED",
      note: "تريد باقة شهر",
      next: new Date("2027-01-10T10:00").toISOString(),
    });
  });

  it("closes a planned contact without a word, and shows no number to whoever may not see it", async () => {
    const { onSave, screen } = form({
      mayBeEmpty: true,
      phone: null,
      planned: { channel: "VISIT" },
    });
    const view = await show(screen);
    expect(view.querySelector("a")).toBeNull();
    await press("حفظ التواصل");
    expect(onSave).toHaveBeenCalledWith({ channel: "VISIT" });
  });

  it("keeps what was written when the server refuses", async () => {
    const onSave = vi.fn(async () => {
      throw new ApiError("Lead is closed", 409);
    });
    const view = await show(form({ onSave }).screen);
    await press("مهتم");
    await press("حفظ التواصل");
    expect(view.textContent).toContain("أُغلق هذا العميل");
    expect(view.querySelector('button[aria-pressed="true"]')).not.toBeNull();
  });
});

describe("FOLLOW-UP-01 words", () => {
  it("fills in what it knows and leaves the rest to be noticed", () => {
    expect(fillText("أهلاً {first_name} {nmae}", { first_name: "منى" })).toBe(
      "أهلاً منى {nmae}",
    );
  });

  it("counts days the way they are said", () => {
    expect([0, 1, 2, 5, 14].map((days) => afterText(days, true))).toEqual([
      "في اليوم نفسه",
      "بعد يوم",
      "بعد يومين",
      "بعد 5 أيام",
      "بعد 14 يوماً",
    ]);
    expect([0, 1, 3].map((days) => afterText(days, false))).toEqual([
      "The same day",
      "After 1 day",
      "After 3 days",
    ]);
  });

  it("says a refusal in Arabic when it knows it", () => {
    expect(followUpError(new ApiError("Text not found", 404), true, "x")).toBe(
      "هذا النص لم يعد موجوداً.",
    );
    expect(followUpError(new ApiError("Text not found", 404), false, "x")).toBe(
      "Text not found",
    );
    expect(followUpError("?", true, "x")).toBe("x");
  });
});
