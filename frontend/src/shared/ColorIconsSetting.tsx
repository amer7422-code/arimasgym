import { persistColorIcons, useColorIcons } from './iconStylePreference';

type Props = { isArabic: boolean; userId: string | null | undefined; liquidActive: boolean };

/** UI-ICONS-01: turns the coloured section icons of the liquid glass style on or off, for this person on this device. */
export default function ColorIconsSetting({ isArabic, userId, liquidActive }: Props) {
  const enabled = useColorIcons(userId);
  const save = (next: boolean) => {
    try {
      persistColorIcons(userId, next, window.localStorage);
    } catch {
      // Storage blocked: nothing to keep.
    }
  };

  return (
    <div className="space-y-2">
      <label className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 p-3" htmlFor="color-section-icons">
        <span className="min-w-0">
          <span className="block text-sm font-bold text-slate-900">{isArabic ? 'أيقونات الأقسام الملوّنة' : 'Colourful section icons'}</span>
          <span className="mt-0.5 block text-xs leading-5 text-slate-500">
            {isArabic
              ? 'في نمط الزجاج السائل، تظهر أيقونة كل قسم في مربع بلونه، والأيقونات المستقلة في مربع أبيض، وباقي الأيقونات بلون وظيفتها. إيقافه يعيدها كلها بلون واحد.'
              : 'In the liquid glass style, each section icon sits on a tile in its own colour, standalone icons on a white tile, and every other icon takes the colour of its job. Turning it off makes them all one colour.'}
          </span>
        </span>
        <input checked={enabled} className="mt-1 h-5 w-5 shrink-0" id="color-section-icons" onChange={(event) => save(event.target.checked)} role="switch" type="checkbox" />
      </label>
      {!liquidActive && (
        <p className="text-xs leading-5 text-slate-500" role="note">
          {isArabic ? 'يظهر أثر هذا المفتاح حين يكون نمط ألوان الواجهة «الزجاج السائل».' : 'This switch shows its effect when the interface colour style is liquid glass.'}
        </p>
      )}
    </div>
  );
}
