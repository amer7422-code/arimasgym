import { useEffect, useState } from "react";
import { apiRequest } from "../../api/client";
import { SearchField } from "../../shared/ui/SearchField";
import { Monogram } from "../../shared/ui/Shapes";
import { query } from "../hr/hrShared";

// Finds one member of the branch for a form (workout and meal plans, complaints and suggestions). The server is asked
// once typing rests.
export type MemberName = { id: string; fullName: string };
type MemberHit = MemberName & { memberNo: number };

export default function MemberSearch({
  branchId,
  isArabic,
  missing,
  onPick,
}: {
  branchId: string;
  isArabic: boolean;
  missing: boolean;
  onPick: (member: MemberName) => void;
}) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [search, setSearch] = useState("");
  const [hits, setHits] = useState<MemberHit[] | null>(null);
  useEffect(() => {
    const words = search.trim();
    if (words.length < 2) {
      setHits(null);
      return;
    }
    let active = true;
    const timer = window.setTimeout(() => {
      apiRequest<{ items: MemberHit[] }>(
        `/members${query({ branchId, q: words, page: "1", pageSize: "8" })}`,
      )
        .then((page) => {
          if (active) setHits(page.items);
        })
        .catch(() => {
          if (active) setHits([]);
        });
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [branchId, search]);

  return (
    <div className="space-y-2">
      <SearchField
        clearLabel={p("مسح البحث", "Clear the search")}
        label={p("العضو", "Member")}
        onChange={setSearch}
        placeholder={p("الاسم أو رقم العضوية", "Name or member number")}
        showLabel
        value={search}
      />
      {hits === null && missing && (
        <p className="text-sm text-rose-700" role="alert">
          {p("اختر العضو.", "Choose the member.")}
        </p>
      )}
      {hits?.length === 0 && (
        <p className="text-sm text-slate-500">
          {p("لا عضو بهذا الاسم في الفرع.", "No such member at this branch.")}
        </p>
      )}
      <ul className="space-y-1">
        {(hits ?? []).map((hit) => (
          <li key={hit.id}>
            <button
              className="flex w-full items-center gap-3 rounded-xl p-2 text-start text-sm font-bold hover:bg-slate-50"
              onClick={() => onPick({ id: hit.id, fullName: hit.fullName })}
              type="button"
            >
              <Monogram name={hit.fullName} size="sm" />
              {hit.fullName}
              <span className="text-slate-500">#{hit.memberNo}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
