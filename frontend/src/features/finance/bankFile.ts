import { readSigned } from "./bankShared";

// FIN-PAGES-01: reading the file a bank gives (CSV, or rows copied from a spreadsheet) in the browser. Every bank names and orders its
// columns its own way, so the columns are guessed from their names and the person can change them before anything is sent.

export type Column =
  "date" | "description" | "reference" | "amount" | "in" | "out";
export const COLUMNS: Column[] = [
  "date",
  "description",
  "reference",
  "amount",
  "in",
  "out",
];
/** Where each column stands in a row; absent when the file has none. */
export type Places = Partial<Record<Column, number>>;
export type NewLine = {
  bookedOn: string;
  amount: string;
  description?: string;
  reference?: string;
};
export type FileProblem = {
  row: number;
  why: "DATE" | "OUTSIDE" | "AMOUNT";
};

/** The rows of a file, whichever of comma, semicolon or tab parts its columns. Empty rows are left out. */
export function readRows(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, "");
  const firstLine = clean.slice(0, (clean.indexOf("\n") + 1 || 1e6) - 1);
  const count = (mark: string) => firstLine.split(mark).length;
  const mark = [",", ";", "\t"].reduce((best, one) =>
    count(one) > count(best) ? one : best,
  );
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const endCell = () => {
    row.push(cell.trim());
    cell = "";
  };
  const endRow = () => {
    endCell();
    if (row.some((value) => value !== "")) rows.push(row);
    row = [];
  };
  for (let at = 0; at < clean.length; at += 1) {
    const sign = clean[at];
    if (quoted) {
      if (sign !== '"') cell += sign;
      else if (clean[at + 1] === '"') {
        cell += '"';
        at += 1;
      } else quoted = false;
    } else if (sign === '"' && cell.trim() === "") {
      quoted = true;
      cell = "";
    } else if (sign === mark) endCell();
    else if (sign === "\n") endRow();
    else if (sign !== "\r") cell += sign;
  }
  endRow();
  return rows;
}

// In a bank's own statement "credit" came into the account and "debit" went out of it.
const NAMES: Record<Column, RegExp> = {
  date: /date|تاريخ/i,
  description: /desc|detail|narrat|particular|memo|بيان|وصف|تفاصيل|شرح/i,
  reference:
    /ref|cheque|check no|transaction (id|no)|مرجع|شيك|رقم العملية|رقم الحركة/i,
  in: /credit|deposit|paid in|money in|دائن|إيداع|ايداع|وارد|دخل/i,
  out: /debit|withdraw|paid out|money out|مدين|سحب|صادر|خرج/i,
  amount: /amount|value|مبلغ|قيمة/i,
};

/** The columns as their names say. "amount" is left out where the file has one column in and another out. */
export function guessPlaces(header: readonly string[]): Places {
  const places: Places = {};
  const taken = new Set<number>();
  for (const column of [
    "date",
    "reference",
    "description",
    "in",
    "out",
    "amount",
  ] as const) {
    const at = header.findIndex(
      (name, index) => !taken.has(index) && NAMES[column].test(name),
    );
    if (at < 0) continue;
    places[column] = at;
    taken.add(at);
  }
  if (places.in !== undefined && places.out !== undefined) delete places.amount;
  return places;
}

/** Enough columns to read the lines from: a day, and one amount or both of in and out. */
export const canRead = (places: Places): boolean =>
  places.date !== undefined &&
  (places.amount !== undefined ||
    places.in !== undefined ||
    places.out !== undefined);

const two = (value: number) => String(value).padStart(2, "0");
/** 2027-01-05, 5/1/2027, 05-01-27 or 5.1.2027 as 2027-01-05. Null when it is no day of the calendar. */
export function readDay(text: string, dayFirst: boolean): string | null {
  const plain = text
    .replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)))
    .trim();
  const parts = /^(\d{1,4})[-/.](\d{1,2})[-/.](\d{1,4})(?:[ T].*)?$/.exec(
    plain,
  );
  if (!parts) return null;
  const [first, second, third] = [1, 2, 3].map((at) => Number(parts[at])) as [
    number,
    number,
    number,
  ];
  const yearFirst = (parts[1] ?? "").length === 4;
  const year = yearFirst ? first : third < 100 ? 2000 + third : third;
  const month = yearFirst || dayFirst ? second : first;
  const day = yearFirst ? third : dayFirst ? first : second;
  const iso = `${year}-${two(month)}-${two(day)}`;
  const date = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(iso)
    ? iso
    : null;
}

/** The lines of the file, and the rows that cannot be read. `row` counts from the first row of the file, its header included. */
export function readLines(
  rows: readonly string[][],
  places: Places,
  options: { dayFirst: boolean; from: string; to: string },
): { lines: NewLine[]; problems: FileProblem[] } {
  const lines: NewLine[] = [];
  const problems: FileProblem[] = [];
  const at = (row: readonly string[], column: Column): string => {
    const place = places[column];
    return place === undefined ? "" : (row[place] ?? "");
  };
  rows.forEach((row, index) => {
    const number = index + 2;
    const amount = amountOf(row, at, places);
    // A row with no amount at all is a title or a total, not a movement.
    if (amount === "") return;
    const bookedOn = readDay(at(row, "date"), options.dayFirst);
    if (!bookedOn) problems.push({ row: number, why: "DATE" });
    else if (bookedOn < options.from || bookedOn > options.to)
      problems.push({ row: number, why: "OUTSIDE" });
    else if (amount === null) problems.push({ row: number, why: "AMOUNT" });
    else {
      const description = at(row, "description").slice(0, 200).trim();
      const reference = at(row, "reference").slice(0, 80).trim();
      lines.push({
        bookedOn,
        amount,
        ...(description ? { description } : {}),
        ...(reference ? { reference } : {}),
      });
    }
  });
  return { lines, problems };
}

/** Empty: the row moves nothing. Null: what is written is no amount. */
function amountOf(
  row: readonly string[],
  at: (row: readonly string[], column: Column) => string,
  places: Places,
): string | null {
  if (places.amount !== undefined) {
    const text = at(row, "amount");
    if (text === "") return "";
    const amount = readSigned(text);
    return amount === "0" ? "" : amount;
  }
  const read = (column: "in" | "out") => {
    const text = at(row, column);
    return text === "" || text === "-" ? "0" : readSigned(text);
  };
  const came = read("in");
  const went = read("out");
  if (came === null || went === null) return null;
  if (came === "0" && went === "0") return "";
  // Both in one row says nothing certain.
  if (came !== "0" && went !== "0") return null;
  return came !== "0" ? came : `-${went.replace(/^-/, "")}`;
}
