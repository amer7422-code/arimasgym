import { useState } from "react";
import { apiRequest } from "../../api/client";
import AppIcon from "../../shared/ui/AppIcon";
import {
  Button,
  SelectField,
  StatusBadge,
  TextAreaField,
  TextField,
} from "../../shared/ui/Controls";
import { DataTable, type DataTableColumn } from "../../shared/ui/DataTable";
import Modal from "../../shared/ui/Modal";
import { EmptyState, InlineAlert } from "../../shared/ui/Primitives";
import { FilterBar, SearchField } from "../../shared/ui/SearchField";
import { SettingToggleRow } from "../../shared/ui/SettingToggleRow";
import { notify } from "../../shared/ui/Toast";
import { send, stepKeys } from "../inventory/inventoryShared";
import LibraryImport from "./LibraryImport";
import {
  MUSCLES,
  MUSCLE_KEYS,
  SLOTS,
  SLOT_KEYS,
  fitnessError,
  say,
  type Exercise,
  type Kind,
  type Meal,
  type MuscleGroup,
  type Slot,
} from "./fitnessShared";

// FIT-PLANS-01: the club's exercises or meals, one list for every branch. Nothing is deleted: what is switched off stays
// in the plans that use it and is not offered for a new one.
type Thing = Exercise | Meal;
type Props = {
  kind: Kind;
  library: readonly Thing[] | null;
  canManage: boolean;
  canAdd: boolean;
  canImport: boolean;
  isArabic: boolean;
  onChanged: () => void;
};

