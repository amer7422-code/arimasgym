import {
  PHONE_TAB_LIMIT,
  choosePhoneTabs,
  persistAlertCounts,
  persistPhoneTabPages,
  persistPhoneTabs,
  useAlertCountsShown,
  usePhoneTabPages,
  usePhoneTabsShown,
  type PhonePage,
} from "./phonePreference";
import { SettingToggleRow } from "./ui/SettingToggleRow";

type Props = {
  isArabic: boolean;
  userId: string | null | undefined;
  pages: readonly PhonePage[];
};

/** APPLE-08: the phone's tab bar, which pages stand on it, and the red counts. For this person on this device. */
export default function PhoneNavigationSetting({
  isArabic,
  userId,
  pages,
}: Props) {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const shown = usePhoneTabsShown(userId);
  const countsShown = useAlertCountsShown(userId);
  const tabs = choosePhoneTabs(usePhoneTabPages(userId), pages);
  const slots = Array.from(
    { length: Math.min(PHONE_TAB_LIMIT, pages.length) },
    (_, index) => tabs[index]?.id ?? "",
  );

  function change(slot: number, id: string) {
    // A page that already stands elsewhere on the bar changes places with this one, so no page is there twice.
    const previous = slots[slot];
    const next = slots.map((current, index) =>
      index === slot ? id : current === id && id !== "" ? previous : current,
    );
    persistPhoneTabPages(
      userId,
      next.filter(Boolean) as string[],
      window.localStorage,
    );
  }

  return (
    <div>
      <SettingToggleRow
        checked={shown}
        description={pick(
          "شريط عائم أسفل شاشة الهاتف للتنقل بين الصفحات التي تفتحها كثيراً. لا يظهر على الشاشة العريضة.",
          "A floating bar at the bottom of a phone for the pages you open most. It does not show on a wide screen.",
        )}
        isArabic={isArabic}
        label={pick("شريط الصفحات على الهاتف", "Page bar on the phone")}
        onChange={(on) => persistPhoneTabs(userId, on, window.localStorage)}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          {slots.map((id, slot) => (
            <label
              className="grid gap-1 text-xs font-bold text-slate-600"
              key={slot}
            >
              {pick(`الصفحة ${slot + 1}`, `Page ${slot + 1}`)}
              <select
                className="form-control"
                onChange={(event) => change(slot, event.target.value)}
                value={id}
              >
                {/* The first place is always taken, so the bar never holds "More" alone. */}
                {slot > 0 && <option value="">{pick("بلا", "None")}</option>}
                {pages.map((page) => (
                  <option key={page.id} value={page.id}>
                    {page.label}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      </SettingToggleRow>
      <SettingToggleRow
        checked={countsShown}
        description={pick(
          "دائرة حمراء على أيقونة الصفحة بعدد التنبيهات غير المقروءة التي تخصها، وتختفي حين تقرؤها من الجرس.",
          "A red circle on a page's icon with the number of unread alerts for it. It goes when you read them from the bell.",
        )}
        isArabic={isArabic}
        label={pick("عدد التنبيهات على الأيقونات", "Alert counts on icons")}
        onChange={(on) => persistAlertCounts(userId, on, window.localStorage)}
      />
    </div>
  );
}
