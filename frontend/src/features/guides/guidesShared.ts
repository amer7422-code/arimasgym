import { ApiError } from "../../api/client";

// SMALL-01: the library of how-to articles and videos, as the server sends it (src/guides).

export type Guide = {
  id: string;
  title: string;
  section: string | null;
  body: string | null;
  videoUrl: string | null;
  sortOrder: number;
  isPublished: boolean;
  createdAt: string;
  updatedAt: string;
};

export type GuidesAnswer = { guides: Guide[]; actions: { manage: boolean } };

export type GuideGroup = { section: string | null; guides: Guide[] };

/** The guides that hold the words, under their sections in the order they were first met; those without one come last. */
export function groupGuides(
  guides: readonly Guide[],
  search: string,
): GuideGroup[] {
  const words = search.trim().toLowerCase();
  const found = guides.filter(
    (guide) =>
      !words ||
      [guide.title, guide.section, guide.body].some((text) =>
        text?.toLowerCase().includes(words),
      ),
  );
  const groups = new Map<string, Guide[]>();
  for (const guide of found) {
    const key = guide.section ?? "";
    groups.set(key, [...(groups.get(key) ?? []), guide]);
  }
  return [...groups]
    .sort(([a], [b]) => Number(a === "") - Number(b === ""))
    .map(([section, list]) => ({ section: section || null, guides: list }));
}

/** Only an https address opens; the server refuses any other, and this keeps an old row from becoming a link. */
export function safeVideo(url: string | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

/** The name of the site a video opens on. */
export function videoSite(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

const REFUSALS: [string, string][] = [
  [
    "The video link must start with https://",
    "رابط الفيديو يجب أن يكون عنواناً كاملاً يبدأ بـ https.",
  ],
  ["Write the article or add a video link", "اكتب الشرح أو أضف رابط فيديو."],
  ["Guide not found", "لم يعد هذا الشرح موجوداً."],
];

export function guideError(
  reason: unknown,
  isArabic: boolean,
  fallback: string,
): string {
  if (!(reason instanceof ApiError || reason instanceof Error)) return fallback;
  const known = REFUSALS.find(([start]) => reason.message.startsWith(start));
  return known && isArabic ? known[1] : reason.message;
}
