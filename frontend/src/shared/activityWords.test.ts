import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ACTIVITY_WORDS,
  activitySection,
  activityText,
  recordKindText,
} from "./activityWords";
import { APP_ICONS } from "./ui/AppIcon";

// The server's own files, seen from the frontend folder or from the root of the repository.
const SERVER = [
  resolve(process.cwd(), "..", "src"),
  resolve(process.cwd(), "src"),
].find((path) => existsSync(join(path, "audit", "audit.service.ts")));

function serverFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return serverFiles(path);
    return entry.endsWith(".ts") && !entry.endsWith(".spec.ts") ? [path] : [];
  });
}

/** Every code the server writes into the audit log: after `action:`, or given to a service's own record helper. */
function recordedActions(): string[] {
  if (!SERVER) return [];
  const codes = new Set<string>();
  for (const file of serverFiles(SERVER)) {
    const places =
      readFileSync(file, "utf8").match(
        /\baction: *[^,\n]*|record\((?:tx|this\.prisma), staff, [^,\n]*/g,
      ) ?? [];
    for (const place of places)
      for (const code of place.match(/'[A-Z]+(?:_[A-Z]+)+'/g) ?? [])
        codes.add(code.slice(1, -1));
  }
  return [...codes].sort();
}

describe("what happened, in words (APPLE-06)", () => {
  it("has Arabic and English words for every step the server records", () => {
    const actions = recordedActions();
    expect(actions.length).toBeGreaterThan(150);
    expect(actions.filter((action) => !ACTIVITY_WORDS[action])).toEqual([]);
  });

  it("gives every step the drawing of a section that exists", () => {
    for (const action of Object.keys(ACTIVITY_WORDS)) {
      expect(APP_ICONS[activitySection(action)], action).toBeDefined();
      expect(activitySection(action), action).not.toBe("audit");
    }
  });

  it("keeps the code of a step it does not know", () => {
    expect(activityText("MEMBER_UPDATED", true)).toBe("تعديل بيانات عضو");
    expect(activityText("SOMETHING_NEW", true)).toBe("SOMETHING_NEW");
    expect(activitySection("SOMETHING_NEW")).toBe("audit");
    expect(recordKindText("member", false)).toBe("Member");
    expect(recordKindText("unknown_kind", false)).toBe("unknown_kind");
  });
});
