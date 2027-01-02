import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * APPLE-08. Owner, 24 Dec: "اجعل كل الشاشات المستقبلية تضاف اليها اشكال و رموز و ارشادات و ايقونات ابل تلقائيا" (make every
 * future screen get Apple's shapes, symbols, guidance and icons automatically). Most of it comes from the stylesheets,
 * which style plain HTML. This test holds the few things a screen has to ask for itself. When it fails on a new screen,
 * use the shared part that the message names; docs/features/APPLE-DESIGN-FOR-NEW-SCREENS.md shows each one.
 */

const SRC = [
  resolve(process.cwd(), "src"),
  resolve(process.cwd(), "frontend", "src"),
].find((path) =>
  existsSync(join(path, "shared", "ui", "PageIcon.tsx")),
) as string;

function screens(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return screens(path);
    return entry.endsWith(".tsx") && !entry.endsWith(".test.tsx") ? [path] : [];
  });
}

const FILES = screens(join(SRC, "features")).map((path) => ({
  name: path.slice(SRC.length + 1).replaceAll("\\", "/"),
  text: readFileSync(path, "utf8"),
}));

const inputsOf = (text: string, type: string): string[] =>
  (
    text.match(/(?:<Stepper[^>]*>\s*)?<input\b(?:(?!\/>)[\s\S])*?\/>/g) ?? []
  ).filter((tag) => tag.includes(`type="${type}"`));

/** Files that hold more of something than the list allows. A list never grows on its own: each entry says why. */
function offenders(
  count: (text: string) => number,
  allowed: Readonly<Record<string, number>>,
): string[] {
  return FILES.filter(
    ({ name, text }) => count(text) > (allowed[name] ?? 0),
  ).map(({ name }) => name);
}

/** Pages whose title already stands beside a mark of its own, or is not a page's title at all. */
const TITLES_WITH_THEIR_OWN_MARK: Readonly<Record<string, number>> = {
  "features/attendance/AttendanceAnalyticsPage.tsx": 1, // the printed copy; the page itself uses PageHeader
  "features/dashboard/WelcomeHero.tsx": 2, // the greeting
  "features/hr/EmployeeFilePage.tsx": 1, // the person's circle
  "features/invoices/InvoicePaper.tsx": 1, // the printed invoice
  "features/members/AddMemberPage.tsx": 1,
  "features/settings/SettingsPage.tsx": 1,
  "features/staff/StaffCreatePage.tsx": 1,
  "features/store/CategoriesPage.tsx": 1,
  "features/store/OrdersPage.tsx": 1,
  "features/store/PosPage.tsx": 1,
  "features/store/ProductsPage.tsx": 1,
};

/** Whole numbers with no less and more buttons: a narrow table cell, or a number a person knows and types at once. */
const NUMBERS_TYPED_AT_ONCE: Readonly<Record<string, number>> = {
  "features/hr/LeavesPage.tsx": 1,
  "features/members/EnrollmentExtras.tsx": 1,
  "features/packages/PackagesPage.tsx": 1,
};

/** Ticks that choose several from a list, agree to a step or narrow a list. Turning something on or off is a switch. */
const TICKS_THAT_CHOOSE: Readonly<Record<string, number>> = {
  "features/finance/EntryPicker.tsx": 1,
  "features/hr/ShiftRotationPage.tsx": 1,
  "features/leads/LeadsPage.tsx": 1,
  "features/members/ExpiringSubscriptionsPage.tsx": 1,
  "features/members/FollowUpsPage.tsx": 1,
  "features/members/SubscriptionsPanel.tsx": 1,
  "features/packages/ChangeSettingsPanel.tsx": 2,
  "features/packages/PackageForm.tsx": 1,
  "features/packages/SubscriptionSettingsPage.tsx": 1,
  "features/roles/RolesPage.tsx": 1,
  "features/services/NewBookingModal.tsx": 1,
  "features/services/SpecialistsModal.tsx": 1,
  "features/staff/StaffDirectoryPage.tsx": 1,
  "features/staff/StaffTeamsPanel.tsx": 2,
  "features/store/OrdersPage.tsx": 1,
  "features/tasks/TaskDetail.tsx": 1, // the steps of a task
  "features/tasks/TaskList.tsx": 1, // finishes a task from the list
  "features/trainers/TrainerMembersPanel.tsx": 1,
  "features/whatsapp/WhatsappDailySummaryCard.tsx": 1,
  "features/whatsapp/WhatsappTemplatesPage.tsx": 1,
};

