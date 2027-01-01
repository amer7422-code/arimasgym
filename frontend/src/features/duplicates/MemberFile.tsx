import { formatDate, formatNumber } from "../../shared/formatters";
import { Monogram } from "../../shared/ui/Shapes";
import { statusTone, StatusBadge } from "../../shared/ui/StatusBadge";
import { localeOf, type DuplicateMember } from "./duplicatesShared";

// SMALL-01: one of the two files of a pair, with what helps to tell whether they are one person.
const STATUS: Record<DuplicateMember["status"], [string, string]> = {
  ACTIVE: ["نشط", "Active"],
  INACTIVE: ["غير نشط", "Inactive"],
  BLOCKED: ["محظور", "Blocked"],
};

export const fileHash = (id: string) => `#/members/${encodeURIComponent(id)}`;

export default function MemberFile({
  member,
  isArabic,
  role,
}: {
  member: DuplicateMember;
  isArabic: boolean;
  /** What the merge does with it. */
  role?: string;
}) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const locale = localeOf(isArabic);
  const facts: [string, string][] = [
    [p("الهاتف", "Phone"), member.phone ?? "—"],
    [
      p("تاريخ الميلاد", "Birth date"),
      member.birthDate ? formatDate(member.birthDate, locale) : "—",
    ],
    [p("سُجّل في", "Joined"), formatDate(member.createdAt, locale)],
    [
      p("الاشتراكات", "Subscriptions"),
      member.lastEndDate
        ? `${formatNumber(member.subscriptions, locale)} · ${p("آخرها ينتهي", "last ends")} ${formatDate(member.lastEndDate, locale)}`
        : formatNumber(member.subscriptions, locale),
    ],
  ];
  return (
    <div className="min-w-0 rounded-2xl bg-slate-50 p-3">
      {role && <p className="mb-2 text-xs font-bold text-slate-500">{role}</p>}
      <div className="flex items-start gap-3">
        <Monogram id={member.id} name={member.fullName} />
        <div className="min-w-0 flex-1">
          <a
            className="font-bold text-slate-900 underline-offset-4 hover:underline"
            href={fileHash(member.id)}
          >
            {member.fullName}
          </a>
          <p className="text-xs text-slate-500">
            #{formatNumber(member.memberNo, locale)} · {member.homeBranchName}
          </p>
        </div>
        <StatusBadge status={member.status} tone={statusTone(member.status)}>
          {STATUS[member.status][isArabic ? 0 : 1]}
        </StatusBadge>
      </div>
      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        {facts.map(([name, value]) => (
          <div className="contents" key={name}>
            <dt className="text-slate-500">{name}</dt>
            <dd className="min-w-0 break-words font-semibold">
              <bdi>{value}</bdi>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
