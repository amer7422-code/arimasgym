import type { ComponentPropsWithoutRef } from "react";
import { latinDigitLocale } from "../formatters";

// APPLE-07: an hour is picked from a clock's words ("9:00 م"), not typed as a number from 0 to 23.

export function hourText(hour: number, locale: string): string {
  return new Intl.DateTimeFormat(latinDigitLocale(locale), {
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(2000, 0, 1, hour));
}

export function HourSelect({
  locale,
  ...field
}: { locale: string } & Omit<ComponentPropsWithoutRef<"select">, "children">) {
  return (
    <select {...field}>
      {Array.from({ length: 24 }, (_, hour) => (
        <option key={hour} value={String(hour)}>
          {hourText(hour, locale)}
        </option>
      ))}
    </select>
  );
}
