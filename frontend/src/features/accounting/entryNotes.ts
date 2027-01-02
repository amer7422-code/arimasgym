import { paymentMethod } from "../../shared/ui/statusSymbols";

// ACC-02: the server writes the note of an automatic entry in English, for the record. Here it is said in the reader's
// language. What a person typed (a reason, a package's name, a journal's note) stays in their own words.

const DOCUMENT = /^(?:journal|income|expense) (\S+)(?: reversed)?$/;
/** The number a journal, an income or an expense carries in its entry's note. */
export const documentNo = (memo: string | null): string | null =>
  DOCUMENT.exec(memo ?? "")?.[1] ?? null;

type Words = { ar: string; en: string };

/** Each pattern of the server, and its words. `method` marks the part that names a way of paying. */
const NOTES: { pattern: RegExp; words: Words; method?: number }[] = [
  {
    pattern: /^payment ([A-Z_]+) from member (\S+)$/,
    words: { ar: "$1 من العضو رقم $2", en: "$1 from member $2" },
    method: 1,
  },
  {
    pattern: /^point-of-sale payment ([A-Z_]+)$/,
    words: { ar: "بيع في المتجر، $1", en: "Shop sale, $1" },
    method: 1,
  },
  {
    pattern: /^service (\S+) payment ([A-Z_]+)$/,
    words: { ar: "حجز $1، $2", en: "Booking $1, $2" },
    method: 2,
  },
  {
    pattern: /^refund of (\S+): (.+)$/s,
    words: { ar: "عن الإيصال $1: $2", en: "For receipt $1: $2" },
  },
  {
    pattern: /^point-of-sale invoice (\S+)$/,
    words: { ar: "فاتورة المتجر $1", en: "Shop invoice $1" },
  },
  {
    pattern: /^service (?:booking|sale) invoice (\S+)$/,
    words: { ar: "فاتورة خدمة $1", en: "Service invoice $1" },
  },
  {
    pattern: /^credit note for subscription \S+: (.+)$/s,
    words: { ar: "عن اشتراك: $1", en: "For a subscription: $1" },
  },
  {
    pattern: /^credit note for (\S+): (.+)$/s,
    words: { ar: "عن الفاتورة $1: $2", en: "For invoice $1: $2" },
  },
  {
    pattern: /^payroll (\d{4})-(\d{2})$/,
    words: { ar: "رواتب $2/$1", en: "Payroll $2/$1" },
  },
  {
    pattern: /^salary payment$/,
    words: { ar: "صرف راتب", en: "Salary paid" },
  },
  {
    pattern: /^salary payment (.+)$/,
    words: { ar: "صرف راتب، المرجع $1", en: "Salary paid, reference $1" },
  },
  // ADV-01: paid, with or without the bank's number, and given back.
  {
    pattern: /^salary advance (\d{4})-(\d{2}) given back$/,
    words: {
      ar: "رد سلفة $2/$1",
      en: "Advance of $2/$1 given back",
    },
  },
  {
    pattern: /^salary advance (\d{4})-(\d{2})$/,
    words: { ar: "سلفة $2/$1", en: "Advance of $2/$1" },
  },
  {
    pattern: /^salary advance (\d{4})-(\d{2}) (.+)$/,
    words: {
      ar: "سلفة $2/$1، المرجع $3",
      en: "Advance of $2/$1, reference $3",
    },
  },
  {
    pattern: /^opening balance from import$/,
    words: {
      ar: "رصيد افتتاحي من الاستيراد",
      en: "Opening balance from the import",
    },
  },
  {
    pattern: /^cash short at close$/,
    words: { ar: "نقص عند إغلاق الصندوق", en: "Short when the drawer closed" },
  },
  {
    pattern: /^cash over at close$/,
    words: { ar: "زيادة عند إغلاق الصندوق", en: "Over when the drawer closed" },
  },
  {
    pattern: /^Package change (?:fee|credit) for member (\S+)$/,
    words: { ar: "العضو رقم $1", en: "Member $1" },
  },
  {
    pattern: /^Transfer fee: member (\S+) to member (\S+)$/,
    words: {
      ar: "من العضو رقم $1 إلى العضو رقم $2",
      en: "From member $1 to member $2",
    },
  },
  {
    pattern: /^Cancellation credit for member (\S+): (.+)$/s,
    words: { ar: "العضو رقم $1: $2", en: "Member $1: $2" },
  },
  {
    pattern: /^Cancellation fee for member (\S+)$/,
    words: { ar: "العضو رقم $1", en: "Member $1" },
  },
  {
    pattern: /^cancel: (.+)$/s,
    words: { ar: "السبب: $1", en: "Reason: $1" },
  },
  // FIN-PAGES-01.
  {
    pattern: /^asset (\S+)$/,
    words: { ar: "الأصل $1", en: "Asset $1" },
  },
  {
    pattern: /^asset (\S+) sold$/,
    words: { ar: "بيع الأصل $1", en: "Asset $1 sold" },
  },
  {
    pattern: /^asset (\S+) written off$/,
    words: { ar: "استبعاد الأصل $1", en: "Asset $1 written off" },
  },
  {
    pattern: /^asset (\S+) removed$/,
    words: { ar: "حذف الأصل $1", en: "Asset $1 removed" },
  },
  {
    pattern: /^asset (\S+) back$/,
    words: { ar: "عودة الأصل $1", en: "Asset $1 back" },
  },
  {
    pattern: /^depreciation (\d{4})-(\d{2}) taken back$/,
    words: { ar: "إلغاء إهلاك $2/$1", en: "Depreciation $2/$1 taken back" },
  },
  {
    pattern: /^bank charge taken back$/,
    words: { ar: "إلغاء رسوم بنكية", en: "Bank charge taken back" },
  },
  {
    pattern: /^depreciation (\d{4})-(\d{2})$/,
    words: { ar: "إهلاك $2/$1", en: "Depreciation $2/$1" },
  },
  {
    pattern: /^bank charge (\d{4})-(\d{2})-(\d{2})$/,
    words: { ar: "رسوم يوم $3/$2/$1", en: "Charge of $3/$2/$1" },
  },
  // The last two are the widest: a package's name can hold any word.
  {
    pattern: /^reversal of [0-9a-f-]{36}$/,
    words: { ar: "قيد عكسي", en: "Reversing entry" },
  },
  {
    pattern: /^(.+) for member (\S+)$/s,
    words: { ar: "$1، العضو رقم $2", en: "$1, member $2" },
  },
];

/** The note of an entry. One the app wrote around a document's number is said as the number alone. */
export function memoText(memo: string | null, isArabic: boolean): string {
  if (!memo) return "";
  const document = documentNo(memo);
  if (document) return document;
  for (const { pattern, words, method } of NOTES) {
    const parts = pattern.exec(memo);
    if (!parts) continue;
    return (isArabic ? words.ar : words.en).replace(/\$(\d)/g, (_whole, at: string) => {
      const part = parts[Number(at)] ?? "";
      return Number(at) === method ? paymentMethod(part, isArabic).name : part;
    });
  }
  return memo;
}
