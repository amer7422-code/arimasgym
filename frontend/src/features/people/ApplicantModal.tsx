import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import {
  Button,
  SelectField,
  StatusBadge,
  TextField,
} from "../../shared/ui/Controls";
import Modal from "../../shared/ui/Modal";
import { InlineAlert, LoadingState } from "../../shared/ui/Primitives";
import { notify } from "../../shared/ui/Toast";
import { isoDay } from "../hr/hrShared";
import { employeeFileHash } from "../hr/staffScreensShared";
import { send, stepKeys } from "../inventory/inventoryShared";
import FilePick from "./FilePick";
import {
  MOVABLE,
  STAGES,
  downloadFile,
  momentText,
  peopleError,
  say,
  startHire,
  type Applicant,
  type FileToSend,
  type Opening,
  type Stage,
} from "./peopleShared";

// HR-PEOPLE-09: one applicant: their details and CV, the stage they are in, and hiring them. Hiring opens the add-staff
// page with their details when they need a login, or makes an employee file without one here.
type Props = {
  id: string;
  isArabic: boolean;
  canHire: boolean;
  openings: Opening[];
  onClose: () => void;
  onChanged: () => void;
};

export default function ApplicantModal({
  id,
  isArabic,
  canHire,
  openings,
  onClose,
  onChanged,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const [keyFor] = useState(stepKeys);
  const [row, setRow] = useState<Applicant | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [stage, setStage] = useState<Stage>("INTERVIEW");
  const [interviewAt, setInterviewAt] = useState("");
  const [note, setNote] = useState("");
  const [hiring, setHiring] = useState(false);
  const [title, setTitle] = useState("");
  const [startsOn, setStartsOn] = useState(isoDay(new Date()));
  const path = `/hr/applicants/${encodeURIComponent(id)}`;

  const show = useCallback((answer: Applicant) => {
    setRow(answer);
    setTitle(answer.openingTitle);
    setStage(
      answer.stage === "NEW"
        ? "INTERVIEW"
        : (MOVABLE.find((key) => key !== answer.stage) ?? "INTERVIEW"),
    );
    setNote("");
  }, []);

  useEffect(() => {
    let active = true;
    apiRequest<Applicant>(path)
      .then((answer) => {
        if (active) show(answer);
      })
      .catch((reason: unknown) => {
        if (active)
          setError(
            peopleError(
              reason,
              isArabic,
              p("تعذر فتح المتقدم.", "Could not open the applicant."),
            ),
          );
      });
    return () => {
      active = false;
    };
  }, [path, isArabic, show]);

  async function act(
    name: string,
    run: () => Promise<Applicant | void>,
    done?: string,
  ) {
    if (busy) return;
    setBusy(name);
    setError(null);
    try {
      const answer = await run();
      if (answer) {
        show(answer);
        onChanged();
      }
      if (done) notify(done, { tone: "success" });
    } catch (reason) {
      setError(
        peopleError(
          reason,
          isArabic,
          p("تعذر حفظ التغيير.", "Could not save the change."),
        ),
      );
    } finally {
      setBusy(null);
    }
  }

  const move = () =>
    act(
      "move",
      () =>
        apiRequest<Applicant>(`${path}/stage`, {
          method: "POST",
          body: {
            stage,
            note: note.trim() || null,
            ...(stage === "INTERVIEW" && interviewAt
              ? { interviewAt: new Date(interviewAt).toISOString() }
              : {}),
          },
        }),
      p("تغيّرت المرحلة.", "Stage changed."),
    );
  const hire = (body: { title: string; startsOn: string } | object) =>
    act(
      "hire",
      async () => {
        const answer = await send<Applicant>(
          `${path}/hire`,
          body,
          keyFor("hire", body),
        );
        setHiring(false);
        return answer;
      },
      p("عُيّن المتقدم.", "Applicant hired."),
    );
  const setCv = (file: FileToSend | null) =>
    act("cv", () =>
      apiRequest<Applicant>(`${path}/cv`, { method: "PUT", body: { file } }),
    );

  const canMakeAccount =
    auth.hasPermission("staff.create") && auth.hasPermission("staff.manage");

  return (
    <Modal
      closeLabel={p("إغلاق", "Close")}
      onClose={onClose}
      title={row?.fullName ?? p("المتقدم", "Applicant")}
      wide
    >
      <div className="space-y-5 text-sm">
        {error && <InlineAlert message={error} />}
        {!row && !error && (
          <LoadingState label={p("جارٍ التحميل…", "Loading…")} />
        )}
        {row && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge tone={STAGES[row.stage].tone}>
                {say(STAGES[row.stage], isArabic)}
              </StatusBadge>
              <span className="font-semibold">{row.openingTitle}</span>
              {row.stage === "INTERVIEW" && row.interviewAt && (
                <span className="text-slate-500">
                  {momentText(row.interviewAt, isArabic)}
                </span>
              )}
            </div>
            <dl className="grid gap-3 sm:grid-cols-3">
              <div>
                <dt className="text-slate-500">{p("الهاتف", "Phone")}</dt>
                <dd className="font-semibold">
                  <span dir="ltr">{row.phone}</span>
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">{p("البريد", "E-mail")}</dt>
                <dd className="font-semibold">
                  <span dir="ltr">{row.email ?? "—"}</span>
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">{p("المصدر", "Source")}</dt>
                <dd className="font-semibold">{row.source ?? "—"}</dd>
              </div>
              {row.note && (
                <div className="sm:col-span-3">
                  <dt className="text-slate-500">{p("ملاحظة", "Note")}</dt>
                  <dd className="whitespace-pre-line">{row.note}</dd>
                </div>
              )}
            </dl>

            {row.actions.edit && (
              <SelectField
                disabled={busy !== null}
                label={p("التقييم", "Rating")}
                onChange={(event) => {
                  const rating = Number(event.target.value) || null;
                  void act("rating", () =>
                    apiRequest<Applicant>(path, {
                      method: "PATCH",
                      body: { rating },
                    }),
                  );
                }}
                value={String(row.rating ?? "")}
              >
                <option value="">{p("بلا تقييم", "Not rated")}</option>
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {p(`${n} من 5`, `${n} of 5`)}
                  </option>
                ))}
              </SelectField>
            )}

            <section className="space-y-2">
              <h3 className="font-extrabold">{p("السيرة الذاتية", "CV")}</h3>
              {row.cv ? (
                <p className="flex flex-wrap items-center gap-2">
                  <span dir="auto">{row.cv.fileName}</span>
                  <Button
                    loading={busy === "download"}
                    onClick={() =>
                      void act("download", () => downloadFile(`${path}/cv`))
                    }
                    size="sm"
                    variant="secondary"
                  >
                    {p("تنزيل", "Download")}
                  </Button>
                  {row.actions.edit && (
                    <Button
                      onClick={() => void setCv(null)}
                      size="sm"
                      variant="tertiary"
                    >
                      {p("إزالة", "Remove")}
                    </Button>
                  )}
                </p>
              ) : row.actions.edit ? (
                <FilePick
                  isArabic={isArabic}
                  label={p("إضافة السيرة الذاتية", "Add the CV")}
                  onChange={(file) => {
                    if (file) void setCv(file);
                  }}
                  value={null}
                />
              ) : (
                <p className="text-slate-500">
                  {p("لا سيرة ذاتية.", "No CV.")}
                </p>
              )}
            </section>

            {row.actions.edit && row.stage !== "HIRED" && (
              <section className="space-y-3 border-t border-slate-200 pt-4">
                <h3 className="font-extrabold">
                  {p("نقل إلى مرحلة أخرى", "Move to another stage")}
                </h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <SelectField
                    label={p("المرحلة", "Stage")}
                    name="stage"
                    onChange={(event) => setStage(event.target.value as Stage)}
                    value={stage}
                  >
                    {MOVABLE.filter(
                      (key) => key !== row.stage || key === "INTERVIEW",
                    ).map((key) => (
                      <option key={key} value={key}>
                        {say(STAGES[key], isArabic)}
                      </option>
                    ))}
                  </SelectField>
                  {stage === "INTERVIEW" && (
                    <TextField
                      label={p("موعد المقابلة", "Interview time")}
                      name="interviewAt"
                      onChange={(event) => setInterviewAt(event.target.value)}
                      type="datetime-local"
                      value={interviewAt}
                    />
                  )}
                  <TextField
                    label={p("ملاحظة على الخطوة", "Note on this step")}
                    maxLength={500}
                    name="note"
                    onChange={(event) => setNote(event.target.value)}
                    value={note}
                  />
                </div>
                <Button
                  loading={busy === "move"}
                  onClick={() => void move()}
                  variant="secondary"
                >
                  {p("نقل", "Move")}
                </Button>
              </section>
            )}

            {canHire && row.actions.hire && (
              <section className="space-y-3 border-t border-slate-200 pt-4">
                <h3 className="font-extrabold">{p("التعيين", "Hire")}</h3>
                {!hiring ? (
                  <div className="flex flex-wrap gap-2">
                    {canMakeAccount && (
                      <Button
                        onClick={() =>
                          startHire({
                            applicantId: row.id,
                            fullName: row.fullName,
                            phone: row.phone,
                            email: row.email,
                            title: row.openingTitle,
                            classification:
                              openings.find((o) => o.id === row.openingId)
                                ?.classification ?? null,
                            branchId: row.branchId,
                          })
                        }
                      >
                        {p("تعيين بحساب دخول", "Hire with a login")}
                      </Button>
                    )}
                    <Button
                      onClick={() =>
                        row.actions.createEmployeeFile
                          ? setHiring(true)
                          : void hire({})
                      }
                      variant="secondary"
                    >
                      {row.actions.createEmployeeFile
                        ? p("تعيين بلا حساب دخول", "Hire without a login")
                        : p("تسجيل التعيين فقط", "Only mark as hired")}
                    </Button>
                  </div>
                ) : (
                  <form
                    className="space-y-3"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void hire({ title: title.trim(), startsOn });
                    }}
                  >
                    <div className="grid gap-3 sm:grid-cols-2">
                      <TextField
                        label={p("المسمى الوظيفي", "Job title")}
                        maxLength={120}
                        minLength={2}
                        name="title"
                        onChange={(event) => setTitle(event.target.value)}
                        required
                        value={title}
                      />
                      <TextField
                        label={p("أول يوم عمل", "First day")}
                        name="startsOn"
                        onChange={(event) => setStartsOn(event.target.value)}
                        required
                        type="date"
                        value={startsOn}
                      />
                    </div>
                    <div className="flex gap-2">
                      <Button loading={busy === "hire"} type="submit">
                        {p("تعيين", "Hire")}
                      </Button>
                      <Button
                        onClick={() => setHiring(false)}
                        variant="secondary"
                      >
                        {p("إلغاء", "Cancel")}
                      </Button>
                    </div>
                  </form>
                )}
              </section>
            )}
            {row.employeeProfileId &&
              auth.hasPermission("hr.employee.read") && (
                <a
                  className="secondary-button inline-flex"
                  href={employeeFileHash(row.employeeProfileId)}
                >
                  {p("فتح ملف الموظف", "Open the employee file")}
                </a>
              )}

            <section className="space-y-2 border-t border-slate-200 pt-4">
              <h3 className="font-extrabold">{p("السجل", "History")}</h3>
              <ul className="space-y-2">
                {row.history.map((step) => (
                  <li key={step.id}>
                    <span className="font-semibold">
                      {say(STAGES[step.toStage], isArabic)}
                    </span>
                    <span className="text-slate-500">
                      {" · "}
                      {step.by.name ?? p("موظف", "Staff member")}
                      {" · "}
                      {momentText(step.at, isArabic)}
                    </span>
                    {step.note && (
                      <span className="block text-slate-600">{step.note}</span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
      </div>
    </Modal>
  );
}
