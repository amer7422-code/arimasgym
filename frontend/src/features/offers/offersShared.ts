import { ApiError } from "../../api/client";
import { formatCurrency, formatDate } from "../../shared/formatters";
import type { StatusBadgeProps } from "../../shared/ui/Controls";
import { csvText } from "../hr/staffScreensShared";

// SMALL-01: coupons as the server sends them (src/offers), and the words for them.

export type CouponKind = "PERCENT" | "AMOUNT";
export type CouponState = "ACTIVE" | "UPCOMING" | "ENDED" | "USED_UP" | "OFF";

export type Coupon = {
  id: string;
  code: string;
  name: string;
  kind: CouponKind;
  value: string;
  currency: string | null;
  startsOn: string | null;
  endsOn: string | null;
  maxUses: number | null;
  maxPerMember: number | null;
  planIds: string[];
  branchIds: string[];
  combinable: boolean;
  isActive: boolean;
  note: string | null;
  state: CouponState;
  uses: number;
  given: { currency: string; amount: string }[];
  actions: { edit: boolean; remove: boolean };
};

export type CouponsAnswer = {
  today: string;
  coupons: Coupon[];
  currencies: string[];
};

export type CouponCheck = {
  problem: string | null;
  code: string;
  name: string | null;
  currency: string;
  price: string;
  discount: string | null;
  finalPrice: string;
};

type Words = { ar: string; en: string };
export const say = (words: Words, isArabic: boolean): string =>
  isArabic ? words.ar : words.en;

/** The same form the server keeps: no spaces, capital letters. */
export const cleanCode = (raw: string): string =>
  raw.replace(/\s+/g, "").toUpperCase();
export const COUPON_CODE = /^[A-Z0-9_-]{3,24}$/;

export const COUPON_STATES: Record<
  CouponState,
  Words & { tone: NonNullable<StatusBadgeProps["tone"]>; symbol: string }
> = {
  ACTIVE: { ar: "يعمل", en: "Active", tone: "success", symbol: "ACTIVE" },
  UPCOMING: {
    ar: "لم يبدأ",
    en: "Not started",
    tone: "info",
    symbol: "UPCOMING",
  },
  ENDED: { ar: "انتهى", en: "Ended", tone: "neutral", symbol: "EXPIRED" },
  USED_UP: {
    ar: "اكتمل استخدامه",
    en: "Used up",
    tone: "neutral",
    symbol: "COMPLETED",
  },
  OFF: { ar: "موقوف", en: "Off", tone: "warning", symbol: "PAUSED" },
};

const PROBLEMS: Record<string, Words> = {
  NOT_FOUND: {
    ar: "لا يوجد كوبون بهذا الرمز.",
    en: "There is no coupon with this code.",
  },
  OFF: { ar: "هذا الكوبون موقوف.", en: "This coupon is turned off." },
  NOT_STARTED: {
    ar: "لم يبدأ هذا الكوبون بعد.",
    en: "This coupon has not started yet.",
  },
  ENDED: { ar: "انتهت مدة هذا الكوبون.", en: "This coupon has ended." },
  USED_UP: {
    ar: "وصل هذا الكوبون إلى عدد مرات استخدامه.",
    en: "This coupon reached its number of uses.",
  },
  MEMBER_LIMIT: {
    ar: "استخدم هذا العضو الكوبون من قبل.",
    en: "This member already used this coupon.",
  },
  OTHER_PACKAGE: {
    ar: "هذا الكوبون ليس لهذه الباقة.",
    en: "This coupon is not for this package.",
  },
  OTHER_BRANCH: {
    ar: "هذا الكوبون ليس لهذا الفرع.",
    en: "This coupon is not for this branch.",
  },
  OTHER_CURRENCY: {
    ar: "هذا الكوبون بعملة أخرى.",
    en: "This coupon is in another currency.",
  },
  WITH_DISCOUNT: {
    ar: "لا يُجمع هذا الكوبون مع خصم آخر.",
    en: "This coupon does not come on top of another discount.",
  },
  FREE_ALREADY: {
    ar: "لا يبقى من السعر ما يُخصم.",
    en: "There is nothing left to take off this price.",
  },
};

export function problemText(problem: string, isArabic: boolean): string {
  const words = PROBLEMS[problem];
  return words
    ? say(words, isArabic)
    : isArabic
      ? "لا يُقبل هذا الكوبون."
      : "This coupon is not accepted.";
}

