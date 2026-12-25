import { Stepper } from '../../shared/ui/Stepper';
import { useEffect, useMemo, useState } from 'react';
import { LoaderCircle, Plus, X } from 'lucide-react';
import { AlertCircle, CheckCircle2, Save } from '../../shared/ui/solidGlyphs';
import { AppIcon } from '../../shared/ui/AppIcon';
import { SettingToggleRow } from '../../shared/ui/SettingToggleRow';
import { ApiError, apiRequest } from '../../api/client';
import { packagesApi, type Package, type PackageType } from './packagesApi';

// SUB-CHANGE-01: Subscription settings → 4. Upgrade and change between packages (owner approved on 2026-12-23, with
// the additions from the owner's screenshots). Upgrades and downgrades both start off. Staff need "تغيير باقة
// الاشتراك" (subscription.change) in Roles; "تجاوز قواعد الترقية" (subscription.change.override) passes the time
// window, change count and package stages with a written reason. Only the change fields are sent, so the other sections
// keep what they have. A package's own days are saved at once with "Apply to the selected".

type ReasonMode = 'HIDDEN' | 'OPTIONAL' | 'REQUIRED';

export type ChangeSettings = {
  changeUpgradeEnabled: boolean;
  changeDowngradeEnabled: boolean;
  changeCreditMode: 'PAID' | 'LIST' | 'NONE';
  changeTransferredCredit: 'TRANSFER_FEE' | 'ORIGINAL_PAID';
  changeStartMode: 'TODAY_FULL' | 'KEEP_END';
  changeFee: string;
  changeDowngradeExcess: 'FORFEIT' | 'MEMBER_BALANCE';
  changeMaxCount: number;
  changeLockEdit: boolean;
  changeWindowEnabled: boolean;
  changeUpgradeDays: number;
  changeDowngradeDays: number;
  changeStageTypeIds: string[];
  changeReasonMode: ReasonMode;
  changeReasons: string[];
  changeCommission: 'ORIGINAL_SELLER' | 'CHANGE_STAFF';
  changeHistoryEnabled: boolean;
  changeHistoryThreshold: number;
};

const KEYS: (keyof ChangeSettings)[] = [
  'changeUpgradeEnabled', 'changeDowngradeEnabled', 'changeCreditMode', 'changeTransferredCredit', 'changeStartMode', 'changeFee',
  'changeDowngradeExcess', 'changeMaxCount', 'changeLockEdit', 'changeWindowEnabled', 'changeUpgradeDays', 'changeDowngradeDays',
  'changeStageTypeIds', 'changeReasonMode', 'changeReasons', 'changeCommission', 'changeHistoryEnabled', 'changeHistoryThreshold',
];

export function pickChangeSettings(s: ChangeSettings): ChangeSettings {
  return Object.fromEntries(KEYS.map((key) => [key, s[key]])) as ChangeSettings;
}

const clamp = (value: string, min: number, max: number) => Math.max(min, Math.min(max, Math.trunc(Number(value) || 0)));
const money = (value: string) => Math.min(9_999_999_999, Math.max(0, Number(value) || 0)).toFixed(2);

// The packages a filter shows: by length ("all" or a number of days) and by name or type.
export function visiblePackages(packages: Package[], duration: string, search: string): Package[] {
  const needle = search.trim().toLowerCase();
  return packages.filter((p) => !p.archivedAt
    && (duration === 'all' || p.durationDays === Number(duration))
    && (!needle || p.name.toLowerCase().includes(needle) || (p.typeName ?? '').toLowerCase().includes(needle)));
}

