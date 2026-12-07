export function latinDigitLocale(locale: string): string {
  return `${locale.split('-u-')[0]}-u-nu-latn`;
}

export function formatNumber(value: number, locale: string, options: Intl.NumberFormatOptions = {}): string {
  return new Intl.NumberFormat(latinDigitLocale(locale), options).format(value);
}

export function formatDate(
  value: string | Date,
  locale: string,
  options: Intl.DateTimeFormatOptions = { dateStyle: 'medium' },
): string {
  return new Intl.DateTimeFormat(latinDigitLocale(locale), options).format(new Date(value));
}

export function formatTime(value: string, locale: string, timeZone?: string): string {
  const options: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit', ...(timeZone ? { timeZone } : {}) };
  try {
    return new Intl.DateTimeFormat(latinDigitLocale(locale), options).format(new Date(value));
  } catch {
    return new Intl.DateTimeFormat(latinDigitLocale(locale), { hour: '2-digit', minute: '2-digit' }).format(new Date(value));
  }
}

export function formatCurrency(value: string, code: string, displayLocale: string): string {
  const locale = latinDigitLocale(displayLocale);
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(value);
  if (!match) return `${value} ${code}`;
  const sign = match[1] ?? '';
  const integer = match[2] ?? '0';
  const fraction = match[3] ?? '';
  const integerText = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(BigInt(integer));
  const decimal = new Intl.NumberFormat(locale).formatToParts(1.1).find((part) => part.type === 'decimal')?.value ?? '.';
  return `${sign}${integerText}${fraction ? decimal + fraction : ''} ${code}`;
}
