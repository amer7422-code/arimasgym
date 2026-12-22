import { AppIcon } from '../ui/AppIcon';
import { REFRESH_INTERVALS, updateLiveSync, useLiveSync, type LiveSyncPreference, type RefreshIntervalSeconds } from './liveSyncPreference';

// LIVE-SYNC-01: Settings > General > "Auto refresh and connection". Every behaviour of the automatic
// refresh has its own switch. The choice is this staff member's, on this device.

type SwitchKey = Exclude<keyof LiveSyncPreference, 'intervalSeconds'>;

const SWITCHES: { key: SwitchKey; ar: [string, string]; en: [string, string] }[] = [
  { key: 'autoRefresh', ar: ['التحديث التلقائي', 'الشاشات تجلب بياناتها من جديد في الخلفية دون زر تحديث.'], en: ['Automatic refresh', 'Screens fetch their data again in the background, with no refresh button.'] },
  { key: 'refreshOnFocus', ar: ['التحديث عند العودة للشاشة', 'عند الرجوع إلى نافذة التطبيق أو تبويبه.'], en: ['Refresh on return', 'When you come back to the app window or tab.'] },
  { key: 'refreshOnReconnect', ar: ['التحديث عند عودة الاتصال', 'محاولات متباعدة تلقائياً حتى يجيب الخادم، ثم تتحدث الشاشات.'], en: ['Refresh on reconnect', 'Automatic tries, further apart each time, until the server answers; then screens update.'] },
  { key: 'syncIndicator', ar: ['مؤشر المزامنة', 'نقطة صغيرة في الشريط العلوي أثناء التحديث فقط.'], en: ['Sync indicator', 'A small dot in the top bar, only while refreshing.'] },
  { key: 'offlineBanner', ar: ['شريط انقطاع الاتصال', 'شريط هادئ يوضح أن البيانات المعروضة هي آخر ما حُمّل.'], en: ['Offline bar', 'A calm bar saying the data shown is the last loaded.'] },
  { key: 'cascade', ar: ['الظهور المتدرج للقوائم', 'الصفوف والبطاقات تظهر واحدة بعد الأخرى. يتوقف وحده إن طلب الجهاز تقليل الحركة.'], en: ['Cascading lists', 'Rows and cards appear one after another. Off by itself when the device asks for reduced motion.'] },
  { key: 'pageTransitions', ar: ['انتقال الشاشات', 'حركة قصيرة عند فتح شاشة، تأتي من اتجاه القراءة.'], en: ['Screen transitions', 'A short motion when a screen opens, coming from the reading direction.'] },
  { key: 'pressFeedback', ar: ['الضغطة الناعمة', 'الأزرار والبطاقات تنضغط قليلاً عند لمسها.'], en: ['Press feedback', 'Buttons and cards press in slightly when tapped.'] },
  { key: 'crossfade', ar: ['التلاشي من التحميل إلى البيانات', 'البيانات تظهر بهدوء مكان هيكل التحميل، والشاشة تخفت قليلاً أثناء انقطاع الاتصال.'], en: ['Fade from loading to data', 'Data fades in where the placeholder was, and the screen dims slightly while offline.'] },
  { key: 'kineticMotion', ar: ['الحركة الحيوية', 'الشاشات والصفوف والبطاقات تنزلق قليلاً وتستقر مع وضوح تدريجي بدل التلاشي البسيط.'], en: ['Kinetic motion', 'Screens, rows and cards glide in and settle as they sharpen, instead of a plain fade.'] },
  { key: 'reconnectMotion', ar: ['حركة عودة الاتصال', 'عند عودة الاتصال تستقر الشاشة في مكانها مع لمعة خفيفة، وتستقر الصفوف والبطاقات واحدة بعد الأخرى.'], en: ['Reconnect motion', 'When the connection returns, the screen settles with a light sheen and its rows and cards settle one after another.'] },
  { key: 'layoutMorph', ar: ['انزلاق التبويبات والبطاقات', 'إبراز التبويب أو الفترة المختارة ينزلق إلى الاختيار الجديد، والبطاقات تنتقل بنعومة إلى مكانها الجديد عند التحديث.'], en: ['Sliding tabs and cards', 'The highlight of tabs and period switchers slides to the new choice, and cards glide to their new place on update.'] },
  { key: 'liveNumbers', ar: ['عدّ الأرقام عند التحديث', 'الأرقام تعدّ بنعومة إلى قيمتها الجديدة بدل القفز.'], en: ['Counting numbers', 'Numbers count smoothly to their new value instead of jumping.'] },
  { key: 'prepareScreens', ar: ['تجهيز الشاشات للعمل دون اتصال', 'تحميل كود كل الشاشات في الخلفية لتفتح حتى لو انقطع الاتصال. لا تُحفظ بيانات الأعضاء.'], en: ['Prepare screens for offline', 'Load every screen’s code in the background so it opens when the connection drops. No member data is stored.'] },
];

