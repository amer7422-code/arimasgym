// REP-LISTS-01: the report list open last, kept for this browser tab. Another page picks a list before it opens the
// lists, as the dashboard's overdue instalments bar does.
const LIST_KEY = 'arimas.report-list';

export const readReportList = (): string | null => sessionStorage.getItem(LIST_KEY);

export function rememberReportList(list: string): void {
  sessionStorage.setItem(LIST_KEY, list);
}
