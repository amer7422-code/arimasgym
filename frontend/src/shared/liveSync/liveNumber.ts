// UI-MOTION-02: reads the number inside a displayed value ("1,250", "15,000.00 SDG", "٣٬٤٥٠") so it can
// count from the old value to the new one, and writes in-between values in the same shape: the same digits
// (Latin or Arabic-Indic), separators, decimals and the text around the number.

const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const NUMBER = /[-−]?[\d٠-٩]+(?:[,٬][\d٠-٩]{3})*(?:[.٫][\d٠-٩]+)?/;

export type NumberShape = {
  value: number;
  prefix: string;
  suffix: string;
  decimals: number;
  arabicDigits: boolean;
  grouping: string | null;
  decimalMark: string;
  negative: boolean;
};

function toLatin(text: string): string {
  return text.replace(/[٠-٩]/g, (digit) => String(ARABIC_DIGITS.indexOf(digit)));
}

export function parseNumberText(text: string): NumberShape | null {
  const match = NUMBER.exec(text);
  if (!match) return null;
  const raw = match[0];
  const negative = raw.startsWith('-') || raw.startsWith('−');
  const body = negative ? raw.slice(1) : raw;
  const decimalMark = body.includes('٫') ? '٫' : '.';
  const grouping = body.includes('٬') ? '٬' : body.includes(',') ? ',' : null;
  const [whole = '', fraction = ''] = body.split(decimalMark);
  const latin = toLatin(whole.replace(/[,٬]/g, '')) + (fraction ? `.${toLatin(fraction)}` : '');
  const value = Number(latin);
  if (!Number.isFinite(value)) return null;
  return {
    value: negative ? -value : value,
    prefix: text.slice(0, match.index),
    suffix: text.slice(match.index + raw.length),
    decimals: fraction.length,
    arabicDigits: /[٠-٩]/.test(body),
    grouping,
    decimalMark,
    negative,
  };
}

export function formatLike(shape: NumberShape, value: number): string {
  const fixed = Math.abs(value).toFixed(shape.decimals);
  const [whole = '0', fraction] = fixed.split('.');
  const grouped = shape.grouping ? whole.replace(/\B(?=(\d{3})+(?!\d))/g, shape.grouping) : whole;
  let number = fraction ? `${grouped}${shape.decimalMark}${fraction}` : grouped;
  if (shape.arabicDigits) number = number.replace(/\d/g, (digit) => ARABIC_DIGITS[Number(digit)] ?? digit);
  const sign = value < 0 && Number(fixed) !== 0 ? '-' : '';
  return `${shape.prefix}${sign}${number}${shape.suffix}`;
}

// The text at `progress` (0 to 1) between two displayed values, or null when they cannot be counted
// between (no number, or different text around it).
export function between(from: string, to: string, progress: number): string | null {
  const start = parseNumberText(from);
  const end = parseNumberText(to);
  if (!start || !end || start.prefix !== end.prefix || start.suffix !== end.suffix) return null;
  const eased = 1 - (1 - Math.min(1, Math.max(0, progress))) ** 3;
  return formatLike(end, start.value + (end.value - start.value) * eased);
}
