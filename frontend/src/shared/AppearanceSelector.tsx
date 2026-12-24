import {
  APPEARANCES,
  persistAppearance,
  useAppearance,
  type Appearance,
} from './appearance';

type AppearanceSelectorProps = {
  isArabic: boolean;
  /** The dark look belongs to the liquid glass style; in the others the choice waits, and says so. */
  liquidActive?: boolean;
};

const LABELS: Record<Appearance, { ar: string; en: string }> = {
  auto: { ar: 'تلقائي', en: 'Automatic' },
  light: { ar: 'فاتح', en: 'Light' },
  dark: { ar: 'داكن', en: 'Dark' },
};

/** APPLE-03: automatic, light or dark, for this device. */
export default function AppearanceSelector({
  isArabic,
  liquidActive = true,
}: AppearanceSelectorProps) {
  const appearance = useAppearance();
  return (
    <div className="space-y-2">
      <div
        aria-label={isArabic ? "المظهر" : "Appearance"}
        className="view-switch flex w-fit gap-1 rounded-xl bg-slate-100 p-1"
        role="group"
      >
        {APPEARANCES.map((option) => (
          <button
            aria-pressed={appearance === option}
            className={`rounded-lg px-4 py-1.5 text-sm ${appearance === option ? "bg-white font-bold text-slate-900 shadow-sm" : "text-slate-600"}`}
            key={option}
            onClick={() => persistAppearance(option, window.localStorage)}
            type="button"
          >
            {isArabic ? LABELS[option].ar : LABELS[option].en}
          </button>
        ))}
      </div>
      {!liquidActive && (
        <p className="text-xs leading-5 text-slate-500" role="note">
          {isArabic
            ? "يظهر المظهر الداكن حين يكون نمط ألوان الواجهة «الزجاج السائل»."
            : "The dark look shows when the interface colour style is liquid glass."}
        </p>
      )}
    </div>
  );
}
