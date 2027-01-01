import {
  duplicatePairs,
  normalizeName,
  pairKey,
  phoneTail,
  runningOverlap,
  type DuplicateCandidate,
} from "./member-merge.rules";

const member = (
  id: string,
  fullName: string,
  more: Partial<DuplicateCandidate> = {},
): DuplicateCandidate => ({
  id,
  fullName,
  phone: null,
  email: null,
  identityNumber: null,
  birthDate: null,
  ...more,
});
const days = (
  id: string,
  typeId: string,
  startDate: string,
  endDate: string,
) => ({
  id,
  typeId,
  startDate,
  endDate,
});

describe("SMALL-01 duplicate members", () => {
  it("reads one name and one number however they were typed", () => {
    expect(normalizeName("  أَحمد   فاطمة ")).toBe(normalizeName("احمد فاطمه"));
    expect(normalizeName("Mona ALI")).toBe("mona ali");
    expect(phoneTail("+249 912 345 678")).toBe(phoneTail("0912345678"));
    expect(phoneTail("12345")).toBeNull();
    expect(phoneTail(null)).toBeNull();
  });

  it("puts the most certain pairs first and gives every reason", () => {
    const pairs = duplicatePairs([
      member("a", "سارة أحمد", { phone: "+249912345678" }),
      member("b", "ساره احمد", { phone: "0912345678" }),
      member("c", "Mona Ali", { identityNumber: "x1" }),
      member("d", "Another Name", { identityNumber: "X1 " }),
      member("e", "سارة أحمد"),
    ]);
    expect(pairs[0]).toEqual({ aId: "c", bId: "d", reasons: ["IDENTITY"] });
    expect(pairs[1]).toEqual({
      aId: "a",
      bId: "b",
      reasons: ["PHONE", "NAME"],
    });
    expect(pairs.slice(2).map((pair) => pair.reasons)).toEqual([
      ["NAME"],
      ["NAME"],
    ]);
  });

  it("does not trust a single word, another birth date or a value many people share", () => {
    expect(duplicatePairs([member("a", "محمد"), member("b", "محمد")])).toEqual(
      [],
    );
    expect(
      duplicatePairs([
        member("a", "سارة أحمد", { birthDate: "1990-01-01" }),
        member("b", "سارة أحمد", { birthDate: "1995-01-01" }),
      ]),
    ).toEqual([]);
    const family = ["a", "b", "c", "d", "e", "f"].map((id) =>
      member(id, `Person ${id}`, { phone: "0912345678" }),
    );
    expect(duplicatePairs(family)).toEqual([]);
  });

  it("leaves out a pair somebody said is two people, whichever was named first", () => {
    const two = [
      member("a", "سارة أحمد", { phone: "0912345678" }),
      member("b", "هدى علي", { phone: "0912345678" }),
    ];
    expect(duplicatePairs(two)).toHaveLength(1);
    expect(duplicatePairs(two, new Set([pairKey("b", "a")]))).toEqual([]);
  });

  it("stops subscriptions of the same days, or only of the same type when the policy says so", () => {
    const kept = [days("1", "gym", "2027-01-01", "2027-01-30")];
    const same = [days("2", "gym", "2027-01-30", "2027-02-28")];
    const later = [days("3", "gym", "2027-01-31", "2027-02-28")];
    const other = [days("4", "pool", "2027-01-10", "2027-02-10")];
    expect(runningOverlap(kept, same, false)).toBe(true);
    expect(runningOverlap(kept, later, false)).toBe(false);
    expect(runningOverlap(kept, other, false)).toBe(true);
    expect(runningOverlap(kept, other, true)).toBe(false);
  });
});