const REFUSALS: [string, string][] = [
  ["The discount must be more than zero", "الخصم يجب أن يكون أكبر من صفر."],
  ["A percent is at most 100", "النسبة لا تزيد على 100."],
  ["Choose the currency of the amount", "اختر عملة المبلغ."],
  ["The coupon ends before it starts", "تاريخ النهاية قبل تاريخ البداية."],
  ["The dates of the coupon are not valid", "تواريخ الكوبون غير صحيحة."],
  ["Another coupon has this code", "يوجد كوبون آخر بهذا الرمز."],
  ["One of the packages was not found", "إحدى الباقات لم تعد موجودة."],
  ["One of the branches was not found", "أحد الفروع لم يعد موجوداً."],
  ["Coupon not found", "لم يعد هذا الكوبون موجوداً."],
  ["Plan is not sold at this branch", "لا تُباع هذه الباقة في هذا الفرع."],
  ["Plan has no price", "لا يوجد سعر لهذه الباقة بعملة الفرع."],
  [
    "This coupon was used: its code",
    "استُخدم هذا الكوبون، فيبقى رمزه وخصمه كما هما.",
  ],
  [
    "This coupon was used: turn it off",
    "استُخدم هذا الكوبون، فأوقفه بدلاً من حذفه.",
  ],
];

export function offerError(
  reason: unknown,
  isArabic: boolean,
  fallback: string,
): string {
  if (!(reason instanceof ApiError || reason instanceof Error)) return fallback;
  const known = REFUSALS.find(([start]) => reason.message.startsWith(start));
  return known && isArabic ? known[1] : reason.message;
}

export const localeOf = (isArabic: boolean) => (isArabic ? "ar-EG" : "en-GB");

/** "15%" or "50.00 EGP". */
export function couponOff(
  coupon: Pick<Coupon, "kind" | "value" | "currency">,
  isArabic: boolean,
): string {
  return coupon.kind === "PERCENT"
    ? `${coupon.value}%`
    : formatCurrency(
        coupon.value,
        coupon.currency ?? "",
        isArabic ? "ar-EG" : "en-GB",
      );
}

export function couponPeriod(
  coupon: Pick<Coupon, "startsOn" | "endsOn">,
  isArabic: boolean,
): string {
  const day = (value: string) => formatDate(value, localeOf(isArabic));
  const { startsOn, endsOn } = coupon;
  if (startsOn && endsOn)
    return isArabic
      ? `من ${day(startsOn)} إلى ${day(endsOn)}`
      : `${day(startsOn)} to ${day(endsOn)}`;
  if (startsOn)
    return isArabic ? `من ${day(startsOn)}` : `From ${day(startsOn)}`;
  if (endsOn) return isArabic ? `حتى ${day(endsOn)}` : `Until ${day(endsOn)}`;
  return isArabic ? "بلا مدة محددة" : "No end date";
}

/** What people look for: the code or the name, and one state. */
export function filterCoupons(
  coupons: readonly Coupon[],
  search: string,
  state: CouponState | "",
): Coupon[] {
  const words = search.trim().toLowerCase();
  return coupons.filter(
    (coupon) =>
      (!state || coupon.state === state) &&
      (!words ||
        coupon.code.toLowerCase().includes(words) ||
        coupon.name.toLowerCase().includes(words)),
  );
}

export function couponsCsv(
  coupons: readonly Coupon[],
  planName: (id: string) => string,
  branchName: (id: string) => string,
  isArabic: boolean,
): string {
  const header = isArabic
    ? [
        "الرمز",
        "الاسم",
        "الخصم",
        "من",
        "إلى",
        "الحالة",
        "مرات الاستخدام",
        "الحد الأقصى",
        "لكل عضو",
        "الباقات",
        "الفروع",
        "خُصم حتى الآن",
      ]
    : [
        "Code",
        "Name",
        "Discount",
        "From",
        "To",
        "State",
        "Uses",
        "Most uses",
        "Per member",
        "Packages",
        "Branches",
        "Taken off so far",
      ];
  const every = isArabic ? "الكل" : "All";
  return csvText(
    header,
    coupons.map((coupon) => [
      coupon.code,
      coupon.name,
      couponOff(coupon, isArabic),
      coupon.startsOn ?? "",
      coupon.endsOn ?? "",
      say(COUPON_STATES[coupon.state], isArabic),
      coupon.uses,
      coupon.maxUses ?? "",
      coupon.maxPerMember ?? "",
      coupon.planIds.map(planName).join(" / ") || every,
      coupon.branchIds.map(branchName).join(" / ") || every,
      coupon.given
        .map((one) => formatCurrency(one.amount, one.currency))
        .join(" / "),
    ]),
  );
}