export default function ChangeSettingsPanel({ isArabic }: { isArabic: boolean }) {
  const t = text(isArabic);
  const [settings, setSettings] = useState<ChangeSettings | null>(null);
  const [feeInput, setFeeInput] = useState('0');
  const [newReason, setNewReason] = useState('');
  const [types, setTypes] = useState<PackageType[]>([]);
  const [packages, setPackages] = useState<Package[]>([]);
  const [duration, setDuration] = useState('all');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [custom, setCustom] = useState(true);
  const [ownUp, setOwnUp] = useState(7);
  const [ownDown, setOwnDown] = useState(7);
  const [applying, setApplying] = useState(false);
  const [applied, setApplied] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiRequest<ChangeSettings>('/subscription-settings'),
      packagesApi.types().catch(() => [] as PackageType[]),
      packagesApi.all().catch(() => [] as Package[]),
    ])
      .then(([loaded, loadedTypes, loadedPackages]) => {
        if (!active) return;
        setSettings(pickChangeSettings(loaded));
        setFeeInput(loaded.changeFee);
        setTypes(loadedTypes.filter((type) => type.isActive));
        setPackages(loadedPackages);
      })
      .catch((reason: unknown) => { if (active) setError(reason instanceof ApiError ? reason.message : t.loadFailed); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [t.loadFailed]);

  const shown = useMemo(() => visiblePackages(packages, duration, search), [packages, duration, search]);
  const durations = useMemo(() => [...new Set(packages.filter((p) => !p.archivedAt).map((p) => p.durationDays))].sort((a, b) => a - b), [packages]);

  function patch(change: Partial<ChangeSettings>) {
    setSaved(false);
    setSettings((current) => (current ? { ...current, ...change } : current));
  }

  function addReason() {
    const value = newReason.trim().slice(0, 60);
    if (!settings || !value || settings.changeReasons.includes(value) || settings.changeReasons.length >= 20) return;
    patch({ changeReasons: [...settings.changeReasons, value] });
    setNewReason('');
  }

  function toggleStage(id: string, on: boolean) {
    if (!settings) return;
    patch({ changeStageTypeIds: on ? [...settings.changeStageTypeIds, id] : settings.changeStageTypeIds.filter((x) => x !== id) });
  }

  async function applyDays() {
    if (selected.length === 0) return;
    setApplying(true);
    setError(null);
    setApplied(null);
    try {
      const body = { planIds: selected, upgradeDays: custom ? ownUp : null, downgradeDays: custom ? ownDown : null };
      const result = await packagesApi.setChangeDays(body);
      setPackages((current) => current.map((p) => (selected.includes(p.id) ? { ...p, changeUpgradeDays: body.upgradeDays, changeDowngradeDays: body.downgradeDays } : p)));
      setApplied(result.updated);
      setSelected([]);
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : t.saveFailed);
    } finally {
      setApplying(false);
    }
  }

  async function save() {
    if (!settings) return;
    setSaving(true);
    setError(null);
    try {
      const body = { ...settings, changeFee: money(feeInput) };
      const loaded = await apiRequest<ChangeSettings>('/subscription-settings', { method: 'PUT', body });
      setSettings(pickChangeSettings(loaded));
      setFeeInput(loaded.changeFee);
      setSaved(true);
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : t.saveFailed);
    } finally {
      setSaving(false);
    }
  }

  const anyOn = Boolean(settings && (settings.changeUpgradeEnabled || settings.changeDowngradeEnabled));

  return (
    <section className="space-y-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="change-settings">
      <header className="flex items-center gap-3 border-b border-slate-100 pb-4">
        <AppIcon className="settings-card-icon grid h-10 w-10 place-items-center rounded-xl" iconClassName="h-5 w-5" name="changeSettings" variant="badge" />
        <div>
          <h2 className="text-lg font-black text-slate-950" id="change-settings">{t.title}</h2>
          <p className="text-sm text-slate-500">{t.subtitle}</p>
        </div>
      </header>

      {loading ? (
        <p className="flex items-center gap-2 text-sm text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />{t.loading}</p>
      ) : !settings ? (
        <p className="flex items-center gap-2 text-sm text-rose-700" role="alert"><AlertCircle className="h-4 w-4" aria-hidden="true" />{error}</p>
      ) : (
        <>
          <div className="rounded-2xl border border-slate-200 px-4">
            <SettingToggleRow checked={settings.changeUpgradeEnabled} description={t.upgradeHint} isArabic={isArabic} label={t.upgrade} onChange={(on) => patch({ changeUpgradeEnabled: on })} />
            <SettingToggleRow checked={settings.changeDowngradeEnabled} description={t.downgradeHint} isArabic={isArabic} label={t.downgrade} onChange={(on) => patch({ changeDowngradeEnabled: on })}>
              <label className="grid max-w-md gap-1 text-sm font-bold text-slate-700">{t.excess}
                <select className="form-control" name="changeDowngradeExcess" onChange={(e) => patch({ changeDowngradeExcess: e.target.value === 'MEMBER_BALANCE' ? 'MEMBER_BALANCE' : 'FORFEIT' })} value={settings.changeDowngradeExcess}>
                  <option value="FORFEIT">{t.excessForfeit}</option>
                  <option value="MEMBER_BALANCE">{t.excessBalance}</option>
                </select>
                <span className="text-xs font-normal text-slate-500">{t.excessHint}</span>
              </label>
            </SettingToggleRow>
          </div>

          <fieldset className="space-y-3 rounded-2xl border border-slate-200 p-4">
            <legend className="px-1 text-sm font-black text-slate-900">{t.moneyTitle}</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1 text-sm font-bold text-slate-700">{t.credit}
                <select className="form-control" name="changeCreditMode" onChange={(e) => patch({ changeCreditMode: e.target.value === 'LIST' ? 'LIST' : e.target.value === 'NONE' ? 'NONE' : 'PAID' })} value={settings.changeCreditMode}>
                  <option value="PAID">{t.creditPaid}</option>
                  <option value="LIST">{t.creditList}</option>
                  <option value="NONE">{t.creditNone}</option>
                </select>
                <span className="text-xs font-normal text-slate-500">{t.creditHint}</span>
              </label>
              <label className="grid gap-1 text-sm font-bold text-slate-700">{t.transferred}
                <select className="form-control" name="changeTransferredCredit" onChange={(e) => patch({ changeTransferredCredit: e.target.value === 'ORIGINAL_PAID' ? 'ORIGINAL_PAID' : 'TRANSFER_FEE' })} value={settings.changeTransferredCredit}>
                  <option value="TRANSFER_FEE">{t.transferredFee}</option>
                  <option value="ORIGINAL_PAID">{t.transferredOriginal}</option>
                </select>
                <span className="text-xs font-normal text-slate-500">{t.transferredHint}</span>
              </label>
              <label className="grid gap-1 text-sm font-bold text-slate-700">{t.start}
                <select className="form-control" name="changeStartMode" onChange={(e) => patch({ changeStartMode: e.target.value === 'KEEP_END' ? 'KEEP_END' : 'TODAY_FULL' })} value={settings.changeStartMode}>
                  <option value="TODAY_FULL">{t.startToday}</option>
                  <option value="KEEP_END">{t.startKeep}</option>
                </select>
                <span className="text-xs font-normal text-slate-500">{t.startHint}</span>
              </label>
              <label className="grid gap-1 text-sm font-bold text-slate-700">{t.fee}
                <input className="form-control" inputMode="decimal" min={0} name="changeFee" onChange={(e) => { setSaved(false); setFeeInput(e.target.value); }} step="0.01" type="number" value={feeInput} />
                <span className="text-xs font-normal text-slate-500">{t.feeHint}</span>
              </label>
              <label className="grid gap-1 text-sm font-bold text-slate-700">{t.commission}
                <select className="form-control" name="changeCommission" onChange={(e) => patch({ changeCommission: e.target.value === 'CHANGE_STAFF' ? 'CHANGE_STAFF' : 'ORIGINAL_SELLER' })} value={settings.changeCommission}>
                  <option value="ORIGINAL_SELLER">{t.commissionOriginal}</option>
                  <option value="CHANGE_STAFF">{t.commissionStaff}</option>
                </select>
                <span className="text-xs font-normal text-slate-500">{t.commissionHint}</span>
              </label>
            </div>
          </fieldset>

          <div className="rounded-2xl border border-slate-200 px-4">
            <SettingToggleRow checked={settings.changeMaxCount > 0} description={t.maxHint} isArabic={isArabic} label={t.max} onChange={(on) => patch({ changeMaxCount: on ? 1 : 0 })}>
              <label className="grid max-w-xs gap-1 text-sm font-bold text-slate-700">{t.maxValue}
                <Stepper><input className="form-control" inputMode="numeric" max={100} min={1} name="changeMaxCount" onChange={(e) => patch({ changeMaxCount: clamp(e.target.value, 1, 100) })} type="number" value={settings.changeMaxCount} /></Stepper>
              </label>
            </SettingToggleRow>
            <SettingToggleRow checked={settings.changeLockEdit} description={t.lockHint} isArabic={isArabic} label={t.lock} onChange={(on) => patch({ changeLockEdit: on })} />
            <SettingToggleRow
              checked={settings.changeReasonMode !== 'HIDDEN'}
              description={t.reasonHint}
              isArabic={isArabic}
              label={t.reason}
              onChange={(on) => patch({ changeReasonMode: on ? 'OPTIONAL' : 'HIDDEN' })}
              onRequirementChange={(value) => patch({ changeReasonMode: value === 'required' ? 'REQUIRED' : 'OPTIONAL' })}
              requirement={settings.changeReasonMode === 'REQUIRED' ? 'required' : 'optional'}
            >
              <fieldset className="space-y-2">
                <legend className="text-sm font-bold text-slate-700">{t.reasons}</legend>
                <ul className="flex flex-wrap gap-2">
                  {settings.changeReasons.map((item) => (
                    <li className="flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 py-1 pe-1 ps-3 text-sm" key={item}>
                      {item}
                      <button aria-label={`${t.removeReason}: ${item}`} className="icon-button h-7 w-7 p-1" onClick={() => patch({ changeReasons: settings.changeReasons.filter((r) => r !== item) })} type="button"><X className="h-4 w-4" aria-hidden="true" /></button>
                    </li>
                  ))}
                </ul>
                <div className="flex max-w-md gap-2">
                  <input aria-label={t.addReason} className="form-control" maxLength={60} onChange={(e) => setNewReason(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addReason(); } }} value={newReason} />
                  <button className="shrink-0 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50" disabled={!newReason.trim() || settings.changeReasons.length >= 20} onClick={addReason} type="button"><Plus className="inline h-4 w-4" aria-hidden="true" /> {t.addReason}</button>
                </div>
              </fieldset>
            </SettingToggleRow>
          </div>

          <fieldset className="space-y-3 rounded-2xl border border-slate-200 p-4">
            <legend className="px-1 text-sm font-black text-slate-900">{t.windowTitle}</legend>
            <SettingToggleRow checked={settings.changeWindowEnabled} description={t.windowHint} isArabic={isArabic} label={t.window} onChange={(on) => patch({ changeWindowEnabled: on })}>
              <div className="grid max-w-md gap-3 sm:grid-cols-2">
                <label className="grid gap-1 text-sm font-bold text-slate-700">{t.upgradeDays}
                  <Stepper><input className="form-control" inputMode="numeric" max={3650} min={0} name="changeUpgradeDays" onChange={(e) => patch({ changeUpgradeDays: clamp(e.target.value, 0, 3650) })} type="number" value={settings.changeUpgradeDays} /></Stepper>
                </label>
                <label className="grid gap-1 text-sm font-bold text-slate-700">{t.downgradeDays}
                  <Stepper><input className="form-control" inputMode="numeric" max={3650} min={0} name="changeDowngradeDays" onChange={(e) => patch({ changeDowngradeDays: clamp(e.target.value, 0, 3650) })} type="number" value={settings.changeDowngradeDays} /></Stepper>
                </label>
              </div>
              <p className="mt-2 text-xs text-slate-500">{t.windowNote}</p>
            </SettingToggleRow>

            <div className="space-y-3 rounded-2xl bg-slate-50 p-3">
              <h3 className="text-sm font-black text-slate-900">{t.perPackage}</h3>
              <p className="text-xs text-slate-500">{t.perPackageHint}</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="grid gap-1 text-sm font-bold text-slate-700">{t.duration}
                  <select className="form-control" name="changeDuration" onChange={(e) => setDuration(e.target.value)} value={duration}>
                    <option value="all">{t.allDurations}</option>
                    {durations.map((days) => <option key={days} value={String(days)}>{t.days(days)}</option>)}
                  </select>
                </label>
                <label className="grid gap-1 text-sm font-bold text-slate-700">{t.search}
                  <input className="form-control" name="changeSearch" onChange={(e) => setSearch(e.target.value)} placeholder={t.searchPlaceholder} value={search} />
                </label>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <span className="rounded-full bg-white px-3 py-1 font-bold text-slate-700">{t.selectedCount(selected.length)}</span>
                <button className="font-bold text-slate-900 underline" onClick={() => setSelected([...new Set([...selected, ...shown.map((p) => p.id)])])} type="button">{t.selectShown}</button>
                <button className="text-slate-500 underline" disabled={selected.length === 0} onClick={() => setSelected([])} type="button">{t.clearSelection}</button>
              </div>
              <div className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-3 sm:grid-cols-3">
                <label className="grid gap-1 text-sm font-bold text-slate-700">{t.policy}
                  <select className="form-control" name="changePolicy" onChange={(e) => setCustom(e.target.value === 'custom')} value={custom ? 'custom' : 'general'}>
                    <option value="custom">{t.policyCustom}</option>
                    <option value="general">{t.policyGeneral}</option>
                  </select>
                </label>
                <label className="grid gap-1 text-sm font-bold text-slate-700">{t.upgradeDaysShort}
                  <Stepper><input className="form-control" disabled={!custom} inputMode="numeric" max={3650} min={0} name="ownUpgradeDays" onChange={(e) => setOwnUp(clamp(e.target.value, 0, 3650))} type="number" value={ownUp} /></Stepper>
                </label>
                <label className="grid gap-1 text-sm font-bold text-slate-700">{t.downgradeDaysShort}
                  <Stepper><input className="form-control" disabled={!custom} inputMode="numeric" max={3650} min={0} name="ownDowngradeDays" onChange={(e) => setOwnDown(clamp(e.target.value, 0, 3650))} type="number" value={ownDown} /></Stepper>
                </label>
                <button className="primary-button sm:col-span-3" disabled={selected.length === 0 || applying} onClick={() => void applyDays()} type="button">
                  {applying ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : <CheckCircle2 className="h-4 w-4" aria-hidden="true" />}{t.apply}
                </button>
                {applied !== null && <p className="text-sm text-emerald-700 sm:col-span-3" role="status">{t.appliedCount(applied)}</p>}
              </div>
              <ul className="max-h-80 space-y-2 overflow-y-auto">
                {shown.map((p) => {
                  const own = (p.changeUpgradeDays ?? null) !== null || (p.changeDowngradeDays ?? null) !== null;
                  return (
                    <li className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2" key={p.id}>
                      <label className="flex items-center gap-3 text-sm">
                        <input checked={selected.includes(p.id)} onChange={(e) => setSelected(e.target.checked ? [...selected, p.id] : selected.filter((x) => x !== p.id))} type="checkbox" />
                        <span>
                          <span className="block font-bold text-slate-900">{p.name}</span>
                          <span className="block text-xs text-slate-500">{[p.typeName, t.days(p.durationDays)].filter(Boolean).join(' · ')}</span>
                        </span>
                      </label>
                      <span className="text-xs tabular-nums text-slate-600">
                        {own
                          ? t.ownDays(p.changeUpgradeDays ?? settings.changeUpgradeDays, p.changeDowngradeDays ?? settings.changeDowngradeDays)
                          : t.generalDays}
                      </span>
                    </li>
                  );
                })}
                {shown.length === 0 && <li className="text-sm text-slate-500">{t.noPackages}</li>}
              </ul>
            </div>
          </fieldset>

          <fieldset className="space-y-2 rounded-2xl border border-slate-200 p-4">
            <legend className="px-1 text-sm font-black text-slate-900">{t.stagesTitle}</legend>
            <p className="text-xs text-slate-500">{t.stagesHint}</p>
            <ul className="grid gap-2 sm:grid-cols-2">
              {types.map((type) => (
                <li key={type.id}>
                  <label className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold text-slate-800">
                    <input checked={settings.changeStageTypeIds.includes(type.id)} onChange={(e) => toggleStage(type.id, e.target.checked)} type="checkbox" />
                    {type.name}
                  </label>
                </li>
              ))}
              {types.length === 0 && <li className="text-sm text-slate-500">{t.noTypes}</li>}
            </ul>
          </fieldset>

          <fieldset className="rounded-2xl border border-slate-200 px-4 pt-3">
            <legend className="px-1 text-sm font-black text-slate-900">{t.historyTitle}</legend>
            <SettingToggleRow checked={settings.changeHistoryEnabled} description={t.historyHint} isArabic={isArabic} label={t.history} onChange={(on) => patch({ changeHistoryEnabled: on })} />
            <SettingToggleRow checked={settings.changeHistoryThreshold > 0} description={t.indicatorHint} isArabic={isArabic} label={t.indicator} onChange={(on) => patch({ changeHistoryThreshold: on ? 3 : 0 })}>
              <label className="grid max-w-xs gap-1 text-sm font-bold text-slate-700">{t.indicatorValue}
                <Stepper><input className="form-control" inputMode="numeric" max={100} min={1} name="changeHistoryThreshold" onChange={(e) => patch({ changeHistoryThreshold: clamp(e.target.value, 1, 100) })} type="number" value={settings.changeHistoryThreshold} /></Stepper>
              </label>
            </SettingToggleRow>
          </fieldset>

          <ul className="space-y-1 rounded-2xl bg-slate-50 p-3 text-xs leading-6 text-slate-600">
            {!anyOn && <li className="font-bold text-slate-800">{t.offNote}</li>}
            <li>{t.noteWhatsapp} <a className="font-bold text-slate-900 underline" href="#/marketing/whatsapp/automations">{t.openWhatsapp}</a></li>
            <li>{t.noteRoles} <a className="font-bold text-slate-900 underline" href="#/system/roles">{t.openRoles}</a></li>
            <li>{t.noteMoney}</li>
          </ul>

          {error && <p className="flex items-center gap-2 text-sm text-rose-700" role="alert"><AlertCircle className="h-4 w-4" aria-hidden="true" />{error}</p>}
          {saved && <p className="flex items-center gap-2 text-sm text-emerald-700" role="status"><CheckCircle2 className="h-4 w-4" aria-hidden="true" />{t.saved}</p>}
          <button className="primary-button" disabled={saving} onClick={() => void save()} type="button">
            {saving ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}{t.save}
          </button>
        </>
      )}
    </section>
  );
}

