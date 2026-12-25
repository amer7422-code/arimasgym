import { useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import { Button } from "../../shared/ui/Controls";
import { DataTable } from "../../shared/ui/DataTable";
import { FileDrop } from "../../shared/ui/FileDrop";
import Modal from "../../shared/ui/Modal";
import { InlineAlert } from "../../shared/ui/Primitives";
import { Steps } from "../../shared/ui/Steps";
import { downloadText } from "../hr/attendanceCsv";
import { fitnessError, importProblem, type Kind } from "./fitnessShared";

// FIT-PLANS-02: exercises or meals from a CSV file. The file is checked as soon as it is chosen and saved only on the
// second button. What the library has already stays as it is.
type RowError = { row: number; field: string; message: string };
type Answer = {
  dryRun: boolean;
  ok: boolean;
  imported: number;
  summary: { rows: number; alreadyThere: number };
  errors: RowError[];
};
type Props = {
  kind: Kind;
  isArabic: boolean;
  onClose: () => void;
  onImported: (count: number) => void;
};

const SAMPLES: Record<Kind, string> = {
  MEAL: `\uFEFFname,time,calories,protein_g,carbs_g,fat_g,contains,ingredients,preparation
شوفان بالحليب,الإفطار,350,15,55,8,حليب,"شوفان، حليب، موز",
سلطة خضراء,أي وقت,,,,,,,`,
  WORKOUT: `\uFEFFname,muscle,equipment,instructions,video_url
سكوات بالبار,الأرجل,بار,,
بلانك,بطن,,,`,
};

export default function LibraryImport({
  kind,
  isArabic,
  onClose,
  onImported,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const meals = kind === "MEAL";
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<{ name: string; csv: string } | null>(null);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(csv: string, dryRun: boolean) {
    setBusy(true);
    setError(null);
    try {
      const result = await apiRequest<Answer>("/fitness/library/import", {
        method: "POST",
        body: { kind, dryRun, csv },
      });
      setAnswer(result);
      if (result.ok && !result.dryRun) onImported(result.imported);
    } catch (reason) {
      setAnswer(null);
      setError(
        fitnessError(
          reason,
          isArabic,
          dryRun
            ? p("تعذر فحص الملف.", "Could not check the file.")
            : p(
                "لم يكتمل الطلب. راجع المكتبة قبل إعادة المحاولة.",
                "The request did not finish. Check the library before you try again.",
              ),
        ),
      );
    } finally {
      setBusy(false);
    }
  }

  async function choose(chosen: File | undefined) {
    if (!chosen) return;
    setAnswer(null);
    setFile(null);
    if (!/\.csv$/i.test(chosen.name)) {
      setError(p("اختر ملفاً بصيغة CSV.", "Choose a CSV file."));
      return;
    }
    if (chosen.size > 4_000_000) {
      setError(
        p("حجم الملف يتجاوز 4 ميغابايت.", "The file is larger than 4 MB."),
      );
      return;
    }
    const csv = await chosen.text();
    setFile({ name: chosen.name, csv });
    await send(csv, true);
  }

  const ready = answer?.ok === true && answer.dryRun;
  const fresh = answer ? answer.summary.rows - answer.summary.alreadyThere : 0;
  return (
    <Modal
      closeLabel={p("إغلاق", "Close")}
      onClose={onClose}
      title={
        meals
          ? p("استيراد وجبات", "Import meals")
          : p("استيراد تمارين", "Import exercises")
      }
    >
      <div className="space-y-4">
        <Steps
          current={ready ? 3 : file ? 2 : 1}
          label={p("خطوات الاستيراد", "Import steps")}
          steps={[p("الملف", "File"), p("الفحص", "Check"), p("الحفظ", "Save")]}
        />
        <p className="text-sm text-slate-600">
          {meals
            ? p(
                "الاسم وحده إلزامي. الموجود في المكتبة يبقى كما هو، ولا يُحفظ شيء إن كان في الملف خطأ.",
                "Only the name is required. What the library has stays as it is, and nothing is saved if the file has a mistake.",
              )
            : p(
                "الاسم والعضلة إلزاميان. الموجود في المكتبة يبقى كما هو، ولا يُحفظ شيء إن كان في الملف خطأ.",
                "The name and the muscle are required. What the library has stays as it is, and nothing is saved if the file has a mistake.",
              )}{" "}
          <button
            className="font-bold underline"
            onClick={() =>
              downloadText(
                meals ? "meals-sample.csv" : "exercises-sample.csv",
                SAMPLES[kind],
              )
            }
            type="button"
          >
            {p("تنزيل نموذج", "Download a sample")}
          </button>
        </p>
        <FileDrop
          disabled={busy}
          hint={p("أو اسحب الملف إلى هنا", "or drop the file here")}
          onFile={(chosen) => void choose(chosen)}
        >
          <input
            accept=".csv,text/csv"
            aria-label={p("ملف المكتبة", "Library file")}
            className="sr-only"
            onChange={(event) => {
              void choose(event.target.files?.[0]);
              event.currentTarget.value = "";
            }}
            ref={input}
            type="file"
          />
          <Button
            disabled={busy}
            onClick={() => input.current?.click()}
            variant="secondary"
          >
            {p("اختيار ملف CSV", "Choose a CSV file")}
          </Button>
        </FileDrop>
        {file && (
          <p className="text-xs text-slate-500" dir="auto">
            {file.name}
          </p>
        )}
        {error && <InlineAlert message={error} />}
        {ready && file && (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm font-semibold text-emerald-700" role="status">
              {p(
                `الملف سليم: ${fresh} جديدة، و${answer.summary.alreadyThere} موجودة من قبل.`,
                `The file is fine: ${fresh} new, ${answer.summary.alreadyThere} already in the library.`,
              )}
            </p>
            {fresh > 0 && (
              <Button loading={busy} onClick={() => void send(file.csv, false)}>
                {p("حفظ في المكتبة", "Save to the library")}
              </Button>
            )}
          </div>
        )}
        {answer && !answer.ok && (
          <DataTable
            columns={[
              {
                key: "row",
                header: p("الصف", "Row"),
                cell: (item) => item.row,
                sortValue: (item) => item.row,
              },
              {
                key: "field",
                header: p("الحقل", "Field"),
                cell: (item) => <bdi dir="ltr">{item.field}</bdi>,
                sortValue: (item) => item.field,
              },
              {
                key: "issue",
                header: p("المشكلة", "Problem"),
                cell: (item) => (
                  <bdi>{importProblem(item.message, isArabic)}</bdi>
                ),
              },
            ]}
            isArabic={isArabic}
            label={p("أخطاء الملف", "Mistakes in the file")}
            rowKey={(item) => `${item.row}-${item.field}-${item.index}`}
            rows={answer.errors.map((item, index) => ({ ...item, index }))}
          />
        )}
      </div>
    </Modal>
  );
}
