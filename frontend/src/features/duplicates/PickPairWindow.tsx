import { useState } from "react";
import { Button } from "../../shared/ui/Controls";
import Modal from "../../shared/ui/Modal";
import MemberSearch, { type MemberName } from "../members/MemberSearch";

// SMALL-01: two files the list did not find, chosen by hand. The next window shows what the merge does.
type Props = {
  branchId: string;
  isArabic: boolean;
  onClose: () => void;
  onPicked: (pair: { keepId: string; duplicateId: string }) => void;
};

export default function PickPairWindow({
  branchId,
  isArabic,
  onClose,
  onPicked,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [keep, setKeep] = useState<MemberName | null>(null);
  const [duplicate, setDuplicate] = useState<MemberName | null>(null);
  const same = keep !== null && keep.id === duplicate?.id;

  const side = (
    title: string,
    chosen: MemberName | null,
    choose: (member: MemberName | null) => void,
  ) => (
    <section className="space-y-2">
      <h3 className="text-sm font-bold text-slate-700">{title}</h3>
      {chosen ? (
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-slate-50 p-3">
          <span className="font-bold">{chosen.fullName}</span>
          <Button onClick={() => choose(null)} size="sm" variant="secondary">
            {p("تغيير", "Change")}
          </Button>
        </div>
      ) : (
        <MemberSearch
          branchId={branchId}
          isArabic={isArabic}
          missing={false}
          onPick={choose}
        />
      )}
    </section>
  );

  return (
    <Modal
      closeLabel={p("إغلاق", "Close")}
      onClose={onClose}
      title={p("اختيار ملفين", "Choose two files")}
    >
      <div className="space-y-5">
        {side(p("الملف الذي يبقى", "The file that stays"), keep, setKeep)}
        {side(
          p("الملف الذي يُغلق", "The file that is closed"),
          duplicate,
          setDuplicate,
        )}
        {same && (
          <p className="text-sm text-rose-700" role="alert">
            {p("اختر ملفين مختلفين.", "Choose two different files.")}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} variant="secondary">
            {p("إلغاء", "Cancel")}
          </Button>
          <Button
            disabled={!keep || !duplicate || same}
            onClick={() => {
              if (keep && duplicate)
                onPicked({ keepId: keep.id, duplicateId: duplicate.id });
            }}
          >
            {p("متابعة", "Continue")}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