function text(ar: boolean) {
  const p = (a: string, e: string) => (ar ? a : e);
  return {
    title: p('الترقية والتغيير بين الباقات', 'Upgrade and change between packages'),
    subtitle: p('تغيير اشتراك عضو إلى باقة أخرى مع خصم رصيد الأيام غير المستخدمة، لكل الفروع. كل قاعدة تعمل فقط بعد تشغيلها.', 'Changing a member\'s subscription to another package, with the unused days credited, in every branch. Each rule works only once it is turned on.'),
    upgrade: p('السماح بالترقية', 'Allow upgrades'),
    upgradeHint: p('إلى باقة بسعر أعلى أو مساوٍ. عند الإيقاف لا يظهر خيار الترقية في ملف العضو.', 'To a package of the same or a higher price. When off, upgrades are not offered in the member profile.'),
    downgrade: p('السماح بالتخفيض', 'Allow downgrades'),
    downgradeHint: p('إلى باقة بسعر أقل.', 'To a package of a lower price.'),
    excess: p('فائض التخفيض', 'Downgrade surplus'),
    excessForfeit: p('لا يُرد', 'Not refunded'),
    excessBalance: p('يُضاف لرصيد العضو', 'Added to the member\'s balance'),
    excessHint: p('إذا زاد رصيد الأيام عن سعر الباقة الجديدة.', 'When the credit is more than the new package\'s price.'),
    moneyTitle: p('الرصيد والرسوم', 'Credit and fee'),
    credit: p('حساب رصيد الأيام غير المستخدمة', 'Credit for the unused days'),
    creditPaid: p('نسبة الأيام الباقية من السعر المدفوع', 'Share of days left, of the price paid'),
    creditList: p('نسبة الأيام الباقية من سعر الباقة', 'Share of days left, of the package price'),
    creditNone: p('بلا رصيد', 'No credit'),
    creditHint: p('باقات الحصص تُحسب بالأقل بين الأيام والحصص الباقية.', 'Session packages use the smaller of the days and the sessions left.'),
    transferred: p('رصيد الترقية للاشتراكات المنقولة', 'Credit for transferred subscriptions'),
    transferredFee: p('رسوم النقل (الافتراضي)', 'The transfer fee (default)'),
    transferredOriginal: p('المبلغ الأصلي المدفوع', 'The original price paid'),
    transferredHint: p('الاشتراك المنقول وصل بسعر صفر، فيُحسب رصيده من أحد المبلغين ولا يُجمعان.', 'A transferred subscription came at price zero, so its credit uses one of the two amounts, never both.'),
    start: p('بداية الباقة الجديدة', 'Start of the new package'),
    startToday: p('من اليوم بمدتها كاملة', 'Today, for its full length'),
    startKeep: p('حتى تاريخ انتهاء الاشتراك الحالي', 'Until the current end date'),
    startHint: p('عند الإكمال حتى تاريخ الانتهاء يُحسب سعر الباقة الجديدة للأيام الباقية فقط.', 'Running to the current end date prices the new package for the days left only.'),
    fee: p('رسوم التغيير', 'Change fee'),
    feeHint: p('مبلغ ثابت يُضاف لحساب العضو مع كل تغيير. صفر يعني بلا رسوم.', 'A fixed amount added to the member\'s account on each change. Zero means no fee.'),
    commission: p('تسجيل الاشتراك الجديد باسم', 'Count the new subscription for'),
    commissionOriginal: p('بائع الاشتراك الأصلي', 'The seller of the original subscription'),
    commissionStaff: p('الموظف الذي يجري التغيير', 'The staff member making the change'),
    commissionHint: p('للعمولة وتقرير المبيعات لكل موظف. إن لم يعد البائع الأصلي يعمل في الفرع يُسجَّل باسم من أجرى التغيير.', 'For commission and the sales report per seller. If the original seller no longer works at the branch, it counts for the staff member who made the change.'),
    max: p('الحد الأقصى لتغييرات الاشتراك الواحد', 'Most changes per subscription'),
    maxHint: p('عند الإيقاف لا حد لعدد التغييرات.', 'When off, there is no limit.'),
    maxValue: p('أقصى عدد تغييرات', 'Most changes'),
    lock: p('منع تعديل الاشتراكات المرقّاة', 'No editing of changed subscriptions'),
    lockHint: p('يختفي زر التعديل عن الاشتراك الناتج عن تغيير باقة، ولا يُقبل تعديله.', 'A subscription made by a package change loses its edit button, and edits are refused.'),
    reason: p('سبب التغيير في نافذة التغيير', 'Change reason in the change form'),
    reasonHint: p('عند الإيقاف يختفي حقل السبب. اختر إلزامي ليُطلب السبب في كل تغيير.', 'When off, the reason field is hidden. Choose required to ask for it on every change.'),
    reasons: p('أسباب جاهزة', 'Ready-made reasons'),
    addReason: p('إضافة سبب', 'Add reason'),
    removeReason: p('حذف السبب', 'Remove reason'),
    windowTitle: p('المهلة الزمنية للترقية والتخفيض', 'Time window for upgrades and downgrades'),
    window: p('حظر الترقية والتخفيض بعد مهلة زمنية', 'No upgrade or downgrade after a time window'),
    windowHint: p('بعد انتهاء المهلة، محسوبة من تاريخ الدفع، تُحظر التغييرات. من يملك «تجاوز قواعد الترقية» يكمل بعد تحذير مع كتابة السبب.', 'After the window, counted from the payment date, changes are refused. Staff with "Pass the change rules" may go on after a warning, with a written reason.'),
    upgradeDays: p('مدة الترقية الافتراضية (بالأيام)', 'Default upgrade days'),
    downgradeDays: p('مدة التخفيض الافتراضية (بالأيام)', 'Default downgrade days'),
    windowNote: p('تُطبَّق أيام الباقة الخاصة أولاً، وتستخدم بقية الباقات هذه الأيام. تُحسب الأيام للباقة الحالية المطلوب تغييرها.', 'A package\'s own days come first; the others use these. The days are those of the current package being changed.'),
    perPackage: p('سياسات المدة لكل باقة', 'Days per package'),
    perPackageHint: p('حدد الباقات، ثم عيّن أياماً خاصة أو أعد استخدام الإعدادات العامة. تُحفظ فوراً عند التطبيق.', 'Select packages, then give them their own days or bring back the general settings. Saved at once when applied.'),
    duration: p('مدة الباقة', 'Package length'),
    allDurations: p('جميع المدد', 'All lengths'),
    search: p('البحث عن باقة', 'Find a package'),
    searchPlaceholder: p('اسم الباقة أو نوعها', 'Package name or type'),
    selectedCount: (n: number) => (ar ? `تم تحديد ${n} باقة` : `${n} selected`),
    selectShown: p('تحديد الباقات الظاهرة', 'Select the shown packages'),
    clearSelection: p('إلغاء التحديد', 'Clear the selection'),
    policy: p('سياسة المدة', 'Days policy'),
    policyCustom: p('أيام خاصة', 'Own days'),
    policyGeneral: p('الإعدادات العامة', 'General settings'),
    upgradeDaysShort: p('أيام الترقية', 'Upgrade days'),
    downgradeDaysShort: p('أيام التخفيض', 'Downgrade days'),
    apply: p('تطبيق على المحدد', 'Apply to the selected'),
    appliedCount: (n: number) => (ar ? `حُفظت أيام ${n} باقة.` : `Saved for ${n} packages.`),
    days: (n: number) => (ar ? `${n} يوماً` : `${n} days`),
    ownDays: (up: number, down: number) => (ar ? `ترقية ${up} · تخفيض ${down}` : `Upgrade ${up} · downgrade ${down}`),
    generalDays: p('الإعدادات العامة', 'General settings'),
    noPackages: p('لا توجد باقات بهذا البحث.', 'No packages match.'),
    stagesTitle: p('مراحل ترقية الباقات', 'Package upgrade stages'),
    stagesHint: p('فعّل الأنواع: تكون الترقية داخل النوع نفسه إلى باقة أطول مدة، والتخفيض إلى باقة أقصر. الأنواع غير المفعّلة تتغير بحرية.', 'Turn on package types: an upgrade stays in the type, to a longer package, and a downgrade to a shorter one. Other types change freely.'),
    noTypes: p('لا توجد أنواع باقات. أضفها من الباقات.', 'No package types yet. Add them in Packages.'),
    historyTitle: p('سجل الترقيات', 'Change history'),
    history: p('تفعيل سجل الترقيات', 'Show the change history'),
    historyHint: p('يظهر سجل تغييرات الباقة في ملف العضو للموظفين.', 'Staff see the member\'s package changes in the member profile.'),
    indicator: p('مؤشر الترقيات', 'Changes indicator'),
    indicatorHint: p('علامة على العضو عندما يصل عدد تغييراته إلى هذا العدد أو أكثر.', 'A mark on the member when their changes reach this number or more.'),
    indicatorValue: p('حد عدد الترقيات', 'Changes for the mark'),
    offNote: p('الترقية والتخفيض مطفآن، فلا يظهر زر تغيير الباقة لأحد.', 'Upgrades and downgrades are off, so nobody sees the change button.'),
    noteWhatsapp: p('رسالة واتساب التلقائية للعضو بعد التغيير تُختار قالبها وتُشغَّل من أتمتة واتساب.', 'The automatic WhatsApp message to the member after a change gets its template and is turned on in WhatsApp automations.'),
    openWhatsapp: p('أتمتة واتساب', 'WhatsApp automations'),
    noteRoles: p('يحتاج الموظف صلاحية «تغيير باقة الاشتراك»، ومن يملك «تجاوز قواعد الترقية» يتجاوز المهلة وحد التغييرات والمراحل مع كتابة السبب.', 'Staff need "Change a subscription package"; staff with "Pass the change rules" may pass the window, the change limit and the stages with a written reason.'),
    openRoles: p('الأدوار والصلاحيات', 'Roles'),
    noteMoney: p('يبقى بيع الاشتراك الحالي كما هو ويُغلق، ويُباع الجديد بسعره ناقص الرصيد، فتكون الفاتورة الجديدة بالفرق فقط.', 'The current sale stays as it is and the subscription closes; the new one is sold at its price less the credit, so the new invoice is only the difference.'),
    save: p('حفظ', 'Save'),
    saved: p('تم الحفظ.', 'Saved.'),
    loading: p('جارٍ التحميل…', 'Loading…'),
    loadFailed: p('تعذر تحميل الإعدادات.', 'Could not load the settings.'),
    saveFailed: p('تعذر الحفظ.', 'Could not save.'),
  };
}
