import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import { formatDate } from "../../shared/formatters";
import { useAutoRefresh } from "../../shared/liveSync/useAutoRefresh";
import {
  isShown,
  useScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import AppIcon from "../../shared/ui/AppIcon";
import { askConfirm } from "../../shared/ui/ConfirmDialog";
import { Button, StatusBadge } from "../../shared/ui/Controls";
import Modal from "../../shared/ui/Modal";
import {
  EmptyState,
  InlineAlert,
  LoadingState,
  PageHeader,
} from "../../shared/ui/Primitives";
import { SearchField } from "../../shared/ui/SearchField";
import { FileText, PlayCircle } from "../../shared/ui/solidGlyphs";
import { notify } from "../../shared/ui/Toast";
import GuideForm from "./GuideForm";
import {
  groupGuides,
  guideError,
  safeVideo,
  videoSite,
  type Guide,
  type GuidesAnswer,
} from "./guidesShared";

// SMALL-01: How-to library. The owner (guide.manage) writes short articles and adds video links; every staff member reads
// them. An article shows as plain text with its lines kept, and a video opens on its own site in a new page.
type Props = { isArabic: boolean; onOpenSettings?: () => void };

export default function GuidesPage({ isArabic, onOpenSettings }: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const layout = useScreenLayout("guides");
  const [data, setData] = useState<GuidesAnswer | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [reading, setReading] = useState<Guide | null>(null);
  const [writing, setWriting] = useState<Guide | "new" | null>(null);
  const version = useRef(0);

  const load = useCallback(
    async (quiet = false) => {
      const mine = quiet ? version.current : ++version.current;
      if (!quiet) {
        setLoading(true);
        setError(null);
      }
      try {
        const answer = await apiRequest<GuidesAnswer>("/guides");
        if (mine !== version.current) return;
        setData(answer);
        setError(null);
      } catch (reason) {
        if (quiet) throw reason;
        if (mine !== version.current) return;
        setError(
          guideError(
            reason,
            isArabic,
            isArabic ? "تعذر تحميل الشروحات." : "Could not load the guides.",
          ),
        );
      } finally {
        if (!quiet && mine === version.current) setLoading(false);
      }
    },
    [isArabic],
  );
  useEffect(() => {
    void load();
  }, [load]);
  useAutoRefresh(() => load(true), { enabled: !loading && writing === null });

  const guides = data?.guides ?? [];
  const manage = data?.actions.manage ?? false;
  const groups = groupGuides(guides, search);
  const sections = [
    ...new Set(
      guides.flatMap((guide) => (guide.section ? [guide.section] : [])),
    ),
  ];
  const nextOrder = Math.min(
    9999,
    guides.reduce((most, guide) => Math.max(most, guide.sortOrder), 0) + 1,
  );

  async function remove(guide: Guide) {
    const sure = await askConfirm({
      title: p(`حذف «${guide.title}»؟`, `Delete "${guide.title}"?`),
      message: p(
        "لا يمكن استرجاعه. لإخفائه عن الفريق فقط، أوقف «يظهر للفريق».",
        'It cannot be brought back. To only hide it, switch off "Shown to the team".',
      ),
      tone: "danger",
      confirmLabel: p("حذف", "Delete"),
    });
    if (!sure) return;
    try {
      await apiRequest<void>(`/guides/${encodeURIComponent(guide.id)}`, {
        method: "DELETE",
      });
      setReading(null);
      notify(p("حُذف الشرح.", "Guide deleted."), { tone: "success" });
      await load();
    } catch (reason) {
      notify(
        guideError(
          reason,
          isArabic,
          p("تعذر حذف الشرح.", "Could not delete the guide."),
        ),
        { tone: "error" },
      );
    }
  }

  const videoLink = (url: string) => (
    <a
      className="secondary-button"
      href={url}
      rel="noopener noreferrer"
      target="_blank"
    >
      <PlayCircle aria-hidden="true" className="h-4 w-4" />
      {p("مشاهدة الفيديو", "Watch the video")}
      <bdi className="text-xs font-normal text-slate-500">{videoSite(url)}</bdi>
      <span className="sr-only">
        {p("يفتح في صفحة جديدة", "opens in a new page")}
      </span>
    </a>
  );

  const card = (guide: Guide) => {
    const video = safeVideo(guide.videoUrl);
    const Icon = video && !guide.body ? PlayCircle : FileText;
    return (
      <li
        className="flex flex-col gap-3 rounded-ui-card border border-border-default bg-surface p-4"
        key={guide.id}
      >
        <div className="flex items-start gap-3">
          <Icon
            aria-hidden="true"
            className="mt-1 h-5 w-5 shrink-0 text-slate-500"
          />
          <div className="min-w-0 flex-1">
            <h3 className="font-bold text-slate-950">{guide.title}</h3>
            {guide.body && (
              <p className="mt-1 line-clamp-2 text-sm leading-6 text-slate-600">
                {guide.body}
              </p>
            )}
            {isShown(layout, "columns", "updatedAt") && (
              <p className="mt-1 text-xs text-slate-500">
                {p("آخر تعديل", "Last changed")}{" "}
                {formatDate(guide.updatedAt, isArabic ? "ar-EG" : "en-GB")}
              </p>
            )}
          </div>
          {!guide.isPublished && (
            <StatusBadge status="DRAFT" tone="warning">
              {p("مخفي عن الفريق", "Hidden from the team")}
            </StatusBadge>
          )}
        </div>
        <div className="mt-auto flex flex-wrap gap-2">
          {guide.body && (
            <Button
              onClick={() => setReading(guide)}
              size="sm"
              variant="secondary"
            >
              {p("قراءة", "Read")}
              <span className="sr-only">{guide.title}</span>
            </Button>
          )}
          {video && videoLink(video)}
          {manage && (
            <Button
              onClick={() => setWriting(guide)}
              size="sm"
              variant="tertiary"
            >
              {p("تعديل", "Edit")}
              <span className="sr-only">{guide.title}</span>
            </Button>
          )}
          {manage && (
            <Button
              onClick={() => void remove(guide)}
              size="sm"
              variant="tertiary"
            >
              {p("حذف", "Delete")}
              <span className="sr-only">{guide.title}</span>
            </Button>
          )}
        </div>
      </li>
    );
  };

  const readingVideo = safeVideo(reading?.videoUrl ?? null);
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        actions={
          (onOpenSettings || manage) && (
            <>
              {onOpenSettings && (
                <Button onClick={onOpenSettings} variant="secondary">
                  {p("تخصيص الصفحة", "Customise the page")}
                </Button>
              )}
              {manage && (
                <Button onClick={() => setWriting("new")}>
                  {p("شرح جديد", "New guide")}
                </Button>
              )}
            </>
          )
        }
        description={p(
          "شروحات مكتوبة وفيديوهات تعلّم الفريق كيف يعمل في النادي وعلى النظام.",
          "Articles and videos that show the team how to work at the club and on the system.",
        )}
        eyebrow={p("الموظفون", "Staff")}
        icon="guides"
        title={p("مكتبة الشروحات", "How-to library")}
      />
      {error ? (
        <InlineAlert
          action={
            <Button onClick={() => void load()} size="sm" variant="secondary">
              {p("إعادة المحاولة", "Try again")}
            </Button>
          }
          message={error}
        />
      ) : loading && !data ? (
        <LoadingState label={p("جارٍ التحميل…", "Loading…")} />
      ) : guides.length === 0 ? (
        <EmptyState
          action={
            manage && (
              <Button onClick={() => setWriting("new")}>
                {p("شرح جديد", "New guide")}
              </Button>
            )
          }
          description={
            manage
              ? p(
                  "اكتب خطوات عمل متكررة، مثل فتح الصندوق أو تسجيل عضو.",
                  "Write the steps of everyday work, like opening the drawer or adding a member.",
                )
              : p(
                  "تظهر الشروحات هنا بعد أن تكتبها الإدارة.",
                  "Guides show here once the management writes them.",
                )
          }
          icon={<AppIcon name="guides" variant="tile" />}
          title={p("لا شروحات بعد", "No guides yet")}
        />
      ) : (
        <>
          <SearchField
            clearLabel={p("مسح البحث", "Clear the search")}
            label={p("ابحث في الشروحات", "Search the guides")}
            onChange={setSearch}
            value={search}
          />
          {groups.length === 0 && (
            <EmptyState
              action={
                <Button onClick={() => setSearch("")} variant="secondary">
                  {p("عرض كل الشروحات", "Show every guide")}
                </Button>
              }
              icon={<AppIcon name="guides" variant="tile" />}
              title={p("لا شرح يطابق البحث", "No guide matches")}
            />
          )}
          {groups.map((group) => (
            <section className="space-y-3" key={group.section ?? ""}>
              {(group.section || groups.length > 1) && (
                <h2 className="text-lg font-black text-slate-950">
                  {group.section ?? p("شروحات أخرى", "Other guides")}
                </h2>
              )}
              <ul className="grid gap-3 md:grid-cols-2">
                {group.guides.map(card)}
              </ul>
            </section>
          ))}
        </>
      )}
      {reading && (
        <Modal
          closeLabel={p("إغلاق", "Close")}
          onClose={() => setReading(null)}
          title={reading.title}
          wide
        >
          <div className="space-y-4">
            {reading.section && (
              <p className="text-sm font-bold text-slate-500">
                {reading.section}
              </p>
            )}
            <p
              className="whitespace-pre-wrap break-words leading-8 text-slate-800"
              dir="auto"
            >
              {reading.body}
            </p>
            {readingVideo && videoLink(readingVideo)}
          </div>
        </Modal>
      )}
      {writing !== null && (
        <GuideForm
          guide={writing === "new" ? null : writing}
          isArabic={isArabic}
          layout={layout}
          nextOrder={nextOrder}
          onClose={() => setWriting(null)}
          onSaved={() => {
            setWriting(null);
            notify(p("حُفظ الشرح.", "Guide saved."), { tone: "success" });
            void load();
          }}
          sections={sections}
        />
      )}
    </div>
  );
}
