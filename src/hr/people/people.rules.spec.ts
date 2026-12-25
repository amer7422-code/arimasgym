import { reachesPerson } from "./announcements.service";
import {
  addMonths,
  canMoveApplicant,
  decodeHrFile,
  documentAttention,
  documentState,
  trainingState,
  warningCounts,
} from "./people.rules";

const pdf = Buffer.from("%PDF-1.7 a small file").toString("base64");

describe("HR-PEOPLE-09 rules", () => {
  it("keeps a file only when its content is what it says it is", () => {
    const good = decodeHrFile({
      name: "C:\\papers\\cv.pdf",
      contentType: "application/pdf",
      dataBase64: pdf,
    });
    expect(good).toMatchObject({ ok: true, fileName: "cv.pdf" });
    expect(
      decodeHrFile({
        name: "cv.png",
        contentType: "image/png",
        dataBase64: pdf,
      }),
    ).toEqual({
      ok: false,
      reason: "The file content does not match its declared type",
    });
    expect(
      decodeHrFile({
        name: "page.html",
        contentType: "text/html",
        dataBase64: pdf,
      }).ok,
    ).toBe(false);
    expect(
      decodeHrFile({
        name: "cv.pdf",
        contentType: "application/pdf",
        dataBase64: "not base64!",
      }).ok,
    ).toBe(false);
    const big = Buffer.concat([Buffer.from("%PDF-"), Buffer.alloc(3_000_000)]);
    expect(
      decodeHrFile({
        name: "big.pdf",
        contentType: "application/pdf",
        dataBase64: big.toString("base64"),
      }),
    ).toEqual({ ok: false, reason: "The file is larger than 3 MB" });
  });

  it("moves an applicant to any other stage until they are hired", () => {
    expect(canMoveApplicant("NEW", "OFFER")).toBe(true);
    expect(canMoveApplicant("REJECTED", "INTERVIEW")).toBe(true);
    expect(canMoveApplicant("OFFER", "OFFER")).toBe(false);
    expect(canMoveApplicant("HIRED", "REJECTED")).toBe(false);
  });

  it("calls a document ending when 30 days or less are left", () => {
    expect(documentState(null, "2026-12-25")).toBe("VALID");
    expect(documentState("2026-12-24", "2026-12-25")).toBe("EXPIRED");
    expect(documentState("2026-12-25", "2026-12-25")).toBe("EXPIRING");
    expect(documentState("2027-01-24", "2026-12-25")).toBe("EXPIRING");
    expect(documentState("2027-01-25", "2026-12-25")).toBe("VALID");
  });

  it("lets a renewed document silence the old one", () => {
    const types = [
      { id: "card", isRequired: true },
      { id: "health", isRequired: true },
      { id: "passport", isRequired: false },
    ];
    expect(
      documentAttention(
        [
          { typeId: "card", expiresOn: "2026-01-01" },
          { typeId: "card", expiresOn: "2030-01-01" },
        ],
        types,
        "2026-12-25",
      ),
    ).toEqual({ missing: ["health"], expiring: [], expired: [] });
    expect(
      documentAttention(
        [
          { typeId: "card", expiresOn: "2026-12-30" },
          { typeId: "health", expiresOn: "2026-01-01" },
        ],
        types,
        "2026-12-25",
      ),
    ).toEqual({ missing: [], expiring: ["card"], expired: ["health"] });
  });

  it("adds months and stays inside the month", () => {
    expect(addMonths("2026-12-25", 12)).toBe("2027-12-25");
    expect(addMonths("2027-01-31", 1)).toBe("2027-02-28");
    expect(addMonths("2026-11-30", 3)).toBe("2027-02-28");
  });

  it("names where a training stands", () => {
    const row = {
      status: "ASSIGNED",
      dueOn: "2026-12-24",
      reportedAt: null,
      validUntil: null,
    };
    expect(trainingState(row, "2026-12-24")).toBe("ASSIGNED");
    expect(trainingState(row, "2026-12-25")).toBe("OVERDUE");
    expect(
      trainingState({ ...row, reportedAt: new Date() }, "2026-12-25"),
    ).toBe("REPORTED");
    const done = { ...row, status: "COMPLETED", validUntil: "2026-12-24" };
    expect(trainingState(done, "2026-12-24")).toBe("COMPLETED");
    expect(trainingState(done, "2026-12-25")).toBe("LAPSED");
    expect(trainingState({ ...row, status: "CANCELLED" }, "2026-12-25")).toBe(
      "CANCELLED",
    );
  });

  it("counts a warning through its last day, and never a withdrawn one", () => {
    expect(
      warningCounts({ status: "ISSUED", endsOn: "2026-12-25" }, "2026-12-25"),
    ).toBe(true);
    expect(
      warningCounts({ status: "ISSUED", endsOn: "2026-12-24" }, "2026-12-25"),
    ).toBe(false);
    expect(
      warningCounts({ status: "ISSUED", endsOn: null }, "2030-01-01"),
    ).toBe(true);
    expect(
      warningCounts({ status: "WITHDRAWN", endsOn: null }, "2026-12-25"),
    ).toBe(false);
  });

  it("sends an announcement to everybody, or to the classifications named", () => {
    expect(reachesPerson([], [])).toBe(true);
    expect(reachesPerson(["TRAINER"], ["TRAINER", "SALES"])).toBe(true);
    expect(reachesPerson(["TRAINER"], ["SALES"])).toBe(false);
  });
});
