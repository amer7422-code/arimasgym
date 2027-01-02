// @vitest-environment jsdom
import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  apiRequest: vi.fn(),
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
    branches: [
      { id: "b1", name: "الخرطوم" },
      { id: "b2", name: "أم درمان" },
    ],
    hasPermission: mocks.can,
    user: { id: "u1" },
  }),
}));
vi.mock("../../shared/liveSync/useAutoRefresh", () => ({
  useAutoRefresh: () => undefined,
}));
vi.mock("../../shared/screenLayout/screenLayouts", () => ({
  useScreenLayout: () => ({}),
  isShown: (_layout: unknown, _group: string, key: string) =>
    !mocks.hidden.list.split(" ").includes(key),
  fieldShown: () => true,
}));
vi.mock("../../shared/ui/Toast", () => ({ notify: mocks.notify }));

import { ApiError } from "../../api/client";
import {
  inboxError,
  lastLine,
  mergeMessages,
  type InboxConversation,
  type InboxList,
  type InboxMessage,
  type InboxSettings,
  type InboxThreadData,
} from "./inboxShared";
import { WhatsappInboxCard } from "./WhatsappInboxCard";
import WhatsappInboxPage from "./WhatsappInboxPage";

const guest: InboxConversation = {
  id: "c1",
  phone: "+249912000101",
  name: "منى علي",
  member: null,
  lead: null,
  account: { id: "w1", label: "الاستقبال" },
  branchId: null,
  status: "OPEN",
  assignedTo: null,
  waitingSince: "2027-01-02T08:00:00.000Z",
  late: true,
  lastMessage: {
    at: "2027-01-02T08:00:00.000Z",
    fromUs: false,
    kind: "TEXT",
    text: "كم سعر الاشتراك؟",
  },
};
const list: InboxList = {
  enabled: true,
  counts: { waiting: 1, mine: 0, open: 1 },
  items: [guest],
  page: 1,
  hasMore: false,
};
const asked: InboxMessage = {
  id: "m2",
  at: "2027-01-02T08:00:00.000Z",
  fromUs: false,
  kind: "TEXT",
  text: "كم سعر الاشتراك؟",
  sent: null,
};
const picture: InboxMessage = {
  id: "m1",
  at: "2027-01-02T07:59:00.000Z",
  fromUs: false,
  kind: "IMAGE",
  text: null,
  sent: null,
};
const automatic: InboxMessage = {
  id: "m0",
  at: "2027-01-01T07:00:00.000Z",
  fromUs: true,
  kind: "TEXT",
  text: "أهلاً بك في النادي",
  sent: { status: "SENT", reason: null, source: "AUTOMATION", by: null },
};
const conversation: InboxThreadData = {
  conversation: guest,
  messages: [automatic, picture, asked],
  hasMore: false,
  retentionDays: 90,
  sending: { connected: true, sentToday: 2, dailyLimit: 30, block: null },
  can: { reply: true, move: true },
  staff: [{ id: "u1", name: "سارة" }],
  texts: [{ id: "t1", name: "ترحيب", text: "أهلاً منى" }],
};
const settings: InboxSettings = {
  enabled: false,
  retentionDays: 90,
  replyMinutes: 60,
  conversations: 0,
};

let host: HTMLDivElement;
let root: Root;
let answer: InboxThreadData;
let found: InboxList;

const settle = () =>
  act(async () => {
    for (let turn = 0; turn < 6; turn += 1) await Promise.resolve();
  });
const draw = async (page: ReactElement) => {
  await act(async () => root.render(page));
  await settle();
};
const button = (text: string): HTMLButtonElement | undefined =>
  [...document.querySelectorAll("button")].find((one) =>
    one.textContent?.includes(text),
  );
const press = async (text: string) => {
  await act(async () => button(text)?.click());
  await settle();
};
const choice = (label: string): HTMLSelectElement | undefined =>
  [...document.querySelectorAll("select")].find((one) =>
    [...(one.labels ?? [])].some((words) => words.textContent?.includes(label)),
  );
