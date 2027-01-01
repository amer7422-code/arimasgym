import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import AppIcon from "../../shared/ui/AppIcon";
import { askConfirm } from "../../shared/ui/ConfirmDialog";
import {
  Button,
  CheckboxField,
  SelectField,
  StatusBadge,
  TextAreaField,
  TextField,
} from "../../shared/ui/Controls";
import Modal from "../../shared/ui/Modal";
import {
  EmptyState,
  InlineAlert,
  LoadingState,
  Panel,
} from "../../shared/ui/Primitives";
import { notify } from "../../shared/ui/Toast";
import { query } from "../hr/hrShared";
import { CLASSIFICATION_LABELS } from "../hr/staffScreensShared";
import { send, stepKeys } from "../inventory/inventoryShared";
import {
  dayText,
  momentText,
  peopleError,
  say,
  type Announcement,
  type AnnouncementReader,
  type Classification,
  type Page,
} from "./peopleShared";

// HR-PEOPLE-09: news for the staff, who read it, and who has not yet.
const PAGE_SIZE = 20;
type Props = {
  branchId: string;
  branchName: string;
  isArabic: boolean;
  canPublish: boolean;
};

export default function AnnouncementsTab({
  branchId,
  branchName,
  isArabic,
  canPublish,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [data, setData] = useState<Page<Announcement> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [writing, setWriting] = useState(false);
  const [readersOf, setReadersOf] = useState<Announcement | null>(null);
  const version = useRef(0);

  const load = useCallback(async () => {
    const mine = (version.current += 1);
    try {
      const answer = await apiRequest<Page<Announcement>>(
        `/hr/announcements${query({ branchId, page: String(page), pageSize: String(PAGE_SIZE) })}`,
      );
      if (mine !== version.current) return;
      setData(answer);
      setError(null);
    } catch (reason) {
      if (mine === version.current)
        setError(
          peopleError(
            reason,
            isArabic,
            p("تعذر تحميل الإعلانات.", "Could not load the announcements."),
          ),
        );
    }
  }, [branchId, page, isArabic]);
  useEffect(() => {
    void load();
  }, [load]);

  async function archive(row: Announcement) {
    const yes = await askConfirm({
      title: p("أرشفة الإعلان؟", "Archive the announcement?"),
      message: p(
        "لا يراه الموظفون بعد الآن، ويبقى هنا في السجل.",
        "The staff no longer see it. It stays here on record.",
      ),
      confirmLabel: p("أرشفة", "Archive"),
    });
    if (!yes) return;
    try {
      await apiRequest(
        `/hr/announcements/${encodeURIComponent(row.id)}/archive`,
        { method: "POST" },
      );
      await load();
    } catch (reason) {
      notify(
        peopleError(
          reason,
          isArabic,
          p("تعذرت الأرشفة.", "Could not archive it."),
        ),
        { tone: "error" },
      );
    }
  }

  const write = canPublish && (
    <Button onClick={() => setWriting(true)}>
      {p("إعلان جديد", "New announcement")}
    </Button>
  );
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / PAGE_SIZE));

  return (
    <div className="space-y-4">
      {error && (
        <InlineAlert
          action={
            <Button onClick={() => void load()} size="sm" variant="secondary">
              {p("إعادة المحاولة", "Try again")}
            </Button>
          }
          message={error}
        />
      )}
      {!data && !error && (
        <LoadingState label={p("جارٍ التحميل…", "Loading…")} />
      )}
      {data && data.total > 0 && write && (
        <div className="flex justify-end">{write}</div>
      )}
      {data?.total === 0 && (
        <EmptyState
          action={write || undefined}
          description={p(
            "اكتب خبراً أو تعليمات، واعرف من قرأها.",
            "Write news or instructions, and see who read them.",
          )}
          icon={<AppIcon name="people" variant="tile" />}
          title={p("لا إعلانات", "No announcements")}
        />
      )}
      {data?.items.map((row) => (
        <Panel className="space-y-2 text-sm" key={row.id}>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-extrabold">{row.title}</h2>
            {row.mustRead && (
              <StatusBadge tone="warning">
                {p("قراءته مطلوبة", "Must be read")}
              </StatusBadge>
            )}
            {row.status === "ARCHIVED" && (
              <StatusBadge>{p("مؤرشف", "Archived")}</StatusBadge>
            )}
          </div>
          <p className="whitespace-pre-line">{row.body}</p>
          <p className="text-xs text-slate-500">
            {row.branch?.name ?? p("كل الفروع", "Every branch")}
            {" · "}
            {row.audience.length === 0
              ? p("الجميع", "Everybody")
              : row.audience
                  .map((key) => {
                    const words = CLASSIFICATION_LABELS[key];
                    return words ? say(words, isArabic) : key;
                  })
                  .join(p("، ", ", "))}
            {" · "}
            {row.createdBy.name ?? p("موظف", "Staff member")}
            {" · "}
            {momentText(row.createdAt, isArabic)}
            {row.endsOn &&
              ` · ${p("حتى", "until")} ${dayText(row.endsOn, isArabic)}`}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-semibold tabular-nums">
              {p(
                `قرأه ${row.readers.read} من ${row.readers.total}`,
                `Read by ${row.readers.read} of ${row.readers.total}`,
              )}
            </span>
            <Button
              onClick={() => setReadersOf(row)}
              size="sm"
              variant="secondary"
            >
              {p("من قرأه", "Who read it")}
            </Button>
            {row.canArchive && (
              <Button
                onClick={() => void archive(row)}
                size="sm"
                variant="tertiary"
              >
                {p("أرشفة", "Archive")}
              </Button>
            )}
          </div>
        </Panel>
      ))}
      {pages > 1 && (
        <div className="flex items-center justify-center gap-3 text-sm">
          <Button
            disabled={page <= 1}
            onClick={() => setPage((n) => n - 1)}
            size="sm"
            variant="secondary"
          >
            {p("السابق", "Previous")}
          </Button>
          <span className="tabular-nums">
            {page} / {pages}
          </span>
          <Button
            disabled={page >= pages}
            onClick={() => setPage((n) => n + 1)}
            size="sm"
            variant="secondary"
          >
            {p("التالي", "Next")}
          </Button>
        </div>
      )}
      {writing && (
        <WriteModal
          branchId={branchId}
          branchName={branchName}
          isArabic={isArabic}
          onClose={() => setWriting(false)}
          onSaved={() => {
            setWriting(false);
            notify(p("نُشر الإعلان للموظفين.", "The staff can see it now."), {
              tone: "success",
            });
            setPage(1);
            void load();
          }}
        />
      )}
      {readersOf && (
        <ReadersModal
          branchId={branchId}
          isArabic={isArabic}
          onClose={() => setReadersOf(null)}
          row={readersOf}
        />
      )}
    </div>
  );
}

