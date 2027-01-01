import type { ReactNode } from "react";
import { Button, SelectField, TextField } from "../../shared/ui/Controls";
import { InlineAlert, LoadingState, Panel } from "../../shared/ui/Primitives";
import { money, say } from "../targets/targetsShared";
import {
  PERIODS,
  PERIOD_KEYS,
  accountText,
  periodOf,
  periodRange,
  type AccountName,
  type Period,
  type Range,
} from "./accountingShared";
import type { Loaded } from "./useAccounting";

// ACC-02: the small pieces every part of the accounting page is made of.

/** Opens one account's ledger for the days in view. */
export type OpenLedger = (account: string, range?: Range) => void;

export function Amount({
  value,
  currency,
  isArabic,
  className = "",
}: {
  value: string;
  currency: string;
  isArabic: boolean;
  className?: string;
}) {
  return (
    <bdi className={`whitespace-nowrap tabular-nums ${className}`}>
      {money(value, currency, isArabic)}
    </bdi>
  );
}

/** An account's name, its number under it. A press opens its ledger. */
export function AccountButton({
  account,
  isArabic,
  onOpen,
}: {
  account: AccountName;
  isArabic: boolean;
  onOpen?: () => void;
}) {
  const name = accountText(account, isArabic);
  const number = (
    <span className="ms-2 text-xs tabular-nums text-slate-500">
      <bdi dir="ltr">{account.code}</bdi>
    </span>
  );
  if (!onOpen)
    return (
      <span>
        {name}
        {number}
      </span>
    );
  return (
    <button
      className="min-h-11 rounded-md text-start font-bold text-violet-700 hover:underline"
      onClick={onOpen}
      title={isArabic ? "فتح دفتر الأستاذ" : "Open its ledger"}
      type="button"
    >
      {name}
      {number}
    </button>
  );
}

/** What waits for somebody, with the step that answers it. */
export function Notice({
  children,
  action,
}: {
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <Panel className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm font-bold text-slate-900">{children}</p>
      {action}
    </Panel>
  );
}

/** The wait, the refusal with another try, or the answer. */
export function Answer<T>({
  read,
  isArabic,
  children,
}: {
  read: Loaded<T>;
  isArabic: boolean;
  children: (data: T) => ReactNode;
}) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  return (
    <>
      {read.error && (
        <InlineAlert
          action={
            <Button
              onClick={() => void read.reload()}
              size="sm"
              variant="secondary"
            >
              {p("إعادة المحاولة", "Try again")}
            </Button>
          }
          message={read.error}
        />
      )}
      {read.data
        ? children(read.data)
        : read.loading && (
            <LoadingState label={p("جارٍ التحميل…", "Loading…")} />
          )}
    </>
  );
}

/** A ready-made period, or days a person picks. */
export function RangeFields({
  range,
  today,
  isArabic,
  onChange,
}: {
  range: Range;
  today: string;
  isArabic: boolean;
  onChange: (range: Range) => void;
}) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const period = periodOf(range, today);
  return (
    <>
      <SelectField
        label={p("الفترة", "Period")}
        onChange={(event) => {
          if (event.target.value)
            onChange(periodRange(event.target.value as Period, today));
        }}
        value={period ?? ""}
      >
        <option value="">{p("أيام محددة", "Chosen days")}</option>
        {PERIOD_KEYS.map((key) => (
          <option key={key} value={key}>
            {say(PERIODS[key], isArabic)}
          </option>
        ))}
      </SelectField>
      <TextField
        label={p("من تاريخ", "From")}
        max={range.to}
        onChange={(event) => {
          const from = event.target.value;
          if (from) onChange({ from, to: from > range.to ? from : range.to });
        }}
        type="date"
        value={range.from}
      />
      <TextField
        label={p("إلى تاريخ", "To")}
        min={range.from}
        onChange={(event) => {
          const to = event.target.value;
          if (to) onChange({ from: to < range.from ? to : range.from, to });
        }}
        type="date"
        value={range.to}
      />
    </>
  );
}