export default function LiveSyncSettings({ isArabic }: { isArabic: boolean }) {
  const preference = useLiveSync();
  const seconds = (value: number) => (isArabic ? (value < 60 ? `${value} ثانية` : value === 60 ? 'دقيقة' : 'دقيقتان') : (value < 60 ? `${value} seconds` : value === 60 ? '1 minute' : '2 minutes'));

  return (
    <section className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
      <header className="flex items-start gap-3">
        {/* UI-ICONS-04: the panel header asks the registry for its icon, like every other settings panel. */}
        <AppIcon className="settings-card-icon grid h-10 w-10 shrink-0 place-items-center rounded-xl" iconClassName="h-5 w-5" name="liveSync" variant="badge" />
        <div>
          <h2 className="text-lg font-black text-slate-950">{isArabic ? 'التحديث التلقائي والاتصال' : 'Auto refresh and connection'}</h2>
          <p className="mt-1 text-sm leading-6 text-slate-500">{isArabic ? 'كيف تبقى بيانات الشاشات حديثة دون زر تحديث، وماذا يظهر عند انقطاع الاتصال. الاختيار لك على هذا الجهاز.' : 'How screens stay fresh without a refresh button, and what shows when the connection drops. Your choice, on this device.'}</p>
        </div>
      </header>

      <ul className="divide-y divide-slate-100">
        {SWITCHES.map((item) => {
          const [label, hint] = isArabic ? item.ar : item.en;
          const id = `live-sync-${item.key}`;
          return (
            <li className="flex items-start justify-between gap-4 py-3" key={item.key}>
              <label className="min-w-0 flex-1 cursor-pointer" htmlFor={id}>
                <span className="block text-sm font-bold text-slate-900">{label}</span>
                <span className="mt-0.5 block text-xs leading-5 text-slate-500">{hint}</span>
              </label>
              <input checked={preference[item.key]} className="mt-1 h-5 w-5 shrink-0 accent-slate-900" id={id} onChange={(event) => updateLiveSync({ [item.key]: event.target.checked } as Partial<LiveSyncPreference>)} role="switch" type="checkbox" />
            </li>
          );
        })}
        <li className="flex flex-wrap items-center justify-between gap-3 py-3">
          <label className="text-sm font-bold text-slate-900" htmlFor="live-sync-interval">{isArabic ? 'التحديث كل' : 'Refresh every'}</label>
          <select className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm disabled:opacity-50" disabled={!preference.autoRefresh} id="live-sync-interval" onChange={(event) => updateLiveSync({ intervalSeconds: Number(event.target.value) as RefreshIntervalSeconds })} value={preference.intervalSeconds}>
            {REFRESH_INTERVALS.map((value) => <option key={value} value={value}>{seconds(value)}</option>)}
          </select>
        </li>
      </ul>
    </section>
  );
}
