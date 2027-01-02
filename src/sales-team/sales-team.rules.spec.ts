import { chunksOf, placesBy, shareOut } from "./sales-team.rules";

describe("SALES-TEAM-01 rules", () => {
  it("puts two with the same share on one place, and the next after both", () => {
    const rows = [
      { name: "ج", percent: 40 },
      { name: "ب", percent: 90 },
      { name: "أ", percent: 90 },
      { name: "د", percent: 120 },
    ];
    expect(
      placesBy(rows, (row) => row).map(({ rank, row }) => [rank, row.name]),
    ).toEqual([
      [1, "د"],
      [2, "أ"],
      [2, "ب"],
      [4, "ج"],
    ]);
    expect(placesBy([], () => ({ percent: 0, name: "" }))).toEqual([]);
  });

  it("gives each customer to one person, in turn, whatever order they come in", () => {
    const shares = shareOut(["m3", "m1", "m2", "m1", "m3"], ["sara", "omar"]);
    expect([...shares].sort()).toEqual([
      ["m1", "sara"],
      ["m2", "omar"],
      ["m3", "sara"],
    ]);
    expect(shareOut(["m2", "m1", "m3"], ["sara", "omar"])).toEqual(shares);
    expect(shareOut(["m1"], []).size).toBe(0);
  });

  it("cuts a long list into parts that leave nothing out", () => {
    expect(chunksOf([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(chunksOf([])).toEqual([]);
  });
});
