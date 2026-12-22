import { useEffect, useState } from 'react';
import { AppIcon } from '../../shared/ui/AppIcon';
import { SettingToggleRow } from '../../shared/ui/SettingToggleRow';
import { LoaderCircle, Save } from 'lucide-react';
import { AlertCircle, CheckCircle2 } from '../../shared/ui/solidGlyphs';
import { ApiError, apiRequest } from '../../api/client';
import { FILE_TAB_SETTINGS, REPORT_SETTINGS, type StaffScreenSettings } from '../hr/staffScreensShared';

// HR-SCREENS-06: Settings → Staff and access → Staff screens (hr.screens.manage). Each switch shows or hides one tab
// of the employee file, one staff report or the trainer workspace for everyone. Permissions still decide who sees
// what is shown; a hidden part is refused by the server too.
export default function StaffScreensSettingsPanel({ isArabic }: { isArabic: boolean }) {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const [draft, setDraft] = useState<StaffScreenSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let active = true;
    apiRequest<StaffScreenSettings>('/hr/screen-settings')
      .then((loaded) => { if (active) setDraft(loaded); })
      .catch((reason: unknown) => { if (active) setError(reason instanceof ApiError ? reason.message : pick('تعذر تحميل الإعدادات.', 'Could not load the settings.')); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  function change(key: keyof StaffScreenSettings, value: boolean) {
    setDraft((d) => (d ? { ...d, [key]: value } : d));
    setSaved(false);
  }

  async function save() {
    if (!draft) return;
    setSaving(true); setError(null);
    try {
      setDraft(await apiRequest<StaffScreenSettings>('/hr/screen-settings', { method: 'PUT', body: draft }));
      setSaved(true);
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : pick('تعذر حفظ الإعدادات.', 'Could not save the settings.'));
    } finally {
      setSaving(false);
    }
  }

  const group = (title: string, items: { key: keyof StaffScreenSettings; label: { ar: string; en: string } }[]) => draft && (
    <fieldset>
      <legend className="text-sm font-bold text-slate-500">{title}</legend>
      {items.map((item) => (
        <SettingToggleRow
          checked={draft[item.key]}
          isArabic={isArabic}
          key={item.key}
          label={isArabic ? item.label.ar : item.label.en}
          onChange={(value) => change(item.key, value)}
        />
      ))}
    </fieldset>
  );

  return (
    <section aria-labelledby="staff-screens-settings" className="space-y-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
      <header className="flex items-center gap-3 border-b border-slate-100 pb-4">
        <AppIcon className="settings-card-icon grid h-10 w-10 place-items-center rounded-xl" iconClassName="h-5 w-5" name="staffScreens" variant="badge" />
        <div>
          <h2 className="text-lg font-black" id="staff-screens-settings">{pick('شاشات الموظفين', 'Staff screens')}</h2>
          <p className="text-sm text-slate-500">{pick('ما يظهر للجميع من ملف الموظف والتقارير ومساحة المدرب. الصلاحيات تحدد من يرى ما يظهر.', 'What everyone sees of the employee file, the reports and the trainer workspace. Permissions decide who sees what is shown.')}</p>
        </div>
      </header>
      {loading && <p className="flex items-center gap-2 text-sm text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" />{pick('جارٍ التحميل…', 'Loading…')}</p>}
      {error && <p className="flex items-center gap-2 rounded-xl bg-rose-50 p-3 text-sm text-rose-800" role="alert"><AlertCircle className="h-4 w-4" />{error}</p>}
      {draft && <div className="space-y-4">
        {group(pick('تبويبات ملف الموظف', 'Employee file tabs'), FILE_TAB_SETTINGS)}
        {group(pick('تقارير الموظفين', 'Staff reports'), REPORT_SETTINGS)}
        {group(pick('المدربون', 'Trainers'), [{ key: 'trainerWorkspace', label: { ar: 'مساحة المدرب (أعضاؤه ويومه)', en: 'Trainer workspace (their members and their day)' } }])}
        <div className="flex items-center gap-3">
          <button className="primary-button" disabled={saving} onClick={() => void save()} type="button">{saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}{pick('حفظ', 'Save')}</button>
          {saved && <span className="flex items-center gap-1 text-sm text-emerald-700" role="status"><CheckCircle2 className="h-4 w-4" />{pick('حُفظت الإعدادات.', 'Settings saved.')}</span>}
        </div>
      </div>}
    </section>
  );
}
