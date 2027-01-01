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
  fieldRequired: () => false,
}));
vi.mock("../../shared/ui/ConfirmDialog", () => ({
  askConfirm: mocks.askConfirm,
  askText: mocks.askText,
}));
vi.mock("../../shared/ui/Toast", () => ({ notify: mocks.notify }));

import MyRecordsBanner from "./MyRecordsBanner";
import MyRecordsSection from "./MyRecordsSection";
import PeoplePage from "./PeoplePage";
import {
  documentsCsv,
  fileProblem,
  startHire,
  takeHire,
  type DocumentsOverview,
  type MyRecords,
} from "./peopleShared";

const empty = { items: [], total: 0, page: 1, pageSize: 20 };
const opening = {
  id: "o1",
  branchId: "b1",
  title: "مدرب",
  classification: "TRAINER",
  positions: 2,
  description: null,
  closesOn: null,
  status: "OPEN",
  createdAt: "2026-12-25T08:00:00.000Z",
  stages: {
    NEW: 1,
    INTERVIEW: 0,
    OFFER: 0,
    HIRED: 1,
    REJECTED: 0,
    WITHDRAWN: 0,
  },
};
const applicant = {
  id: "a1",
  openingId: "o1",
  openingTitle: "مدرب",
  branchId: "b1",
  fullName: "سارة",
  phone: "0912000111",
  email: null,
  source: null,
  note: null,
  stage: "NEW",
  interviewAt: null,
  rating: null,
  cv: null,
  employeeProfileId: null,
  createdAt: "2026-12-25T08:00:00.000Z",
  stageChangedAt: "2026-12-25T08:00:00.000Z",
  history: [],
  actions: { edit: true, hire: true, createEmployeeFile: true },
};
const records: MyRecords = {
  employeeProfileId: "e1",
  today: "2026-12-25",
  announcements: [
    {
      id: "n1",
      branchName: "الفرع الرئيسي",
      title: "اجتماع",
      body: "السبت",
      mustRead: true,
      createdAt: "2026-12-25T08:00:00.000Z",
      readAt: null,
    },
  ],
  warnings: [],
  training: [],
  documents: [],
  waiting: { announcements: 1, warnings: 0, training: 0 },
};
let mine = records;

let root: Root | undefined;
let container: HTMLDivElement | undefined;

beforeEach(() => {
  mocks.hidden.list = "";
  mine = records;
  for (const mock of [
    mocks.apiRequest,
    mocks.askConfirm,
    mocks.askText,
    mocks.notify,
    mocks.can,
  ])
    mock.mockReset();
  mocks.can.mockReturnValue(true);
  mocks.apiRequest.mockImplementation(async (path: string, init?: Init) => {
    if (init?.method === "POST") {
      if (path === "/hr/my-records/announcements/n1/read") {
        mine = {
          ...records,
          announcements: records.announcements.map((a) => ({
            ...a,
            readAt: "2026-12-25T09:00:00.000Z",
          })),
          waiting: { announcements: 0, warnings: 0, training: 0 },
        };
        return undefined;
      }
      if (path === "/hr/applicants/a1/hire")
        return {
          ...applicant,
          stage: "HIRED",
          employeeProfileId: "e9",
          actions: { edit: true, hire: false, createEmployeeFile: false },
        };
      return {};
    }
    if (path.startsWith("/hr/openings")) return [opening];
    if (path.startsWith("/hr/applicants?"))
      return { ...empty, items: [applicant], total: 1 };
    if (path === "/hr/applicants/a1") return applicant;
    if (path.startsWith("/hr/warnings/staff"))
      return [{ employeeProfileId: "e1", fullName: "أحمد", title: "مدرب" }];
    if (path.startsWith("/hr/warnings?")) return empty;
    if (path === "/hr/my-records") return mine;
    throw new Error(`unexpected ${path}`);
  });
});
afterEach(() => {
  if (root) act(() => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
  takeHire();
});

const button = (text: string) =>
  Array.from(document.querySelectorAll("button")).find(
    (b) => b.textContent?.trim() === text,
  ) as HTMLButtonElement;
const field = <T extends HTMLElement>(label: string) => {
  const found = Array.from(document.querySelectorAll("label")).find((l) =>
    l.textContent?.trim().startsWith(label),
  );
  return document.getElementById(found?.htmlFor ?? "") as T;
};
async function fill(
  element: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement,
  value: string,
) {
  const proto =
    element instanceof HTMLSelectElement
      ? HTMLSelectElement.prototype
      : element instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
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
const click = (target: HTMLElement) => act(async () => target.click());

async function mount(element: ReactElement) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(element));
}

