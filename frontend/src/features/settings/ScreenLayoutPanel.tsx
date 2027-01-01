import { useEffect, useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import { AlertCircle, Save } from '../../shared/ui/solidGlyphs';
import { ApiError } from '../../api/client';
import { AppIcon, type AppIconName } from '../../shared/ui/AppIcon';
import { SettingToggleRow } from '../../shared/ui/SettingToggleRow';
import { notify } from '../../shared/ui/Toast';
import { loadScreenLayouts, saveScreenLayout, SCREEN_CATALOG, type FieldMode, type ScreenLayout, type ShowMode } from '../../shared/screenLayout/screenLayouts';

// UI-KIT-02: Settings page for one screen's layout, drawn from the screen's catalog entry, so a screen added later
// gets its page by adding labels. Each field: on or off, and required or optional while on. Each button and
// column: on or off. The server checks the permission and every value, and enforces what is required.
export default function ScreenLayoutPanel({ isArabic, screen, icon }: { isArabic: boolean; screen: string; icon: AppIconName }) {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const entry = SCREEN_CATALOG[screen];
  const [draft, setDraft] = useState<ScreenLayout | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const titleId = `screen-layout-${screen}`;

  useEffect(() => {
    let active = true;
    loadScreenLayouts(true)
      .then((layouts) => { if (active) setDraft(layouts.find((layout) => layout.screen === screen) ?? null); })
      .catch((reason: unknown) => { if (active) setError(reason instanceof ApiError ? reason.message : pick('تعذر تحميل الإعدادات.', 'Could not load the settings.')); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [screen]);

  if (!entry) return null;

  const setField = (key: string, mode: FieldMode) => setDraft((d) => (d ? { ...d, fields: { ...d.fields, [key]: mode } } : d));
  const setShow = (group: 'buttons' | 'columns', key: string, mode: ShowMode) => setDraft((d) => (d ? { ...d, [group]: { ...d[group], [key]: mode } } : d));

  async function save() {
    if (!draft) return;
    setSaving(true); setError(null);
    try {
      setDraft(await saveScreenLayout(screen, { fields: draft.fields, buttons: draft.buttons, columns: draft.columns }));
      notify(pick('حُفظ تخصيص الشاشة.', 'Screen layout saved.'));
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : pick('تعذر حفظ الإعدادات.', 'Could not save the settings.'));
    } finally {
      setSaving(false);
    }
  }

  const label = (value: { ar: string; en: string }) => (isArabic ? value.ar : value.en);
  const readOnly = draft !== null && !draft.canManage;

  return (
    <section aria-labelledby={titleId} className="space-y-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
      <header className="flex items-center gap-3 border-b border-slate-100 pb-4">
        <AppIcon className="settings-card-icon grid h-10 w-10 place-items-center rounded-xl" iconClassName="h-5 w-5" name={icon} variant="badge" />
        <div>
          <h2 className="text-lg font-black" id={titleId}>{label(entry.title)}</h2>
          <p className="text-sm text-slate-500">{label(entry.description)} {pick('الإخفاء لا يغيّر الصلاحيات، والحقل الإلزامي يُفرض عند الحفظ أيضاً.', 'Hiding does not change permissions, and a required field is also enforced when saving.')}</p>
        </div>
      </header>
      {loading && <p className="flex items-center gap-2 text-sm text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" />{pick('جارٍ التحميل…', 'Loading…')}</p>}
      {error && <p className="flex items-center gap-2 rounded-xl bg-rose-50 p-3 text-sm text-rose-800" role="alert"><AlertCircle className="h-4 w-4" />{error}</p>}
      {draft && <div className="space-y-4">
        {Object.keys(entry.fields).length > 0 && <fieldset disabled={readOnly}>
          <legend className="text-sm font-bold text-slate-500">{pick('الحقول', 'Fields')}</legend>
          {Object.entries(entry.fields).map(([key, text]) => {
            const mode = draft.fields[key] ?? 'OPTIONAL';
            return (
              <SettingToggleRow
                checked={mode !== 'HIDDEN'}
                disabled={readOnly}
                isArabic={isArabic}
                key={key}
                label={label(text)}
                onChange={(on) => setField(key, on ? 'OPTIONAL' : 'HIDDEN')}
                onRequirementChange={(value) => setField(key, value === 'required' ? 'REQUIRED' : 'OPTIONAL')}
                requirement={entry.neverRequired?.includes(key) ? undefined : mode === 'REQUIRED' ? 'required' : 'optional'}
              />
            );
          })}
        </fieldset>}
        {(['buttons', 'columns'] as const).map((group) => Object.keys(entry[group]).length > 0 && (
          <fieldset disabled={readOnly} key={group}>
            <legend className="text-sm font-bold text-slate-500">{group === 'buttons' ? pick('الأزرار', 'Buttons') : (entry.columnsTitle ? pick(entry.columnsTitle.ar, entry.columnsTitle.en) : pick('أعمدة الجدول', 'Table columns'))}</legend>
            {Object.entries(entry[group]).map(([key, text]) => (
              <SettingToggleRow
                checked={draft[group][key] !== 'HIDDEN'}
                disabled={readOnly}
                isArabic={isArabic}
                key={key}
                label={label(text)}
                onChange={(on) => setShow(group, key, on ? 'SHOWN' : 'HIDDEN')}
              />
            ))}
          </fieldset>
        ))}
        {!readOnly && <button className="primary-button" disabled={saving} onClick={() => void save()} type="button">{saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}{pick('حفظ', 'Save')}</button>}
      </div>}
    </section>
  );
}
