import { nameKey, readLibraryFile } from "./library-import";

const none = new Set<string>();

describe("FIT-PLANS-02: the library from a CSV file", () => {
  it("reads meals with Arabic times and rounds decimals", () => {
    const file = readLibraryFile(
      "MEAL",
      "name,time,calories,protein_g,contains\nشوفان,الإفطار,350.4,15.6,حليب\nسلطة,,,,",
      none,
    );
    expect(file.errors).toEqual([]);
    expect(file.meals).toEqual([
      expect.objectContaining({
        name: "شوفان",
        slot: "BREAKFAST",
        calories: 350,
        proteinG: 16,
        allergens: "حليب",
      }),
      expect.objectContaining({ name: "سلطة", slot: "ANY", calories: null }),
    ]);
  });

  it("reads exercises by code or by word", () => {
    const file = readLibraryFile(
      "WORKOUT",
      "name,muscle,video_url\nسكوات,LEGS,https://example.com/a\nضغط,الصدر,",
      none,
    );
    expect(file.exercises.map((e) => e.muscleGroup)).toEqual(["LEGS", "CHEST"]);
  });

  it("leaves what the library has already and counts it", () => {
    const file = readLibraryFile(
      "MEAL",
      "name\nشوفان  بالحليب\nسلطة",
      new Set([nameKey("شوفان بالحليب")]),
    );
    expect(file).toMatchObject({ rows: 2, known: 1, errors: [] });
    expect(file.meals.map((m) => m.name)).toEqual(["سلطة"]);
  });

  it("names every mistake by row and field", () => {
    const file = readLibraryFile(
      "MEAL",
      "name,time,calories\nس,LUNCH,10\nأرز,منتصف الليل,10\nأرز,LUNCH,كثير",
      none,
    );
    expect(file.errors.map((e) => [e.row, e.field])).toEqual([
      [1, "name"],
      [2, "time"],
      [3, "name"],
      [3, "calories"],
    ]);
  });

  it("refuses a file without the needed columns or with others", () => {
    expect(() => readLibraryFile("WORKOUT", "name\nسكوات", none)).toThrow(
      /Missing column muscle/,
    );
    expect(() => readLibraryFile("MEAL", "name,price\nأرز,5", none)).toThrow(
      /Unknown columns: price/,
    );
    expect(() => readLibraryFile("MEAL", "name", none)).toThrow(/No data rows/);
  });
});