describe("HR-PEOPLE-09: the staff affairs page", () => {
  it("shows only the parts the reader may open and the settings keep", async () => {
    mocks.can.mockImplementation(
      (permission: string) => permission !== "hr.documents.read",
    );
    mocks.hidden.list = "training";
    await mount(<PeoplePage isArabic />);
    expect(button("التوظيف")).toBeDefined();
    expect(button("الإنذارات")).toBeDefined();
    expect(button("المستندات")).toBeUndefined();
    expect(button("التدريب")).toBeUndefined();
    expect(document.body.textContent).toContain("عُيّن 1 من 2");
  });

  it("hires an applicant into an employee file, or hands them to the add-staff page", async () => {
    await mount(<PeoplePage isArabic />);
    await click(button("التفاصيل"));
    await click(button("تعيين بحساب دخول"));
    expect(takeHire()).toMatchObject({
      applicantId: "a1",
      fullName: "سارة",
      title: "مدرب",
      classification: "TRAINER",
      branchId: "b1",
    });
    await click(button("تعيين بلا حساب دخول"));
    await click(button("تعيين"));
    expect(posts()).toEqual([
      ["/hr/applicants/a1/hire", expect.objectContaining({ title: "مدرب" })],
    ]);
    expect(document.body.textContent).toContain("فتح ملف الموظف");
  });

  it("sends a warning only once it says who and what", async () => {
    await mount(<PeoplePage isArabic />);
    await click(button("الإنذارات"));
    await click(button("إنذار جديد"));
    await click(button("إصدار الإنذار"));
    expect(posts()).toEqual([]);
    expect(document.body.textContent).toContain("اختر الموظف.");
    const people = Array.from(document.querySelectorAll("select")).find((s) =>
      Array.from(s.options).some((o) => o.value === "e1"),
    ) as HTMLSelectElement;
    await fill(people, "e1");
    await fill(field<HTMLTextAreaElement>("ما حدث"), "تأخر ثلاث مرات");
    await click(button("إصدار الإنذار"));
    expect(posts()).toEqual([
      [
        "/hr/warnings",
        expect.objectContaining({
          branchId: "b1",
          employeeProfileId: "e1",
          level: "VERBAL",
          reason: "تأخر ثلاث مرات",
        }),
      ],
    ]);
  });
});

describe("HR-PEOPLE-09: a person's own records", () => {
  it("keeps the line at the top until the announcement is read", async () => {
    await mount(
      <>
        <MyRecordsBanner isArabic />
        <MyRecordsSection isArabic />
      </>,
    );
    expect(document.body.textContent).toContain("إعلان تلزم قراءته");
    await click(button("قرأته"));
    expect(posts()).toEqual([
      ["/hr/my-records/announcements/n1/read", undefined],
    ]);
    expect(document.body.textContent).not.toContain("إعلان تلزم قراءته");
  });
});

describe("HR-PEOPLE-09: helpers", () => {
  it("hands an applicant over once", () => {
    startHire({
      applicantId: "a1",
      fullName: "سارة",
      phone: "0912",
      email: null,
      title: "مدرب",
      classification: "TRAINER",
      branchId: "b1",
    });
    expect(takeHire()?.applicantId).toBe("a1");
    expect(takeHire()).toBeNull();
  });

  it("refuses other kinds of file and big ones before sending", () => {
    expect(fileProblem({ type: "text/html", size: 10 }, false)).toContain(
      "PDF",
    );
    expect(
      fileProblem({ type: "application/pdf", size: 3_000_001 }, false),
    ).toContain("3 MB");
    expect(
      fileProblem({ type: "application/pdf", size: 3_000_000 }, false),
    ).toBeNull();
  });

  it("lists what is missing beside what is there", () => {
    const type = {
      id: "t1",
      nameAr: "بطاقة",
      nameEn: "ID card",
      isRequired: true,
      hasExpiry: true,
      isActive: true,
    };
    const overview = {
      branchId: "b1",
      today: "2026-12-25",
      types: [type],
      rows: [
        {
          employee: { employeeProfileId: "e1", fullName: "Ahmed" },
          documents: [],
          attention: { missing: ["t1"], expiring: [], expired: [] },
        },
      ],
    } as unknown as DocumentsOverview;
    expect(documentsCsv(overview, false)).toContain("Missing");
  });
});
