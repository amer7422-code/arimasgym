import { useEffect, useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import { Button, TextField } from "../../shared/ui/Controls";
import Modal from "../../shared/ui/Modal";
import { InlineAlert, LoadingState } from "../../shared/ui/Primitives";
import { reviewError, type ReviewCriterion } from "./reviewsShared";

// REVIEWS-01: what every review scores, for the whole club, in this order. A review that was written keeps the items it
// was written with.
type Draft = {
  key: string;
  id?: string;
  nameAr: string;
  nameEn: string;
  help: string;
};
type Props = { isArabic: boolean; onClose: () => void; onSaved: () => void };
const MOST = 15;

export default function CriteriaForm({ isArabic, onClose, onSaved }: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [rows, setRows] = useState<Draft[] | null>(null);
  // Kept as it came, so the list is loaded once and another language does not take back what was typed.
  const [unloaded, setUnloaded] = useState<{ reason: unknown } | null>(null);
  const [saveError, setError] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const added = useRef(0);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    apiRequest<ReviewCriterion[]>("/hr/reviews/criteria")
      .then((items) => {
        if (active)
          setRows(
            items.map((item) => ({
              key: item.id,
              id: item.id,
              nameAr: item.nameAr,
              nameEn: item.nameEn ?? "",
              help: item.help ?? "",
            })),
          );
      })
      .catch((reason: unknown) => {
        if (active) setUnloaded({ reason });
      });
    return () => {
      active = false;
    };
  }, []);
  const error = unloaded
    ? reviewError(
        unloaded.reason,
        isArabic,
        p("تعذر تحميل بنود التقييم.", "Could not load the review items."),
      )
    : saveError;

  const write = (key: string, change: Partial<Draft>) =>
    setRows((all) =>
      (all ?? []).map((row) => (row.key === key ? { ...row, ...change } : row)),
    );
  const move = (from: number, to: number) =>
    setRows((all) => {
      const next = [...(all ?? [])];
      const [row] = next.splice(from, 1);
      if (row) next.splice(to, 0, row);
      return next;
    });

  const nameError = (row: Draft): string | undefined => {
    const name = row.nameAr.trim();
    if (!name) return p("اكتب اسم البند.", "Write the item's name.");
    return rows?.some(
      (other) => other.key !== row.key && other.nameAr.trim() === name,
    )
      ? p("هذا الاسم مكرر.", "This name is in the list twice.")
      : undefined;
  };

  async function save() {
    if (!rows || saving) return;
    setChecked(true);
    const wrong = rows.find((row) => nameError(row));
    if (wrong) {
      list.current
        ?.querySelector<HTMLElement>(`[name="nameAr-${wrong.key}"]`)
        ?.focus();
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await apiRequest<ReviewCriterion[]>("/hr/reviews/criteria", {
        method: "PUT",
        body: {
          criteria: rows.map((row) => ({
            ...(row.id ? { id: row.id } : {}),
            nameAr: row.nameAr.trim(),
            nameEn: row.nameEn.trim() || null,
            help: row.help.trim() || null,
          })),
        },
      });
      onSaved();
    } catch (reason) {
      setError(
        reviewError(
          reason,
          isArabic,
          p("تعذر حفظ بنود التقييم.", "Could not save the review items."),
        ),
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      closeLabel={p("إغلاق", "Close")}
      onClose={onClose}
      title={p("بنود التقييم", "Review items")}
      wide
    >
      <div className="space-y-4" ref={list}>
        {error && <InlineAlert message={error} />}
        <p className="text-sm text-slate-500">
          {p(
            "يُقيَّم كل بند من 1 إلى 5، وهي واحدة لكل الفروع. التقييمات التي تمت مشاركتها تبقى ببنودها.",
            "Each item is scored from 1 to 5, the same at every branch. Reviews already shared keep their items.",
          )}
        </p>
        {!rows && !error && (
          <LoadingState label={p("جارٍ التحميل…", "Loading…")} rows={4} />
        )}
        {rows?.map((row, index) => {
          const name =
            row.nameAr.trim() || p(`البند ${index + 1}`, `Item ${index + 1}`);
          return (
            <fieldset
              className="space-y-3 rounded-2xl border border-slate-200 p-3 sm:p-4"
              key={row.key}
            >
              <legend className="sr-only">{name}</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                <TextField
                  error={checked ? nameError(row) : undefined}
                  label={p("الاسم بالعربية", "Name in Arabic")}
                  maxLength={80}
                  name={`nameAr-${row.key}`}
                  onChange={(event) =>
                    write(row.key, { nameAr: event.target.value })
                  }
                  required
                  value={row.nameAr}
                />
                <TextField
                  dir="ltr"
                  label={p(
                    "الاسم بالإنجليزية (اختياري)",
                    "Name in English (optional)",
                  )}
                  maxLength={80}
                  name={`nameEn-${row.key}`}
                  onChange={(event) =>
                    write(row.key, { nameEn: event.target.value })
                  }
                  value={row.nameEn}
                />
              </div>
              <TextField
                label={p(
                  "شرح لمن يكتب (اختياري)",
                  "Help for the writer (optional)",
                )}
                maxLength={200}
                name={`help-${row.key}`}
                onChange={(event) =>
                  write(row.key, { help: event.target.value })
                }
                value={row.help}
              />
              <div className="flex flex-wrap justify-end gap-2">
                <Button
                  aria-label={p(`نقل «${name}» لأعلى`, `Move "${name}" up`)}
                  disabled={index === 0}
                  onClick={() => move(index, index - 1)}
                  size="sm"
                  variant="tertiary"
                >
                  {p("لأعلى", "Up")}
                </Button>
                <Button
                  aria-label={p(`نقل «${name}» لأسفل`, `Move "${name}" down`)}
                  disabled={index === rows.length - 1}
                  onClick={() => move(index, index + 1)}
                  size="sm"
                  variant="tertiary"
                >
                  {p("لأسفل", "Down")}
                </Button>
                <Button
                  aria-label={p(`حذف «${name}»`, `Remove "${name}"`)}
                  disabled={rows.length === 1}
                  onClick={() =>
                    setRows(rows.filter((other) => other.key !== row.key))
                  }
                  size="sm"
                  variant="secondary"
                >
                  {p("حذف", "Remove")}
                </Button>
              </div>
            </fieldset>
          );
        })}
        {rows && (
          <div className="flex flex-wrap justify-end gap-2">
            {rows.length < MOST && (
              <Button
                className="me-auto"
                onClick={() => {
                  added.current += 1;
                  setRows([
                    ...rows,
                    {
                      key: `new-${added.current}`,
                      nameAr: "",
                      nameEn: "",
                      help: "",
                    },
                  ]);
                }}
                variant="secondary"
              >
                {p("إضافة بند", "Add an item")}
              </Button>
            )}
            <Button onClick={onClose} variant="secondary">
              {p("إلغاء", "Cancel")}
            </Button>
            <Button loading={saving} onClick={() => void save()}>
              {p("حفظ البنود", "Save the items")}
            </Button>
          </div>
        )}
      </div>
    </Modal>
  );
}
