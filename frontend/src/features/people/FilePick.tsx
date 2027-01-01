import { useRef, useState } from "react";
import { Button } from "../../shared/ui/Controls";
import { FileDrop } from "../../shared/ui/FileDrop";
import { InlineAlert } from "../../shared/ui/Primitives";
import {
  FILE_ACCEPT,
  fileProblem,
  readFile,
  type FileToSend,
} from "./peopleShared";

// HR-PEOPLE-09: one file for a form: a PDF or a picture, up to 3 MB.
type Props = {
  isArabic: boolean;
  label: string;
  required?: boolean;
  /** Shown when the form was sent without the file it needs. */
  missing?: string;
  value: FileToSend | null;
  onChange: (file: FileToSend | null) => void;
};

export default function FilePick({
  isArabic,
  label,
  required = false,
  missing,
  value,
  onChange,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);

  async function choose(file: File | undefined) {
    if (!file) return;
    const problem = fileProblem(file, isArabic);
    if (problem) {
      setError(problem);
      return;
    }
    try {
      onChange(await readFile(file));
      setError(null);
    } catch {
      setError(p("تعذرت قراءة الملف.", "Could not read the file."));
    }
  }

  const problem = error ?? missing;
  return (
    <div className="grid gap-1.5">
      <p className="text-sm font-semibold text-text-primary">
        {label}
        {required && (
          <span aria-hidden="true" className="ms-1 text-danger">
            *
          </span>
        )}
      </p>
      <FileDrop
        hint={p("أو اسحب الملف إلى هنا", "or drop the file here")}
        onFile={(file) => void choose(file)}
      >
        <input
          accept={FILE_ACCEPT}
          aria-label={label}
          className="sr-only"
          onChange={(event) => {
            void choose(event.target.files?.[0]);
            event.currentTarget.value = "";
          }}
          ref={input}
          type="file"
        />
        <Button onClick={() => input.current?.click()} variant="secondary">
          {value
            ? p("اختيار ملف آخر", "Choose another file")
            : p("اختيار ملف", "Choose a file")}
        </Button>
      </FileDrop>
      {value ? (
        <p className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
          <span dir="auto">{value.name}</span>
          <Button onClick={() => onChange(null)} size="sm" variant="tertiary">
            {p("إزالة", "Remove")}
          </Button>
        </p>
      ) : (
        <p className="text-xs text-text-muted">
          {p("PDF أو صورة، حتى 3 ميغابايت.", "A PDF or a picture, up to 3 MB.")}
        </p>
      )}
      {problem && <InlineAlert message={problem} />}
    </div>
  );
}
