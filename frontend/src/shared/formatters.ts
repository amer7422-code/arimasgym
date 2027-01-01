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

/** The hour and its ص / م stay on one line: the space between them does not break. */
export function formatTime(value: string, locale: string, timeZone?: string): string {
  const options: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit', ...(timeZone ? { timeZone } : {}) };
  try {
    return new Intl.DateTimeFormat(latinDigitLocale(locale), options).format(new Date(value)).replace(/ /g, '\u00a0');
  } catch {
    return new Intl.DateTimeFormat(latinDigitLocale(locale), { hour: '2-digit', minute: '2-digit' }).format(new Date(value)).replace(/ /g, '\u00a0');
  }
}

/** UI-MONEY-01: money is written one way on every screen, 10,000.00: a comma between thousands and two decimals.
 *  Amounts arrive as strings and stay strings, so a large one is never rounded. More than two decimals (a cost price)
 *  are kept. Text that is not a plain number is left as it is. */
export function formatAmount(value: string, displayLocale = 'en'): string {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(value);
  if (!match) return value;
  const locale = latinDigitLocale(displayLocale);
  const whole = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(BigInt(match[2] ?? '0'));
  const decimal = new Intl.NumberFormat(locale).formatToParts(1.1).find((part) => part.type === 'decimal')?.value ?? '.';
  const fraction = (match[3] ?? '').replace(/0+$/, '').padEnd(2, '0');
  return `${match[1] ?? ''}${whole}${decimal}${fraction}`;
}

export function formatCurrency(value: string, code: string, displayLocale = 'en'): string {
  return `${formatAmount(value, displayLocale)} ${code}`.trim();
}