async function fill(
  field: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null,
  value: string,
) {
  await act(async () => {
    if (!field) return;
    Object.getOwnPropertyDescriptor(
      Object.getPrototypeOf(field),
      "value",
    )?.set?.call(field, value);
    const kind = field instanceof HTMLSelectElement ? "change" : "input";
    field.dispatchEvent(new Event(kind, { bubbles: true }));
  });
  await settle();
}
const sentBodies = (method: string) =>
  mocks.apiRequest.mock.calls
    .filter(([, options]) => options?.method === method)
    .map(([path, options]) => [path, options.body]);

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  mocks.hidden.list = "";
  mocks.can.mockReturnValue(true);
  answer = conversation;
  found = list;
  mocks.apiRequest.mockImplementation(async (path: string) => {
    if (path === "/whatsapp/inbox/settings") return settings;
    if (path === "/leads") return { id: "l1" };
    return path.startsWith("/whatsapp/inbox/") ? answer : found;
  });
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
  vi.clearAllMocks();
});

describe("WA-010 words", () => {
  it("names what is not a text, and who wrote last", () => {
    expect(
      lastLine({ ...guest.lastMessage, kind: "AUDIO", text: null }, true),
    ).toBe("تسجيل صوتي");
    expect(
      lastLine(
        { ...guest.lastMessage, kind: "IMAGE", text: "إيصال", fromUs: true },
        false,
      ),
    ).toBe("Club: Picture: إيصال");
  });

  it("keeps each message once, the oldest first", () => {
    const answered = { ...asked, text: "x" };
    expect(
      mergeMessages([picture, asked], [answered, automatic]).map((one) => [
        one.id,
        one.text,
      ]),
    ).toEqual([
      ["m0", automatic.text],
      ["m1", null],
      ["m2", "x"],
    ]);
  });

  it("says a refusal in the reader's language", () => {
    const refusal = new ApiError(
      "This contact stopped the club's messages",
      422,
    );
    expect(inboxError(refusal, true, "x")).toContain("أوقف صاحب الرقم");
    expect(inboxError(refusal, false, "x")).toBe(refusal.message);
    expect(inboxError("?", true, "x")).toBe("x");
  });
});