function WriteModal({
  branchId,
  branchName,
  isArabic,
  onClose,
  onSaved,
}: {
  branchId: string;
  branchName: string;
  isArabic: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [keyFor] = useState(stepKeys);
  const [draft, setDraft] = useState({
    where: "branch",
    title: "",
    body: "",
    audience: [] as Classification[],
    mustRead: false,
    endsOn: "",
  });
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const titleOk = draft.title.trim().length >= 3;
  const bodyOk = draft.body.trim().length >= 3;

  async function save() {
    setChecked(true);
    if (!titleOk || !bodyOk || saving) return;
    setSaving(true);
    setError(null);
    const body = {
      branchId: draft.where === "branch" ? branchId : null,
      title: draft.title.trim(),
      body: draft.body.trim(),
      audience: draft.audience,
      mustRead: draft.mustRead,
      endsOn: draft.endsOn || null,
    };
    try {
      await send("/hr/announcements", body, keyFor("announcement", body));
      onSaved();
    } catch (reason) {
      setError(
        peopleError(
          reason,
          isArabic,
          p("تعذر نشر الإعلان.", "Could not publish the announcement."),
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
      title={p("إعلان جديد", "New announcement")}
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
        <SelectField
          label={p("لمن", "For")}
          name="where"
          onChange={(event) =>
            setDraft((d) => ({ ...d, where: event.target.value }))
          }
          value={draft.where}
        >
          <option value="branch">
            {p(`موظفو ${branchName}`, `The staff of ${branchName}`)}
          </option>
          <option value="all">
            {p("موظفو كل الفروع", "The staff of every branch")}
          </option>
        </SelectField>
        <TextField
          error={
            checked && !titleOk
              ? p("اكتب العنوان.", "Write the title.")
              : undefined
          }
          label={p("العنوان", "Title")}
          maxLength={160}
          name="title"
          onChange={(event) =>
            setDraft((d) => ({ ...d, title: event.target.value }))
          }
          required
          value={draft.title}
        />
        <TextAreaField
          error={
            checked && !bodyOk
              ? p("اكتب نص الإعلان.", "Write the announcement.")
              : undefined
          }
          label={p("النص", "Text")}
          maxLength={4000}
          name="body"
          onChange={(event) =>
            setDraft((d) => ({ ...d, body: event.target.value }))
          }
          required
          rows={5}
          value={draft.body}
        />
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold">
            {p(
              "يصل إلى (بلا اختيار: الجميع)",
              "Reaches (choose none for everybody)",
            )}
          </legend>
          <div className="flex flex-wrap gap-4">
            {Object.entries(CLASSIFICATION_LABELS).map(([key, words]) => (
              <CheckboxField
                checked={draft.audience.includes(key as Classification)}
                key={key}
                label={say(words, isArabic)}
                onChange={(event) =>
                  setDraft((d) => ({
                    ...d,
                    audience: event.target.checked
                      ? [...d.audience, key as Classification]
                      : d.audience.filter((c) => c !== key),
                  }))
                }
              />
            ))}
          </div>
        </fieldset>
        <TextField
          label={p("آخر يوم يظهر فيه", "Last day it shows")}
          name="endsOn"
          onChange={(event) =>
            setDraft((d) => ({ ...d, endsOn: event.target.value }))
          }
          type="date"
          value={draft.endsOn}
        />
        <CheckboxField
          checked={draft.mustRead}
          helpText={p(
            "يظهر للموظف أعلى التطبيق حتى يؤكد قراءته.",
            "It stays at the top of the app until each person confirms it.",
          )}
          label={p("قراءته مطلوبة", "Must be read")}
          onChange={(event) =>
            setDraft((d) => ({ ...d, mustRead: event.target.checked }))
          }
        />
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} variant="secondary">
            {p("إلغاء", "Cancel")}
          </Button>
          <Button loading={saving} type="submit">
            {p("نشر الإعلان", "Publish")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function ReadersModal({
  branchId,
  row,
  isArabic,
  onClose,
}: {
  branchId: string;
  row: Announcement;
  isArabic: boolean;
  onClose: () => void;
}) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [readers, setReaders] = useState<AnnouncementReader[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<AnnouncementReader[]>(
      `/hr/announcements/${encodeURIComponent(row.id)}/readers${query({ branchId })}`,
    )
      .then((answer) => {
        if (active) setReaders(answer);
      })
      .catch((reason: unknown) => {
        if (active)
          setError(
            peopleError(
              reason,
              isArabic,
              p("تعذر تحميل القراء.", "Could not load the readers."),
            ),
          );
      });
    return () => {
      active = false;
    };
  }, [branchId, row.id, isArabic]);

  return (
    <Modal closeLabel={p("إغلاق", "Close")} onClose={onClose} title={row.title}>
      <div className="text-sm">
        {error && <InlineAlert message={error} />}
        {!readers && !error && (
          <LoadingState label={p("جارٍ التحميل…", "Loading…")} />
        )}
        {readers?.length === 0 && (
          <p className="text-slate-500">
            {p(
              "لا يصل هذا الإعلان إلى أحد في هذا الفرع.",
              "It reaches nobody at this branch.",
            )}
          </p>
        )}
        <ul className="divide-y divide-slate-100">
          {readers?.map((r) => (
            <li
              className="flex flex-wrap items-center justify-between gap-2 py-2"
              key={r.userId}
            >
              <span className="font-semibold">{r.name}</span>
              {r.readAt ? (
                <StatusBadge tone="success">
                  {momentText(r.readAt, isArabic)}
                </StatusBadge>
              ) : (
                <StatusBadge tone="warning">
                  {p("لم يقرأه", "Not read")}
                </StatusBadge>
              )}
            </li>
          ))}
        </ul>
      </div>
    </Modal>
  );
}
