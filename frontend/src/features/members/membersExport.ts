import { csvText } from "../hr/staffScreensShared";

// SMALL-01: the members list as a file. The server leaves out what the staff member may not read (email, balance), so a
// column nobody has a value for is left out too.

export type MemberExportRow = {
  memberNo: number;
  fullName: string;
  phone: string | null;
  status: string;
  gender: string | null;
  birthDate: string | null;
  branch: string;
  joinedOn: string;
  planName: string | null;
  startDate: string | null;
  endDate: string | null;
  points: number;
  email?: string | null;
  balance?: string;
  currency?: string;
};
export type MembersExport = {
  total: number;
  cut: boolean;
  rows: MemberExportRow[];
};

const STATUSES: Record<string, [ar: string, en: string]> = {
  ACTIVE: ["نشط", "Active"],
  INACTIVE: ["غير نشط", "Inactive"],
  BLOCKED: ["محظور", "Blocked"],
};
const GENDERS: Record<string, [ar: string, en: string]> = {
  MALE: ["ذكر", "Male"],
  FEMALE: ["أنثى", "Female"],
};

export function membersCsv(
  rows: readonly MemberExportRow[],
  isArabic: boolean,
): string {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const word = (
    words: Record<string, [ar: string, en: string]>,
    key: string | null,
  ) => (key ? (words[key]?.[isArabic ? 0 : 1] ?? key) : "");
  const withEmail = rows.some((row) => row.email !== undefined);
  const withBalance = rows.some((row) => row.balance !== undefined);
  const header = [
    p("رقم العضوية", "Member no."),
    p("الاسم", "Name"),
    p("الهاتف", "Phone"),
    ...(withEmail ? [p("البريد الإلكتروني", "Email")] : []),
    p("الحالة", "Status"),
    p("الجنس", "Gender"),
    p("تاريخ الميلاد", "Birth date"),
    p("الفرع", "Branch"),
    p("تاريخ التسجيل", "Joined"),
    p("الباقة", "Package"),
    p("بداية الاشتراك", "Subscription start"),
    p("نهاية الاشتراك", "Subscription end"),
    p("النقاط", "Points"),
    ...(withBalance
      ? [p("الرصيد المستحق", "Balance due"), p("العملة", "Currency")]
      : []),
  ];
  return csvText(
    header,
    rows.map((row) => [
      row.memberNo,
      row.fullName,
      row.phone ?? "",
      ...(withEmail ? [row.email ?? ""] : []),
      word(STATUSES, row.status),
      word(GENDERS, row.gender),
      row.birthDate ?? "",
      row.branch,
      row.joinedOn,
      row.planName ?? "",
      row.startDate ?? "",
      row.endDate ?? "",
      row.points,
      ...(withBalance ? [row.balance ?? "", row.currency ?? ""] : []),
    ]),
  );
}
