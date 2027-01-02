import AppIcon from "../../shared/ui/AppIcon";
import { BADGES, badgeName, type Badge } from "./staffPointsShared";

// POINTS-01: somebody's badges in a line: the drawing with its name, so no badge is known by its colour alone.
export default function BadgeMarks({
  badges,
  isArabic,
}: {
  badges: readonly Badge[];
  isArabic: boolean;
}) {
  if (badges.length === 0) return <span className="text-slate-500">—</span>;
  return (
    <ul
      aria-label={isArabic ? "الشارات" : "Badges"}
      className="flex flex-wrap gap-1.5"
    >
      {badges.map((badge) => (
        <li
          className="inline-flex min-h-7 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold"
          key={badge}
        >
          {/* The tile brings each badge's own colour, as in the list of badges; the mark is its white ground here. */}
          <AppIcon
            className="grid size-4 shrink-0 place-items-center bg-transparent! shadow-none!"
            iconClassName="size-4"
            name={BADGES[badge].icon}
            variant="tile"
          />
          {badgeName(badge, isArabic)}
        </li>
      ))}
    </ul>
  );
}
