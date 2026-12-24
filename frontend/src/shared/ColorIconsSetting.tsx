import { persistColorIcons, persistSecondaryIconStyle, persistStatusSymbols, useColorIcons, useSecondaryIconStyle, useStatusSymbols } from './iconStylePreference';

type Props = { isArabic: boolean; userId: string | null | undefined; liquidActive: boolean };

/** UI-ICONS-01: turns the coloured section icons of the liquid glass style on or off, for this person on this device. */
export default function ColorIconsSetting({ isArabic, userId, liquidActive }: Props) {
  const enabled = useColorIcons(userId);
  const secondaryTiles = useSecondaryIconStyle(userId) === 'tile';
  const statusSymbols = useStatusSymbols(userId);
  const save = (next: boolean) => {
    try {
      persistColorIcons(userId, next, window.localStorage);
    } catch {
      // Storage blocked: nothing to keep.
    }
  };
  const saveSecondary = (next: boolean) => {
    try {
      persistSecondaryIconStyle(userId, next ? 'tile' : 'plain', window.localStorage);
    } catch {
      // Storage blocked: nothing to keep.
    }
  };
  const saveStatusSymbols = (next: boolean) => {
    try {
      persistStatusSymbols(userId, next, window.localStorage);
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
      <label className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 p-3" htmlFor="secondary-icon-tiles">
        <span className="min-w-0">
          <span className="block text-sm font-bold text-slate-900">{isArabic ? 'مربعات بيضاء للأيقونات الثانوية' : 'White tiles for secondary icons'}</span>
          <span className="mt-0.5 block text-xs leading-5 text-slate-500">
            {isArabic
              ? 'أزرار الأيقونات الصغيرة في الجداول والصفوف تظهر في مربع أبيض بإطار خفيف، والرمز بلون وظيفته. إيقافه يتركها رموزاً بلا مربع.'
              : 'Small icon buttons in tables and rows sit on a white tile with a light outline, the drawing in the colour of its job. Turning it off leaves them as drawings with no tile.'}
          </span>
        </span>
        <input checked={secondaryTiles} className="mt-1 h-5 w-5 shrink-0" disabled={!enabled} id="secondary-icon-tiles" onChange={(event) => saveSecondary(event.target.checked)} role="switch" type="checkbox" />
      </label>
      {!liquidActive && (
        <p className="text-xs leading-5 text-slate-500" role="note">
          {isArabic ? 'يظهر أثر المفتاحين أعلاه حين يكون نمط ألوان الواجهة «الزجاج السائل».' : 'The two switches above show their effect when the interface colour style is liquid glass.'}
        </p>
      )}
      <label className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 p-3" htmlFor="status-symbols">
        <span className="min-w-0">
          <span className="block text-sm font-bold text-slate-900">{isArabic ? 'رموز الحالات ودوائر الأسماء' : 'State symbols and name circles'}</span>
          <span className="mt-0.5 block text-xs leading-5 text-slate-500">
            {isArabic
              ? 'أيقونة القسم بجانب عنوان كل صفحة، ورمز بجانب كل حالة وطريقة دفع، ودائرة بأول حرف من اسم الشخص، ومربع للتاريخ، وشريط للمتبقي، ورسوم بيانية في التقارير، ورمز لكل رسالة، وزرّا الزيادة والنقصان بجانب الأعداد، في كل أنماط الألوان. إيقافه يُبقي الكلمات والأرقام وحدها.'
              : 'The section icon beside each page title, a drawing beside each state and payment method, a circle with the first letter of a person, a tile for a date, a bar for what is left, charts in the reports, a drawing on each message, and less and more beside numbers, in every colour style. Turning it off leaves the words and numbers alone.'}
          </span>
        </span>
        <input checked={statusSymbols} className="mt-1 h-5 w-5 shrink-0" id="status-symbols" onChange={(event) => saveStatusSymbols(event.target.checked)} role="switch" type="checkbox" />
      </label>
    </div>
  );
}