export default function LibraryTab({
  kind,
  library,
  canManage,
  canAdd,
  canImport,
  isArabic,
  onChanged,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const workout = kind === "WORKOUT";
  const [search, setSearch] = useState("");
  const [group, setGroup] = useState("");
  const [offered, setOffered] = useState<"" | "on" | "off">("");
  const [importing, setImporting] = useState(false);
  const [editing, setEditing] = useState<Thing | "new" | null>(null);
  const words = search.trim().toLowerCase();
  const all = library ?? [];
  const on = all.filter((thing) => thing.isActive).length;
  const rows = all.filter(
    (thing) =>
      (!offered || thing.isActive === (offered === "on")) &&
      (!words || thing.name.toLowerCase().includes(words)) &&
      (!group ||
        ("muscleGroup" in thing ? thing.muscleGroup : thing.slot) === group),
  );

  const nameColumn: DataTableColumn<Thing> = {
    key: "name",
    header: p("الاسم", "Name"),
    sortValue: (row) => row.name,
    cell: (row) => (
      <span className="flex flex-wrap items-center gap-2 font-bold">
        {row.name}
        {!row.isActive && (
          <StatusBadge>{p("موقوف", "Switched off")}</StatusBadge>
        )}
      </span>
    ),
  };
  const kindColumns: DataTableColumn<Thing>[] = workout
    ? [
        {
          key: "muscle",
          header: p("العضلة", "Muscle"),
          cell: (row) =>
            "muscleGroup" in row ? say(MUSCLES[row.muscleGroup], isArabic) : "",
        },
        {
          key: "equipment",
          header: p("الأدوات", "Equipment"),
          cell: (row) =>
            "muscleGroup" in row
              ? (row.equipment ?? p("بلا أدوات", "None"))
              : "",
        },
      ]
    : [
        {
          key: "slot",
          header: p("الوقت", "When"),
          cell: (row) => ("slot" in row ? say(SLOTS[row.slot], isArabic) : ""),
        },
        {
          key: "calories",
          header: p("السعرات", "Calories"),
          sortValue: (row) => ("slot" in row ? row.calories : null),
          cell: (row) => (
            <span className="tabular-nums">
              {"slot" in row ? (row.calories ?? "—") : ""}
            </span>
          ),
        },
        {
          key: "macros",
          header: p("بروتين، كربوهيدرات، دهون (غ)", "Protein, carbs, fat (g)"),
          cell: (row) => (
            <span className="tabular-nums">
              {"slot" in row
                ? [row.proteinG, row.carbsG, row.fatG]
                    .map((value) => value ?? "—")
                    .join(" / ")
                : ""}
            </span>
          ),
        },
        {
          key: "allergens",
          header: p("يحتوي على", "Contains"),
          cell: (row) => ("slot" in row ? (row.allergens ?? "—") : ""),
        },
      ];
  const columns: DataTableColumn<Thing>[] = [
    nameColumn,
    ...kindColumns,
    {
      key: "actions",
      header: "",
      label: p("الإجراءات", "Actions"),
      align: "end",
      hidden: !canManage,
      cell: (row) => (
        <Button onClick={() => setEditing(row)} size="sm" variant="secondary">
          {p("تعديل", "Edit")}
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <FilterBar label={p("تصفية المكتبة", "Filter the library")}>
        <SearchField
          clearLabel={p("مسح البحث", "Clear the search")}
          label={
            workout
              ? p("ابحث عن تمرين", "Search the exercises")
              : p("ابحث عن وجبة", "Search the meals")
          }
          onChange={setSearch}
          showLabel
          value={search}
        />
        <SelectField
          label={workout ? p("العضلة", "Muscle") : p("الوقت", "When")}
          onChange={(e) => setGroup(e.target.value)}
          value={group}
        >
          <option value="">{p("الكل", "All")}</option>
          {(workout ? MUSCLE_KEYS : SLOT_KEYS).map((key) => (
            <option key={key} value={key}>
              {say(
                workout ? MUSCLES[key as MuscleGroup] : SLOTS[key as Slot],
                isArabic,
              )}
            </option>
          ))}
        </SelectField>
        <SelectField
          label={p("الحالة", "Status")}
          onChange={(e) => setOffered(e.target.value as typeof offered)}
          value={offered}
        >
          <option value="">{p(`الكل (${all.length})`, `All (${all.length})`)}</option>
          <option value="on">
            {p(`متاحة للخطط (${on})`, `Offered for plans (${on})`)}
          </option>
          <option value="off">
            {p(`موقوفة (${all.length - on})`, `Switched off (${all.length - on})`)}
          </option>
        </SelectField>
        {canImport && (
          <Button onClick={() => setImporting(true)} variant="secondary">
            {p("استيراد من ملف", "Import from a file")}
          </Button>
        )}
        {canAdd && (
          <Button onClick={() => setEditing("new")}>
            {workout
              ? p("تمرين جديد", "New exercise")
              : p("وجبة جديدة", "New meal")}
          </Button>
        )}
      </FilterBar>
      <div className="rounded-ui-card border border-border-default bg-surface p-2 sm:p-4">
        <DataTable
          columns={columns}
          empty={
            <EmptyState
              description={
                words || group || offered
                  ? p(
                      "غيّر البحث أو التصفية.",
                      "Change the search or the filter.",
                    )
                  : workout
                    ? p(
                        "أضف التمارين التي يستخدمها مدربوك.",
                        "Add the exercises your trainers use.",
                      )
                    : p(
                        "أضف الوجبات التي تقترحها على أعضائك.",
                        "Add the meals you suggest to your members.",
                      )
              }
              icon={<AppIcon name="fitness" variant="tile" />}
              title={p("المكتبة فارغة هنا", "The library is empty here")}
            />
          }
          isArabic={isArabic}
          label={
            workout
              ? p("مكتبة التمارين", "Exercise library")
              : p("مكتبة الوجبات", "Meal library")
          }
          loading={library === null}
          pageSize={25}
          rowKey={(row) => row.id}
          rows={rows}
        />
      </div>
      {importing && (
        <LibraryImport
          isArabic={isArabic}
          kind={kind}
          onClose={() => setImporting(false)}
          onImported={(count) => {
            setImporting(false);
            notify(
              p(`أُضيفت ${count} إلى المكتبة.`, `${count} added to the library.`),
              { tone: "success" },
            );
            onChanged();
          }}
        />
      )}
      {editing && (
        <ThingModal
          isArabic={isArabic}
          kind={kind}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            notify(p("حُفظت المكتبة.", "Library saved."), { tone: "success" });
            onChanged();
          }}
          thing={editing === "new" ? null : editing}
        />
      )}
    </div>
  );
}

const FIGURES = [
  ["calories", "السعرات", "Calories", 5000],
  ["proteinG", "بروتين (غ)", "Protein (g)", 500],
  ["carbsG", "كربوهيدرات (غ)", "Carbs (g)", 1000],
  ["fatG", "دهون (غ)", "Fat (g)", 500],
] as const;

function ThingModal({
  kind,
  thing,
  isArabic,
  onClose,
  onSaved,
}: {
  kind: Kind;
  thing: Thing | null;
  isArabic: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const workout = kind === "WORKOUT";
  const exercise = thing && "muscleGroup" in thing ? thing : null;
  const meal = thing && "slot" in thing ? thing : null;
  const [keyFor] = useState(stepKeys);
  const [draft, setDraft] = useState({
    name: thing?.name ?? "",
    muscleGroup: exercise?.muscleGroup ?? "",
    equipment: exercise?.equipment ?? "",
    instructions: exercise?.instructions ?? "",
    videoUrl: exercise?.videoUrl ?? "",
    slot: meal?.slot ?? "ANY",
    ingredients: meal?.ingredients ?? "",
    preparation: meal?.preparation ?? "",
    allergens: meal?.allergens ?? "",
    calories: String(meal?.calories ?? ""),
    proteinG: String(meal?.proteinG ?? ""),
    carbsG: String(meal?.carbsG ?? ""),
    fatG: String(meal?.fatG ?? ""),
    isActive: thing?.isActive ?? true,
  });
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (next: Partial<typeof draft>) =>
    setDraft((d) => ({ ...d, ...next }));
  const nameOk = draft.name.trim().length >= 2;
  const muscleOk = !workout || draft.muscleGroup !== "";
  const linkOk =
    !workout ||
    !draft.videoUrl.trim() ||
    /^https:\/\/\S+$/.test(draft.videoUrl.trim());
  const figureFits = (value: string, high: number) =>
    !value.trim() ||
    (Number.isInteger(Number(value)) &&
      Number(value) >= 0 &&
      Number(value) <= high);
  const figuresOk =
    workout || FIGURES.every(([key, , , high]) => figureFits(draft[key], high));

  async function save() {
    setChecked(true);
    if (!nameOk || !muscleOk || !linkOk || !figuresOk || saving) return;
    setSaving(true);
    setError(null);
    const words = (value: string) => value.trim() || null;
    const number = (value: string) => (value.trim() ? Number(value) : null);
    const body = workout
      ? {
          name: draft.name.trim(),
          muscleGroup: draft.muscleGroup,
          equipment: words(draft.equipment),
          instructions: words(draft.instructions),
          videoUrl: words(draft.videoUrl),
        }
      : {
          name: draft.name.trim(),
          slot: draft.slot,
          ingredients: words(draft.ingredients),
          preparation: words(draft.preparation),
          allergens: words(draft.allergens),
          calories: number(draft.calories),
          proteinG: number(draft.proteinG),
          carbsG: number(draft.carbsG),
          fatG: number(draft.fatG),
        };
    const path = workout ? "/fitness/exercises" : "/fitness/meals";
    try {
      if (thing)
        await apiRequest(`${path}/${encodeURIComponent(thing.id)}`, {
          method: "PATCH",
          body: { ...body, isActive: draft.isActive },
        });
      else await send(path, body, keyFor("thing", body));
      onSaved();
    } catch (reason) {
      setError(
        fitnessError(reason, isArabic, p("تعذر الحفظ.", "Could not save.")),
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      closeLabel={p("إغلاق", "Close")}
      onClose={onClose}
      title={
        workout
          ? thing
            ? p("تعديل التمرين", "Edit the exercise")
            : p("تمرين جديد", "New exercise")
          : thing
            ? p("تعديل الوجبة", "Edit the meal")
            : p("وجبة جديدة", "New meal")
      }
    >
      <form
        className="space-y-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        {error && <InlineAlert message={error} />}
        <TextField
          error={
            checked && !nameOk ? p("اكتب الاسم.", "Write the name.") : undefined
          }
          label={p("الاسم", "Name")}
          maxLength={120}
          name="name"
          onChange={(e) => set({ name: e.target.value })}
          required
          value={draft.name}
        />
        {workout ? (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                error={
                  checked && !muscleOk
                    ? p("اختر العضلة.", "Choose the muscle.")
                    : undefined
                }
                label={p("العضلة", "Muscle")}
                name="muscleGroup"
                onChange={(e) =>
                  set({ muscleGroup: e.target.value as MuscleGroup })
                }
                required
                value={draft.muscleGroup}
              >
                <option value="">{p("اختر", "Choose")}</option>
                {MUSCLE_KEYS.map((key) => (
                  <option key={key} value={key}>
                    {say(MUSCLES[key], isArabic)}
                  </option>
                ))}
              </SelectField>
              <TextField
                label={p("الأدوات", "Equipment")}
                maxLength={80}
                name="equipment"
                onChange={(e) => set({ equipment: e.target.value })}
                value={draft.equipment}
              />
            </div>
            <TextAreaField
              label={p("طريقة الأداء", "How to do it")}
              maxLength={2000}
              name="instructions"
              onChange={(e) => set({ instructions: e.target.value })}
              value={draft.instructions}
            />
            <TextField
              dir="ltr"
              error={
                checked && !linkOk
                  ? p(
                      "يبدأ الرابط بـ https://",
                      "The link starts with https://",
                    )
                  : undefined
              }
              label={p("رابط فيديو", "Video link")}
              maxLength={500}
              name="videoUrl"
              onChange={(e) => set({ videoUrl: e.target.value })}
              value={draft.videoUrl}
            />
          </>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                label={p("الوقت المعتاد", "Usual time")}
                name="slot"
                onChange={(e) => set({ slot: e.target.value as Slot })}
                value={draft.slot}
              >
                {SLOT_KEYS.map((key) => (
                  <option key={key} value={key}>
                    {say(SLOTS[key], isArabic)}
                  </option>
                ))}
              </SelectField>
              <TextField
                helpText={p(
                  "مثل حليب أو مكسرات أو بيض، ليراها من يكتب الخطة.",
                  "Such as milk, nuts or eggs, so whoever writes a plan sees it.",
                )}
                label={p("يحتوي على", "Contains")}
                maxLength={200}
                name="allergens"
                onChange={(e) => set({ allergens: e.target.value })}
                value={draft.allergens}
              />
            </div>
            <TextAreaField
              label={p("المكونات", "Ingredients")}
              maxLength={2000}
              name="ingredients"
              onChange={(e) => set({ ingredients: e.target.value })}
              value={draft.ingredients}
            />
            <TextAreaField
              label={p("طريقة التحضير", "How to prepare it")}
              maxLength={2000}
              name="preparation"
              onChange={(e) => set({ preparation: e.target.value })}
              value={draft.preparation}
            />
            <fieldset className="space-y-2">
              <legend className="text-sm font-semibold">
                {p("في الحصة الواحدة", "In one portion")}
              </legend>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {FIGURES.map(([key, ar, en, high]) => (
                  <TextField
                    error={
                      checked && !figureFits(draft[key], high)
                        ? p(`من 0 إلى ${high}`, `0 to ${high}`)
                        : undefined
                    }
                    inputMode="numeric"
                    key={key}
                    label={p(ar, en)}
                    name={key}
                    onChange={(e) => set({ [key]: e.target.value })}
                    value={draft[key]}
                  />
                ))}
              </div>
            </fieldset>
          </>
        )}
        {thing && (
          <SettingToggleRow
            checked={draft.isActive}
            description={p(
              "الموقوف يبقى في الخطط التي تستخدمه ولا يُضاف إلى خطة جديدة.",
              "Off, it stays in the plans that use it and is not added to a new one.",
            )}
            isArabic={isArabic}
            label={p("متاح للخطط الجديدة", "Offered for new plans")}
            onChange={(isActive) => set({ isActive })}
          />
        )}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} variant="secondary">
            {p("إلغاء", "Cancel")}
          </Button>
          <Button loading={saving} type="submit">
            {p("حفظ", "Save")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
