// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ apiRequest: vi.fn() }));
vi.mock("../../api/client", () => ({
  ApiError: class ApiError extends Error {},
  apiRequest: mocks.apiRequest,
}));
vi.mock("../../auth/AuthProvider", () => ({
  useAuth: () => ({
    branchId: "b1",
    branches: [{ id: "b1", name: "الفرع الرئيسي" }],
    hasPermission: () => true,
    isOwner: true,
    user: { id: "u1" },
  }),
}));

import { startHire } from "../people/peopleShared";
import StaffCreatePage from "./StaffCreatePage";

// HR-PEOPLE-09: hiring from an applicant.
let root: Root;
const box = <T extends HTMLElement>(name: string) =>
  document.querySelector(`[name="${name}"]`) as T;

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  document.body.innerHTML = "<div></div>";
  root = createRoot(document.body.firstElementChild as HTMLElement);
  mocks.apiRequest.mockImplementation(async (path: string) =>
    path.startsWith("/staff/role-access") ? { permissions: [] } : [],
  );
});
afterEach(async () => {
  await act(async () => root.unmount());
});

it("starts on the trainer role, and asks for the country code before saving", async () => {
  startHire({
    applicantId: "a1",
    fullName: "سارة",
    phone: "0912300401",
    email: null,
    title: "مدرب",
    classification: "TRAINER",
    branchId: "b1",
  });
  await act(async () => root.render(<StaffCreatePage isArabic />));
  expect(box<HTMLSelectElement>("role").value).toBe("TRAINER");
  await act(async () =>
    document
      .querySelector("form")!
      .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })),
  );
  expect(document.body.textContent).toContain("اكتب الهاتف مع رمز الدولة");
  expect(
    mocks.apiRequest.mock.calls.some(([path]) => path === "/staff"),
  ).toBe(false);
});