describe("APPLE-08 every screen, today and later", () => {
  it("finds the screens", () => {
    expect(FILES.length).toBeGreaterThan(80);
  });

  it('opens each page with a title: <PageHeader icon="…">, or an <h1> that starts with <PageIcon>', () => {
    const untitled = FILES.filter(
      ({ name, text }) =>
        name.endsWith("Page.tsx") &&
        name !== "features/dashboard/DashboardPage.tsx" &&
        !/<h1|<PageHeader/.test(text),
    ).map(({ name }) => name);
    expect(untitled).toEqual([]);
  });

  it("puts the section icon before the title (shared/ui/PageIcon.tsx)", () => {
    expect(
      offenders(
        (text) => (text.match(/<h1[^>]*>(?!<PageIcon)/g) ?? []).length,
        TITLES_WITH_THEIR_OWN_MARK,
      ),
    ).toEqual([]);
  });

  it("puts less and more buttons beside a whole number (shared/ui/Stepper.tsx)", () => {
    const plain = (text: string) =>
      inputsOf(text, "number").filter(
        (tag) =>
          !tag.startsWith("<Stepper") &&
          !tag.includes('inputMode="decimal"') &&
          !tag.includes("step="),
      ).length;
    expect(offenders(plain, NUMBERS_TYPED_AT_ONCE)).toEqual([]);
  });

  it('turns things on and off with a switch (role="switch", or shared/ui/SettingToggleRow.tsx)', () => {
    const ticks = (text: string) =>
      inputsOf(text, "checkbox").filter((tag) => !tag.includes('role="switch"'))
        .length;
    expect(offenders(ticks, TICKS_THAT_CHOOSE)).toEqual([]);
  });

  it("asks with the shared window and not the browser's own (askConfirm and askText)", () => {
    expect(
      offenders(
        (text) =>
          (text.match(/window\.(?:confirm|alert|prompt)\(/g) ?? []).length,
        {},
      ),
    ).toEqual([]);
  });

  it("writes money as 10,000.00 (formatCurrency and formatAmount in shared/formatters.ts)", () => {
    // An amount beside its currency with nothing between them but a space: {sale.total} {sale.currency}
    const bare =
      /\{(?:(?!format|money|amount\()[^{}`])*\b(?:amount|price|total|subtotal|balance|due|paid|fee|net|revenue|\w+(?:Total|Cash|Float|Price|Amount))\} \$?\{[^{}]*urrency\b[^{}]*\}/g;
    expect(offenders((text) => (text.match(bare) ?? []).length, {})).toEqual(
      [],
    );
  });

  it("keeps its lists of exceptions honest: a file that is gone leaves the list", () => {
    const names = new Set(FILES.map(({ name }) => name));
    const listed = [
      TITLES_WITH_THEIR_OWN_MARK,
      NUMBERS_TYPED_AT_ONCE,
      TICKS_THAT_CHOOSE,
    ].flatMap((list) => Object.keys(list));
    expect(listed.filter((name) => !names.has(name))).toEqual([]);
  });
});

describe("APPLE-08 what plain HTML gets by itself", () => {
  const css = readFileSync(join(SRC, "shared", "ui", "appleParts.css"), "utf8");
  const main = readFileSync(join(SRC, "main.tsx"), "utf8");

  it("is loaded after the symbols and before the dark look", () => {
    expect(main.indexOf("appleParts.css")).toBeGreaterThan(
      main.indexOf("appleSymbols.css"),
    );
    expect(main.indexOf("appleParts.css")).toBeLessThan(
      main.indexOf("appleDark.css"),
    );
  });

  it("draws lists, date fields, ticks and the waiting mark with no class of their own", () => {
    expect(css).toContain(
      '[data-accent-mode="liquid"] select:not([multiple], [size]) {',
    );
    expect(css).toContain("::-webkit-calendar-picker-indicator {");
    expect(css).toContain(
      'input[type="checkbox"]:not([role="switch"], .kit-switch, .sr-only) {',
    );
    expect(css).toContain(
      "svg.animate-spin:is(.lucide-loader-circle, .lucide-loader2) {",
    );
  });

  it("gives the arrows of a list to the side where the words end, in both directions", () => {
    expect(css).toContain("background-position: right 0.75rem center;");
    expect(css).toMatch(
      /:dir\(rtl\) \{ background-position: left 0\.75rem center; \}/,
    );
  });

  it("steps back for a person's own colours, paper, and less transparency", () => {
    expect(css).toContain("@media not (forced-colors: active)");
    expect(css).toMatch(/@media print \{ \.phone-tabs \{ display: none; \} \}/);
    expect(css).toMatch(
      /prefers-reduced-transparency: reduce\) \{ \.phone-tabs \{ background: #fff;/,
    );
  });
});
