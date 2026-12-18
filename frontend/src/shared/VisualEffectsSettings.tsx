import {
  DEFAULT_VISUAL_EFFECTS,
  VISUAL_EFFECT_IDS,
  persistVisualEffects,
  useVisualEffects,
  type VisualEffectId,
  type VisualEffectsPreference,
} from './visualEffectsPreference';

type Props = { isArabic: boolean; userId: string | null | undefined };

const LABELS: Record<VisualEffectId, { ar: [string, string]; en: [string, string] }> = {
  numberTicker: {
    ar: ['عدّاد الأرقام', 'تعدّ أرقام ملخص اليوم من الصفر حتى قيمتها عند ظهورها.'],
    en: ['Counting numbers', "Today's summary numbers count up to their value when they appear."],
  },
  blurFade: {
    ar: ['ظهور تدريجي', 'تظهر بطاقات لوحة التحكم بتلاشٍ ناعم عند فتح الصفحة.'],
    en: ['Soft entrance', 'Dashboard cards fade in gently when the page opens.'],
  },
  borderBeam: {
    ar: ['إطار مضيء', 'ضوء خفيف يدور حول بطاقات ملخص اليوم بألوان هوية النادي.'],
    en: ['Glowing border', "A soft light circles today's summary cards in the club colours."],
  },
};

function Toggle({ id, label, hint, checked, disabled, onChange }: { id: string; label: string; hint: string; checked: boolean; disabled?: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className={`flex items-start justify-between gap-3 rounded-xl border border-slate-200 p-3 ${disabled ? 'opacity-60' : ''}`} htmlFor={id}>
      <span className="min-w-0">
        <span className="block text-sm font-bold text-slate-900">{label}</span>
        <span className="mt-0.5 block text-xs leading-5 text-slate-500">{hint}</span>
      </span>
      <input checked={checked} className="mt-1 h-5 w-5 shrink-0" disabled={disabled} id={id} onChange={(event) => onChange(event.target.checked)} role="switch" type="checkbox" />
    </label>
  );
}

/** UI-FX-01: the Magic UI motion effects, each with its own switch, for this person on this device. */
export default function VisualEffectsSettings({ isArabic, userId }: Props) {
  const { preference, reducedMotion } = useVisualEffects(userId);
  const save = (next: VisualEffectsPreference) => {
    try {
      persistVisualEffects(userId, next, window.localStorage);
    } catch {
      // Storage blocked: nothing to keep.
    }
  };
  const isDefault = JSON.stringify(preference) === JSON.stringify(DEFAULT_VISUAL_EFFECTS);

  return (
    <div className="space-y-3">
      {reducedMotion && (
        <p className="rounded-xl bg-amber-50 p-3 text-xs leading-5 text-amber-900" role="status">
          {isArabic ? 'جهازك مضبوط على تقليل الحركة، لذلك تبقى المؤثرات متوقفة مهما كانت المفاتيح هنا.' : 'This device asks for reduced motion, so the effects stay off whatever the switches here say.'}
        </p>
      )}
      <Toggle
        checked={preference.enabled}
        hint={isArabic ? 'إيقافه يوقف كل المؤثرات دفعة واحدة.' : 'Turning it off stops every effect at once.'}
        id="visual-effects-enabled"
        label={isArabic ? 'المؤثرات الحركية' : 'Motion effects'}
        onChange={(checked) => save({ ...preference, enabled: checked })}
      />
      <div className="grid gap-2 sm:grid-cols-3">
        {VISUAL_EFFECT_IDS.map((effect) => {
          const [label, hint] = LABELS[effect][isArabic ? 'ar' : 'en'];
          return (
            <Toggle
              checked={preference[effect]}
              disabled={!preference.enabled}
              hint={hint}
              id={`visual-effect-${effect}`}
              key={effect}
              label={label}
              onChange={(checked) => save({ ...preference, [effect]: checked })}
            />
          );
        })}
      </div>
      {!isDefault && (
        <button className="secondary-button" onClick={() => save({ ...DEFAULT_VISUAL_EFFECTS })} type="button">
          {isArabic ? 'استعادة الافتراضي' : 'Restore the default'}
        </button>
      )}
    </div>
  );
}
