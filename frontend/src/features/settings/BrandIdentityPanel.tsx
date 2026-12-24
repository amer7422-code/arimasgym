import { useMemo, useState, type ChangeEvent, type ReactNode } from 'react';
import type { PhonePage } from '../../shared/phonePreference';
import PhoneNavigationSetting from '../../shared/PhoneNavigationSetting';
import { PanelsTopLeft, RotateCcw } from 'lucide-react';
import { ImagePlus, Lock, Moon, Smartphone, Sparkles, Palette, Type, Wand2 } from '../../shared/ui/solidGlyphs';
import AccentModeSelector from '../../shared/AccentModeSelector';
import AppearanceSelector from '../../shared/AppearanceSelector';
import SidebarAppearanceSelector from '../../shared/SidebarAppearanceSelector';
import VisualEffectsSettings from '../../shared/VisualEffectsSettings';
import ColorIconsSetting from '../../shared/ColorIconsSetting';
import { useAuth } from '../../auth/AuthProvider';
import { DEFAULT_ACCENT_MODE, type AccentMode } from '../../shared/accentPreference';
import type { SidebarSide, SidebarTheme } from '../../shared/sidebarPreference';
import { generateClubPalette, normalizeHex, prepareLogo, type ClubIdentity } from '../../shared/clubIdentity';
import type { ClubBranding } from '../../shared/clubBranding';

type Props = {
  isArabic: boolean;
  /** The style shown now: the club-wide one, or this person's own until a club-wide one is chosen. */
  accentMode: AccentMode;
  /** The club-wide colour style kept on the server, or null when none is chosen yet. */
  clubAccentMode: AccentMode | null;
  sidebarTheme: SidebarTheme;
  sidebarSide: SidebarSide;
  onSidebarThemeChange: (theme: SidebarTheme) => void;
  onSidebarSideChange: (side: SidebarSide) => void;
  /** APPLE-08: the pages this person may put on the phone's bar. */
  phonePages?: PhonePage[];
  clubIdentity: ClubIdentity | null;
  /** Holders of branding.manage change the club name, logo, colours and colour style; everyone else sees them read-only. */
  canEditIdentity: boolean;
  /** Whether the server copy has loaded. Until it has, nothing can be saved, so an old copy never overwrites it. */
  brandingStatus: 'loading' | 'ready' | 'failed';
  onBrandingReload: () => void;
  /** Saves the branding for every staff member on every device; rejects when the server refuses. */
  onBrandingChange: (next: Omit<ClubBranding, 'updatedAt'>) => Promise<void>;
};

const DEFAULT_PRIMARY = '#2c888b';
const DEFAULT_SECONDARY = '#f53433';

