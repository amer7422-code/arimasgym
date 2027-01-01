import { useId, useState } from "react";
import { apiRequest } from "../../api/client";
import { formatDate } from "../../shared/formatters";
import {
  fieldShown,
  isShown,
  type ScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import { askConfirm } from "../../shared/ui/ConfirmDialog";
import {
  Button,
  StatusBadge,
  TextAreaField,
  TextField,
} from "../../shared/ui/Controls";
import Modal from "../../shared/ui/Modal";
import { EmptyState, InlineAlert, Panel } from "../../shared/ui/Primitives";
import { LevelBar } from "../../shared/ui/Shapes";
import { IdCard } from "../../shared/ui/solidGlyphs";
import { notify } from "../../shared/ui/Toast";
import { query } from "../hr/hrShared";
import {
  CERTIFICATE_STATES,
  say,
  specialitiesOf,
  trainerError,
  type Certificate,
  type TrainerFile,
} from "./trainerFile";

// TRN-FILE-01: what the club writes about a trainer: specialities, a few lines, the year they started, and their
// certificates with the day each one ends. The papers themselves stay in the staff documents.
type Props = {
  file: TrainerFile;
  layout: ScreenLayout;
  isArabic: boolean;
  onSaved: () => void;
};

export default function TrainerProfileTab({
  file,
  layout,
  isArabic,
  onSaved,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const locale = isArabic ? "ar-EG" : "en-GB";
  const [editing, setEditing] = useState(false);
  const [certificate, setCertificate] = useState<Certificate | "new" | null>(
    null,
  );
  const { profile, load } = file;
  const manages = file.can.manageProfile;
  const showBio = fieldShown(layout, "bio") && profile.bio;
  const since = fieldShown(layout, "experienceSince")
    ? profile.experienceSince
    : null;

  async function remove(row: Certificate) {
    const sure = await askConfirm({
      title: p(`حذف شهادة «${row.title}»؟`, `Delete "${row.title}"?`),
      message: p(
        "تُحذف من ملف المدرب. الورقة المحفوظة في مستندات الموظف لا تتأثر.",
        "It leaves the trainer's file. The paper in the staff documents stays.",
      ),
      tone: "danger",
      confirmLabel: p("حذف", "Delete"),
      cancelLabel: p("رجوع", "Back"),
    });
    if (!sure) return;
    try {
      await apiRequest<void>(
        `/trainers/${encodeURIComponent(file.trainer.id)}/certificates/${encodeURIComponent(row.id)}${query({ branchId: file.branchId })}`,
        { method: "DELETE" },
      );
      notify(p("حُذفت الشهادة.", "Certificate deleted."), { tone: "success" });
      onSaved();
    } catch (reason) {
      notify(
        trainerError(
          reason,
          isArabic,
          p("تعذر حذف الشهادة.", "Could not delete it."),
        ),
        { tone: "error" },
      );
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-black">{p("عن المدرب", "About")}</h2>
          {manages && (
            <Button
              onClick={() => setEditing(true)}
              size="sm"
              variant="secondary"
            >
              {p("تعديل", "Edit")}
            </Button>
          )}
        </div>
        {profile.specialities.length > 0 ? (
          <ul
            aria-label={p("التخصصات", "Specialities")}
            className="flex flex-wrap gap-2"
          >
            {profile.specialities.map((item) => (
              <li key={item}>
                <StatusBadge icon={null} tone="info">
                  {item}
                </StatusBadge>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-500">
            {p("لم يُكتب تخصص بعد.", "No speciality written yet.")}
          </p>
        )}
        {showBio && (
          <p className="whitespace-pre-wrap break-words leading-7" dir="auto">
            {profile.bio}
          </p>
        )}
        {since !== null && (
          <p className="text-sm text-slate-600">
            {p(`يدرّب منذ ${since}`, `Training since ${since}`)}
          </p>
        )}
        <dl className="grid grid-cols-2 gap-3 border-t border-slate-200 pt-4 text-sm">
          <div>
            <dt className="text-slate-500">
              {p("الاشتراكات السارية", "Active subscriptions")}
            </dt>
            <dd className="font-bold tabular-nums">
              {p(
                `${load.activeMembers} من ${load.capacity}`,
                `${load.activeMembers} of ${load.capacity}`,
              )}
              <LevelBar
                kind="used"
                max={load.capacity}
                value={load.activeMembers}
              />
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">
              {p("جلسات متبقية في هذا الفرع", "Sessions left in this branch")}
            </dt>
            <dd className="font-bold tabular-nums">{load.sessionsLeft}</dd>
          </div>
        </dl>
      </Panel>

      {isShown(layout, "columns", "certificates") && (
        <Panel className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-black">
              {p("الشهادات", "Certificates")}
            </h2>
            {manages && (
              <Button
                onClick={() => setCertificate("new")}
                size="sm"
                variant="secondary"
              >
                {p("شهادة جديدة", "New certificate")}
              </Button>
            )}
          </div>
          {file.certificates.length === 0 ? (
            <EmptyState
              description={p(
                "أضف الشهادة وتاريخ انتهائها، فتظهر لك قبل أن تنتهي.",
                "Add a certificate with its end date to see it before it ends.",
              )}
              icon={<IdCard className="h-6 w-6" />}
              title={p("لا شهادات بعد", "No certificates yet")}
            />
          ) : (
            <ul className="grid gap-2">
              {file.certificates.map((row) => {
                const state = CERTIFICATE_STATES[row.state];
                return (
                  <li
                    className="space-y-1 rounded-xl bg-slate-50 p-3"
                    key={row.id}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <h3 className="font-bold">{row.title}</h3>
                      <StatusBadge status={state.status} tone={state.tone}>
                        {say(state, isArabic)}
                      </StatusBadge>
                    </div>
                    <p className="text-sm text-slate-500">
                      {[
                        row.issuer,
                        row.issuedOn &&
                          p(
                            `صدرت ${formatDate(row.issuedOn, locale)}`,
                            `Given ${formatDate(row.issuedOn, locale)}`,
                          ),
                        row.expiresOn &&
                          p(
                            `تنتهي ${formatDate(row.expiresOn, locale)}`,
                            `Ends ${formatDate(row.expiresOn, locale)}`,
                          ),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    {manages && (
                      <div className="flex flex-wrap gap-2">
                        <Button
                          onClick={() => setCertificate(row)}
                          size="sm"
                          variant="tertiary"
                        >
                          {p("تعديل", "Edit")}
                          <span className="sr-only">{row.title}</span>
                        </Button>
                        <Button
                          onClick={() => void remove(row)}
                          size="sm"
                          variant="tertiary"
                        >
                          {p("حذف", "Delete")}
                          <span className="sr-only">{row.title}</span>
                        </Button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      )}

      {editing && (
        <ProfileForm
          file={file}
          isArabic={isArabic}
          layout={layout}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            notify(p("حُفظ الملف.", "File saved."), { tone: "success" });
            onSaved();
          }}
        />
      )}
      {certificate !== null && (
        <CertificateForm
          certificate={certificate === "new" ? null : certificate}
          file={file}
          isArabic={isArabic}
          layout={layout}
          onClose={() => setCertificate(null)}
          onSaved={() => {
            setCertificate(null);
            notify(p("حُفظت الشهادة.", "Certificate saved."), {
              tone: "success",
            });
            onSaved();
          }}
        />
      )}
    </div>
  );
}

type FormProps = {
  file: TrainerFile;
  layout: ScreenLayout;
  isArabic: boolean;
  onClose: () => void;
  onSaved: () => void;
};

function ProfileForm({ file, layout, isArabic, onClose, onSaved }: FormProps) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [draft, setDraft] = useState({
    specialities: file.profile.specialities.join(isArabic ? "، " : ", "),
    bio: file.profile.bio ?? "",
    since: file.profile.experienceSince?.toString() ?? "",
  });
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const change = (next: Partial<typeof draft>) =>
    setDraft((current) => ({ ...current, ...next }));
  const list = specialitiesOf(draft.specialities);
  const suggestions = file.knownSpecialities.filter(
    (item) => !list.includes(item),
  );
  const year = new Date().getFullYear();
  const missing = {
    specialities:
      list.length > 10
        ? p("10 تخصصات على الأكثر.", "At most 10 specialities.")
        : list.some((item) => item.length < 2 || item.length > 40)
          ? p("كل تخصص من حرفين إلى 40 حرفاً.", "Each one has 2 to 40 letters.")
          : "",
    since:
      !draft.since.trim() ||
      (/^\d{4}$/.test(draft.since.trim()) &&
        Number(draft.since) >= 1950 &&
        Number(draft.since) <= year)
        ? ""
        : p(`اكتب سنة من 1950 إلى ${year}.`, `A year from 1950 to ${year}.`),
  };

  async function save() {
    setChecked(true);
    if (missing.specialities || missing.since || saving) return;
    setSaving(true);
    setError(null);
    try {
      await apiRequest<TrainerFile["profile"]>(
        `/trainers/${encodeURIComponent(file.trainer.id)}/profile`,
        {
          method: "PUT",
          body: {
            branchId: file.branchId,
            specialities: list,
            bio: draft.bio.trim() || null,
            experienceSince: draft.since.trim() ? Number(draft.since) : null,
          },
        },
      );
      onSaved();
    } catch (reason) {
      setError(
        trainerError(
          reason,
          isArabic,
          p("تعذر حفظ الملف.", "Could not save the file."),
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
      title={p(
        `ملف المدرب ${file.trainer.name}`,
        `${file.trainer.name}'s file`,
      )}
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
        <TextAreaField
          error={checked ? missing.specialities || undefined : undefined}
          helpText={p(
            "افصل بينها بفاصلة، مثل: قوة، تخسيس، إصابات.",
            "Put a comma between them, like: strength, weight loss, injuries.",
          )}
          label={p("التخصصات", "Specialities")}
          name="specialities"
          onChange={(event) => change({ specialities: event.target.value })}
          value={draft.specialities}
        />
        {suggestions.length > 0 && (
          <div
            aria-label={p("تخصصات مكتوبة من قبل", "Written before")}
            className="flex flex-wrap gap-2"
            role="group"
          >
            {suggestions.slice(0, 12).map((item) => (
              <Button
                key={item}
                onClick={() =>
                  change({
                    specialities: [...list, item].join(isArabic ? "، " : ", "),
                  })
                }
                size="sm"
                variant="secondary"
              >
                {item}
              </Button>
            ))}
          </div>
        )}
        {fieldShown(layout, "bio") && (
          <TextAreaField
            label={p("نبذة قصيرة", "Short introduction")}
            maxLength={600}
            name="bio"
            onChange={(event) => change({ bio: event.target.value })}
            value={draft.bio}
          />
        )}
        {fieldShown(layout, "experienceSince") && (
          <TextField
            error={checked ? missing.since || undefined : undefined}
            inputMode="numeric"
            label={p("يدرّب منذ سنة", "Training since the year")}
            maxLength={4}
            name="since"
            onChange={(event) => change({ since: event.target.value })}
            value={draft.since}
          />
        )}
        <div className="flex flex-wrap gap-2">
          <Button loading={saving} type="submit">
            {p("حفظ", "Save")}
          </Button>
          <Button onClick={onClose} variant="secondary">
            {p("رجوع", "Back")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function CertificateForm({
  certificate,
  file,
  layout,
  isArabic,
  onClose,
  onSaved,
}: FormProps & { certificate: Certificate | null }) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const hintId = useId();
  const [draft, setDraft] = useState({
    title: certificate?.title ?? "",
    issuer: certificate?.issuer ?? "",
    issuedOn: certificate?.issuedOn ?? "",
    expiresOn: certificate?.expiresOn ?? "",
  });
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const change = (next: Partial<typeof draft>) =>
    setDraft((current) => ({ ...current, ...next }));
  const missing = {
    title:
      draft.title.trim().length >= 2
        ? ""
        : p("اكتب اسم الشهادة.", "Write the certificate's name."),
    expiresOn:
      draft.issuedOn && draft.expiresOn && draft.expiresOn < draft.issuedOn
        ? p("تاريخ الانتهاء قبل الإصدار.", "It ends before it was given.")
        : "",
  };

  async function save() {
    setChecked(true);
    if (missing.title || missing.expiresOn || saving) return;
    setSaving(true);
    setError(null);
    const base = `/trainers/${encodeURIComponent(file.trainer.id)}/certificates`;
    try {
      await apiRequest<Certificate>(
        certificate ? `${base}/${encodeURIComponent(certificate.id)}` : base,
        {
          method: certificate ? "PUT" : "POST",
          body: {
            branchId: file.branchId,
            title: draft.title.trim(),
            issuer: draft.issuer.trim() || null,
            issuedOn: draft.issuedOn || null,
            expiresOn: draft.expiresOn || null,
          },
        },
      );
      onSaved();
    } catch (reason) {
      setError(
        trainerError(
          reason,
          isArabic,
          p("تعذر حفظ الشهادة.", "Could not save the certificate."),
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
      title={
        certificate
          ? p("تعديل الشهادة", "Edit certificate")
          : p("شهادة جديدة", "New certificate")
      }
    >
      <form
        aria-describedby={hintId}
        className="space-y-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        {error && <InlineAlert message={error} />}
        <TextField
          error={checked ? missing.title || undefined : undefined}
          label={p("اسم الشهادة", "Certificate")}
          maxLength={120}
          name="title"
          onChange={(event) => change({ title: event.target.value })}
          required
          value={draft.title}
        />
        {fieldShown(layout, "certificateIssuer") && (
          <TextField
            label={p("الجهة المانحة", "Given by")}
            maxLength={120}
            name="issuer"
            onChange={(event) => change({ issuer: event.target.value })}
            value={draft.issuer}
          />
        )}
        {fieldShown(layout, "certificateDates") && (
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label={p("تاريخ الإصدار", "Given on")}
              name="issuedOn"
              onChange={(event) => change({ issuedOn: event.target.value })}
              type="date"
              value={draft.issuedOn}
            />
            <TextField
              error={checked ? missing.expiresOn || undefined : undefined}
              label={p("تاريخ الانتهاء", "Ends on")}
              name="expiresOn"
              onChange={(event) => change({ expiresOn: event.target.value })}
              type="date"
              value={draft.expiresOn}
            />
          </div>
        )}
        <p className="text-xs text-slate-500" id={hintId}>
          {p(
            "صورة الشهادة تُحفظ في مستندات الموظف في صفحة شؤون الموظفين.",
            "Keep the certificate's picture with the employee's documents on the staff affairs page.",
          )}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button loading={saving} type="submit">
            {p("حفظ", "Save")}
          </Button>
          <Button onClick={onClose} variant="secondary">
            {p("رجوع", "Back")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