describe("WA-010 page", () => {
  it("shows who waits, opens the conversation and answers", async () => {
    await draw(<WhatsappInboxPage isArabic />);
    expect(mocks.apiRequest).toHaveBeenCalledWith(
      "/whatsapp/inbox?branchId=b1&view=waiting",
    );
    expect(host.textContent).toContain("تأخر الرد");
    expect(host.textContent).toContain("فرعه غير معروف");

    await press("منى علي");
    const log = host.querySelector('[role="log"]');
    expect(log?.textContent).toContain("صورة");
    expect(log?.textContent).toContain("رسالة تلقائية");
    await fill(choice("نص جاهز") ?? null, "t1");
    const box = host.querySelector("textarea");
    expect(box?.value).toBe("أهلاً منى");
    await fill(box, "  الشهر بـ 100 ");
    await press("إرسال الرد");
    expect(sentBodies("POST")).toEqual([
      ["/whatsapp/inbox/c1/messages", { text: "الشهر بـ 100" }],
    ]);
    expect(host.querySelector("textarea")?.value).toBe("");
  });

  it("keeps the words when the answer is refused", async () => {
    await draw(<WhatsappInboxPage isArabic />);
    await press("منى علي");
    await fill(host.querySelector("textarea"), "مرحباً");
    mocks.apiRequest.mockRejectedValueOnce(
      new ApiError("This contact stopped the club's messages", 422),
    );
    await press("إرسال الرد");
    expect(host.textContent).toContain("أوقف صاحب الرقم رسائل النادي");
    expect(host.querySelector("textarea")?.value).toBe("مرحباً");
  });

  it("gives, moves and closes a conversation", async () => {
    await draw(<WhatsappInboxPage isArabic />);
    await press("منى علي");
    await fill(choice("من يتابعها") ?? null, "u1");
    await fill(choice("الفرع") ?? null, "b2");
    await press("إغلاق المحادثة");
    expect(sentBodies("PATCH")).toEqual([
      ["/whatsapp/inbox/c1", { assignedToId: "u1" }],
      ["/whatsapp/inbox/c1", { branchId: "b2" }],
      ["/whatsapp/inbox/c1", { status: "CLOSED" }],
    ]);
  });

  it("adds the contact to the leads with their number", async () => {
    await draw(<WhatsappInboxPage isArabic />);
    await press("منى علي");
    await press("إضافة عميل محتمل");
    const form = document.querySelector('[role="dialog"] form');
    await act(async () => {
      form?.dispatchEvent(
        new Event("submit", { bubbles: true, cancelable: true }),
      );
    });
    await settle();
    expect(sentBodies("POST")).toEqual([
      [
        "/leads",
        {
          branchId: "b1",
          fullName: "منى علي",
          phone: "+249912000101",
          source: "واتساب",
        },
      ],
    ]);
    // The server is asked to read the branch of the new lead.
    expect(sentBodies("PATCH")).toEqual([["/whatsapp/inbox/c1", {}]]);
  });

  it("says why nobody can answer, and hides what the settings switch off", async () => {
    answer = {
      ...conversation,
      sending: { ...conversation.sending, block: "NO_CONSENT" },
    };
    mocks.hidden.list = "automatic assign close addLead branch";
    await draw(<WhatsappInboxPage isArabic />);
    await press("منى علي");
    expect(host.querySelector("textarea")).toBeNull();
    expect(host.textContent).toContain("مضى أكثر من 24 ساعة");
    expect(host.querySelector('[role="log"]')?.textContent).not.toContain(
      "رسالة تلقائية",
    );
    expect(choice("من يتابعها")).toBeUndefined();
    expect(button("إغلاق المحادثة")).toBeUndefined();
    expect(button("إضافة عميل محتمل")).toBeUndefined();
  });

  it("only reads for whoever cannot answer", async () => {
    answer = {
      ...conversation,
      can: { reply: false, move: false },
      staff: [],
      texts: [],
    };
    await draw(<WhatsappInboxPage isArabic />);
    await press("منى علي");
    expect(host.querySelector('[role="log"]')?.textContent).toContain(
      "كم سعر الاشتراك؟",
    );
    expect(host.querySelector("textarea")).toBeNull();
    expect(button("إغلاق المحادثة")).toBeUndefined();
  });

  it("says that the inbox is off, with the way to turn it on only for whoever may", async () => {
    found = {
      ...list,
      enabled: false,
      items: [],
      counts: { waiting: 0, mine: 0, open: 0 },
    };
    await draw(<WhatsappInboxPage isArabic />);
    expect(host.textContent).toContain("الصندوق متوقف");
    expect(button("تشغيل الصندوق")).toBeTruthy();
    mocks.can.mockReturnValue(false);
    await draw(<WhatsappInboxPage isArabic key="desk" />);
    expect(button("تشغيل الصندوق")).toBeUndefined();
  });
});

describe("WA-010 settings card", () => {
  it("saves only numbers inside the limits", async () => {
    await draw(<WhatsappInboxCard isArabic />);
    const days = host.querySelector<HTMLInputElement>(
      'input[name="retentionDays"]',
    );
    await fill(days, "3");
    expect(host.textContent).toContain("اكتب عدداً من 7 إلى 365.");
    await press("حفظ إعدادات الصندوق");
    expect(sentBodies("PUT")).toEqual([]);
    await fill(days, "30");
    await press("حفظ إعدادات الصندوق");
    expect(sentBodies("PUT")).toEqual([
      [
        "/whatsapp/inbox/settings",
        { enabled: false, retentionDays: 30, replyMinutes: 60 },
      ],
    ]);
  });
});