function Card({ icon, title, hint, children }: { icon: ReactNode; title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-start gap-3">
        <span className="settings-card-icon grid h-10 w-10 shrink-0 place-items-center rounded-xl">{icon}</span>
        <div className="min-w-0">
          <h3 className="font-extrabold">{title}</h3>
          {hint && <p className="mt-0.5 text-xs leading-5 text-slate-500">{hint}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}

function ColourField({ id, label, hint, value, onChange }: { id: string; label: string; hint: string; value: string; onChange: (value: string) => void }) {
  const [text, setText] = useState(value);
  const [lastValue, setLastValue] = useState(value);
  if (value !== lastValue) {
    setLastValue(value);
    setText(value);
  }
  return (
    <div className="space-y-1.5">
      <label className="text-sm font-bold" htmlFor={id}>{label}</label>
      <div className="flex items-center gap-2">
        <input aria-label={`${label} (picker)`} className="h-12 w-14 shrink-0 cursor-pointer rounded-xl border border-slate-200 bg-white p-1" onChange={(event) => onChange(event.target.value)} type="color" value={value} />
        <input
          className="form-control font-mono"
          dir="ltr"
          id={id}
          onBlur={() => setText(value)}
          onChange={(event) => {
            setText(event.target.value);
            const hex = normalizeHex(event.target.value);
            if (hex) onChange(hex);
          }}
          value={text}
        />
      </div>
      <p className="text-xs text-slate-500">{hint}</p>
    </div>
  );
}

export default function BrandIdentityPanel(props: Props) {
  const { isArabic, clubIdentity, canEditIdentity } = props;
  const auth = useAuth();
  const [name, setName] = useState(clubIdentity?.name ?? '');
  const [logo, setLogo] = useState<string | null>(clubIdentity?.logo ?? null);
  const [logoColours, setLogoColours] = useState<string[]>([]);
  const [primary, setPrimary] = useState(clubIdentity?.primary ?? DEFAULT_PRIMARY);
  const [secondary, setSecondary] = useState(clubIdentity?.secondary ?? DEFAULT_SECONDARY);
  const [generated, setGenerated] = useState(Boolean(clubIdentity));
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // Edits not saved yet. When a newer saved identity arrives, untouched fields follow it; edits are kept.
  const [dirty, setDirty] = useState(false);
  const ready = props.brandingStatus === 'ready';
  const identityKey = JSON.stringify(clubIdentity);
  const [seenIdentityKey, setSeenIdentityKey] = useState(identityKey);
  if (identityKey !== seenIdentityKey) {
    setSeenIdentityKey(identityKey);
    if (dirty) {
      if (message === null) setMessage(isArabic ? 'وصلت هوية محفوظة أحدث. تعديلاتك باقية؛ راجعها قبل التطبيق.' : 'A newer saved identity arrived. Your edits are kept; check them before applying.');
    } else {
      setName(clubIdentity?.name ?? '');
      setLogo(clubIdentity?.logo ?? null);
      setLogoColours([]);
      setPrimary(clubIdentity?.primary ?? DEFAULT_PRIMARY);
      setSecondary(clubIdentity?.secondary ?? DEFAULT_SECONDARY);
      setGenerated(Boolean(clubIdentity));
    }
  }
  const palette = useMemo(() => generateClubPalette(primary, secondary), [primary, secondary]);
  const shownName = name.trim() || (isArabic ? 'اسم النادي' : 'Club name');

  async function chooseLogo(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setMessage(isArabic ? 'اختر ملف صورة للشعار.' : 'Choose an image file for the logo.');
      return;
    }
    try {
      const prepared = await prepareLogo(file);
      setLogo(prepared.logo);
      setLogoColours(prepared.colours);
      setGenerated(false);
      setDirty(true);
      setMessage(prepared.colours.length > 0
        ? (isArabic ? 'وجدت ألوان الشعار، ويمكنك استعمالها للهوية.' : 'Found the logo colours; you can use them for the identity.')
        : null);
    } catch {
      setMessage(isArabic ? 'تعذّرت قراءة الصورة.' : 'The image could not be read.');
    }
  }

  function useLogoColours() {
    if (logoColours[0]) setPrimary(logoColours[0]);
    if (logoColours[1]) setSecondary(logoColours[1]);
    setGenerated(false);
    setDirty(true);
  }

  function generate() {
    setGenerated(true);
    setMessage(isArabic ? 'تولّدت هوية النادي. راجع المعاينة ثم طبّقها على الواجهة لكل الموظفين.' : 'The club identity is ready. Check the preview, then apply it.');
  }

  async function save(next: Omit<ClubBranding, 'updatedAt'>, done: string): Promise<boolean> {
    if (!canEditIdentity || saving || !ready) return false;
    setSaving(true);
    try {
      await props.onBrandingChange(next);
      setMessage(done);
      return true;
    } catch (error) {
      setMessage(error instanceof Error && error.message ? error.message : (isArabic ? 'تعذّر حفظ الهوية. حاول مرة أخرى.' : 'The identity could not be saved. Try again.'));
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function apply() {
    const saved = await save(
      { identity: { name: name.trim().slice(0, 60), logo, primary, secondary }, accentMode: 'club' },
      isArabic ? 'حُفظت هوية النادي وطُبّقت على الواجهة في كل الأجهزة.' : 'The club identity is saved and styles the interface on every device.',
    );
    if (saved) setDirty(false);
  }

  function chooseStyle(mode: AccentMode) {
    void save(
      { identity: clubIdentity, accentMode: mode },
      isArabic ? 'حُفظ نمط الألوان لكل الموظفين.' : 'The colour style is saved for all staff.',
    );
  }

  async function restoreDefault() {
    const cleared = await save(
      { identity: null, accentMode: props.clubAccentMode === 'club' ? DEFAULT_ACCENT_MODE : props.clubAccentMode },
      isArabic ? 'عاد المظهر الافتراضي في كل الأجهزة.' : 'The default look is back on every device.',
    );
    if (!cleared) return;
    setDirty(false);
    setName('');
    setLogo(null);
    setLogoColours([]);
    setPrimary(DEFAULT_PRIMARY);
    setSecondary(DEFAULT_SECONDARY);
    setGenerated(false);
  }

  const swatches = [
    { label: isArabic ? 'الأساسي' : 'Primary', value: palette.primary },
    { label: isArabic ? 'الأساسي الداكن' : 'Deep', value: palette.primaryDeep },
    { label: isArabic ? 'الثانوي' : 'Secondary', value: palette.secondary },
    { label: isArabic ? 'الخلفية' : 'Background', value: palette.background },
  ];

  return (
    <div className="space-y-4">
      {canEditIdentity && props.brandingStatus === 'loading' && (
        <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700" role="status">{isArabic ? 'جارٍ تحميل الهوية المحفوظة… يُفعَّل الحفظ بعد وصولها.' : 'Loading the saved identity… saving opens once it arrives.'}</p>
      )}
      {canEditIdentity && props.brandingStatus === 'failed' && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-800" role="alert">
          <span>{isArabic ? 'تعذّر تحميل الهوية المحفوظة، فالحفظ متوقف حتى تُحمَّل.' : 'The saved identity could not be loaded, so saving is paused until it loads.'}</span>
          <button className="secondary-button" onClick={props.onBrandingReload} type="button">{isArabic ? 'إعادة التحميل' : 'Reload'}</button>
        </div>
      )}
      <Card icon={<Palette className="h-5 w-5" aria-hidden="true" />} title={isArabic ? 'الهوية البصرية' : 'Visual identity'} hint={isArabic ? 'اسم النادي وشعاره ولوناه، تتحوّل إلى مظهر كامل للنظام.' : 'The club name, logo and two colours, turned into a full look.'}>
        <div aria-label={isArabic ? 'معاينة الهوية' : 'Identity preview'} className="overflow-hidden rounded-2xl border border-slate-200" role="img">
          <div className="h-1.5" style={{ background: `linear-gradient(90deg, ${palette.primary}, ${palette.secondary})` }} />
          <div className="flex items-center gap-3 p-4">
            <span className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-2xl border border-slate-200 bg-white">
              {logo ? <img alt="" className="h-full w-full object-contain" src={logo} /> : <span className="text-xl font-black" style={{ color: palette.primary }}>{Array.from(shownName)[0]}</span>}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-xs text-slate-500">{isArabic ? 'معاينة الهوية' : 'Identity preview'}</p>
              <p className="truncate text-lg font-black">{shownName}</p>
              <p className="text-xs text-slate-500">{isArabic ? 'عاين التغييرات قبل تطبيقها.' : 'Preview the changes before applying them.'}</p>
            </div>
            <span className="flex gap-1.5" aria-hidden="true">
              <span className="h-10 w-4 rounded-full" style={{ background: palette.primary }} />
              <span className="h-10 w-4 rounded-full" style={{ background: palette.secondary }} />
            </span>
          </div>
        </div>

        {!canEditIdentity && (
          <p className="flex items-center gap-2 rounded-xl bg-slate-50 p-3 text-sm text-slate-700" role="note"><Lock className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />{isArabic ? 'تعديل اسم النادي وشعاره وألوانه ونمط ألوان الواجهة يحتاج صلاحية «العلامة التجارية والهوية».' : 'Changing the club name, logo, colours and colour style needs the brand and identity permission.'}</p>
        )}

        {canEditIdentity && (<>
        <div className="space-y-1.5">
          <label className="flex items-center gap-2 text-sm font-bold" htmlFor="club-name"><Type className="h-4 w-4 text-slate-400" aria-hidden="true" />{isArabic ? 'اسم النادي' : 'Club name'}</label>
          <input className="form-control" id="club-name" maxLength={60} onChange={(event) => { setName(event.target.value); setGenerated(false); setDirty(true); }} placeholder="Optimum Gym" value={name} />
          <p className="text-xs text-slate-500">{isArabic ? 'يظهر أعلى القائمة الجانبية مكان اسم النظام.' : 'Shown at the top of the sidebar.'}</p>
        </div>

        <div className="space-y-1.5">
          <p className="flex items-center gap-2 text-sm font-bold"><ImagePlus className="h-4 w-4 text-slate-400" aria-hidden="true" />{isArabic ? 'شعار النادي' : 'Club logo'}</p>
          <div className="flex flex-wrap items-center gap-2">
            <label className="secondary-button cursor-pointer" htmlFor="club-logo">{isArabic ? 'اختيار صورة' : 'Choose image'}</label>
            <input accept="image/*" className="sr-only" id="club-logo" onChange={(event) => void chooseLogo(event)} type="file" />
            <span className="text-xs text-slate-500">{logo ? (isArabic ? 'تم اختيار الشعار' : 'Logo chosen') : (isArabic ? 'لم يتم اختيار صورة' : 'No image chosen')}</span>
            {logoColours.length > 0 && <button className="secondary-button" onClick={useLogoColours} type="button">{isArabic ? 'استعمل ألوان الشعار' : 'Use the logo colours'}</button>}
          </div>
          <p className="text-xs text-slate-500">{isArabic ? 'تُصغَّر الصورة وتُحفظ في نظام النادي فقط، ولا تُرسل إلى أي جهة خارجية.' : 'The image is shrunk and kept in the club system only; it is not sent to any outside service.'}</p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <ColourField hint={isArabic ? 'لون الأزرار والصفحة الحالية والأيقونات.' : 'Buttons, current page and icons.'} id="club-primary" label={isArabic ? 'اللون الأساسي' : 'Primary colour'} onChange={(value) => { setPrimary(value); setGenerated(false); setDirty(true); }} value={primary} />
          <ColourField hint={isArabic ? 'لون التدرّج واللمسات المميزة.' : 'Gradients and highlights.'} id="club-secondary" label={isArabic ? 'اللون الثانوي' : 'Secondary colour'} onChange={(value) => { setSecondary(value); setGenerated(false); setDirty(true); }} value={secondary} />
        </div>
        </>)}
      </Card>

      {canEditIdentity && (
      <Card icon={<Wand2 className="h-5 w-5" aria-hidden="true" />} title={isArabic ? 'توليد هوية النادي' : 'Generate the club identity'} hint={isArabic ? 'تُشتق ألوان كاملة متناسقة من لونَي النادي، وتُضبط الأزرار لتبقى مقروءة.' : 'A full, matching set of colours is derived from the two club colours, keeping buttons readable.'}>
        {generated && (
          <div className="space-y-3" aria-label={isArabic ? 'ألوان الهوية المولّدة' : 'Generated identity colours'} role="group">
            <div className="flex flex-wrap gap-3">
              {swatches.map((swatch) => (
                <span className="flex items-center gap-2 text-xs text-slate-600" key={swatch.label}>
                  <span className="h-7 w-7 rounded-lg ring-1 ring-slate-200" style={{ background: swatch.value }} />
                  {swatch.label} <span className="font-mono" dir="ltr">{swatch.value}</span>
                </span>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2 rounded-2xl p-3" style={{ background: palette.background }}>
              <span className="rounded-xl px-4 py-2 text-sm font-bold" style={{ background: `linear-gradient(180deg, ${palette.primary}, ${palette.primaryDeep})`, color: palette.onPrimary }}>{isArabic ? 'زر رئيسي' : 'Main button'}</span>
              <span className="rounded-xl px-3 py-2 text-sm font-bold" style={{ background: palette.primarySoft, color: palette.primary }}>{isArabic ? 'عنصر في القائمة' : 'Menu item'}</span>
              <span className="rounded-full px-3 py-1 text-xs font-bold" style={{ background: palette.secondarySoft, color: palette.secondary }}>{isArabic ? 'شارة' : 'Badge'}</span>
            </div>
          </div>
        )}
        {message && <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700" role="status">{message}</p>}
        <div className="flex flex-wrap gap-2">
          <button className="primary-button" onClick={generate} type="button"><Sparkles className="h-4 w-4" aria-hidden="true" />{isArabic ? 'توليد الهوية' : 'Generate identity'}</button>
          <button className="primary-button" disabled={!generated || saving || !ready} onClick={() => void apply()} type="button">{isArabic ? 'تطبيق على الواجهة' : 'Apply to the interface'}</button>
          <button className="secondary-button" disabled={saving || !ready} onClick={() => void restoreDefault()} type="button"><RotateCcw className="h-4 w-4" aria-hidden="true" />{isArabic ? 'استعادة المظهر الافتراضي' : 'Restore the default look'}</button>
        </div>
      </Card>
      )}

      <Card icon={<Palette className="h-5 w-5" aria-hidden="true" />} title={isArabic ? 'نمط ألوان الواجهة' : 'Interface color style'} hint={canEditIdentity ? (isArabic ? 'يسري اختيارك على كل الموظفين في كل الأجهزة.' : 'Your choice applies to all staff on every device.') : (isArabic ? 'يختار نمط الألوان من يملك صلاحية العلامة التجارية والهوية، ويسري على الجميع.' : 'Whoever holds the brand and identity permission chooses the colour style for everyone.')}>
        <AccentModeSelector clubAvailable={Boolean(clubIdentity)} isArabic={isArabic} readOnly={!canEditIdentity || saving || !ready} mode={props.accentMode} onChange={chooseStyle} />
      </Card>

      {/* APPLE-03: light or dark, for this device. */}
      <Card icon={<Moon className="h-5 w-5" aria-hidden="true" />} title={isArabic ? 'المظهر' : 'Appearance'} hint={isArabic ? '«تلقائي» يتبع إعداد جهازك. الاختيار يخص هذا الجهاز وحده.' : 'Automatic follows your device. The choice is for this device only.'}>
        <AppearanceSelector isArabic={isArabic} liquidActive={props.accentMode === 'liquid'} />
      </Card>

      {/* UI-ICONS-01: the coloured section icons of the liquid glass style, for this person on this device. */}
      <Card icon={<Sparkles className="h-5 w-5" aria-hidden="true" />} title={isArabic ? 'أيقونات الأقسام' : 'Section icons'} hint={isArabic ? 'تخصك أنت على هذا الجهاز.' : 'Yours, on this device.'}>
        <ColorIconsSetting isArabic={isArabic} liquidActive={props.accentMode === 'liquid'} userId={auth.user?.id} />
      </Card>

      <Card icon={<PanelsTopLeft className="h-5 w-5" aria-hidden="true" />} title={isArabic ? 'القائمة الجانبية' : 'Sidebar'} hint={isArabic ? 'لون القائمة وموضعها.' : 'Its colour and side.'}>
        <SidebarAppearanceSelector isArabic={isArabic} onSideChange={props.onSidebarSideChange} onThemeChange={props.onSidebarThemeChange} side={props.sidebarSide} theme={props.sidebarTheme} />
      </Card>

      {/* APPLE-08: the bar of main pages on a phone, and the red counts on page icons. */}
      <Card icon={<Smartphone className="h-5 w-5" aria-hidden="true" />} title={isArabic ? 'الهاتف وأعداد التنبيهات' : 'Phone and alert counts'} hint={isArabic ? 'تخصك أنت على هذا الجهاز.' : 'Yours, on this device.'}>
        <PhoneNavigationSetting isArabic={isArabic} pages={props.phonePages ?? []} userId={auth.user?.id} />
      </Card>

      {/* UI-FX-01: Magic UI motion effects, each with its own switch, for this person on this device. */}
      <Card icon={<Wand2 className="h-5 w-5" aria-hidden="true" />} title={isArabic ? 'المؤثرات الحركية' : 'Motion effects'} hint={isArabic ? 'تخصك أنت على هذا الجهاز، مثل لون القائمة الجانبية.' : 'Yours on this device, like the sidebar colour.'}>
        <VisualEffectsSettings isArabic={isArabic} userId={auth.user?.id} />
      </Card>
    </div>
  );
}
