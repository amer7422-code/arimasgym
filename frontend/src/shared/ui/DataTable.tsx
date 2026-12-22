import { useMemo, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from './Controls';
import { EmptyState, LoadingState } from './Primitives';

// UI-KIT-01: the one table every list screen uses. It sorts by a column, splits long lists into pages (in the
// browser, or page by page from the server), keeps the reading direction of the screen, and on a phone shows
// each row as a card. A column can be hidden by the screen (for example from a setting) without the screen
// rebuilding its table.

export type DataTableColumn<Row> = {
  key: string;
  header: ReactNode;
  /** The label of the value on a phone card and for screen readers when the header is not plain text. */
  label?: string;
  cell: (row: Row) => ReactNode;
  /** Give it to let people sort by this column. Numbers sort as numbers, text in the screen's language. */
  sortValue?: (row: Row) => string | number | null | undefined;
  align?: 'start' | 'center' | 'end';
  hidden?: boolean;
  className?: string;
};

export type DataTablePagination = {
  page: number;
  pages: number;
  total?: number;
  onPage: (page: number) => void;
};

type SortState = { key: string; direction: 'asc' | 'desc' } | null;

type DataTableProps<Row> = {
  columns: DataTableColumn<Row>[];
  rows: readonly Row[];
  rowKey: (row: Row) => string;
  /** What the table lists, read out by screen readers. */
  label: string;
  isArabic?: boolean;
  loading?: boolean;
  loadingLabel?: string;
  empty?: ReactNode;
  /** Rows per page when the whole list is already in the browser. 0 shows every row. */
  pageSize?: number;
  /** Paging done by the server: the table shows these controls and does not cut the rows itself. */
  pagination?: DataTablePagination;
  initialSort?: SortState;
  /** On a phone, show each row as a card (default) or keep the wide table and scroll sideways. */
  stackOnPhone?: boolean;
  minWidth?: string;
  rowClassName?: (row: Row) => string;
  onRowClick?: (row: Row) => void;
};

const ALIGN = { start: 'text-start', center: 'text-center', end: 'text-end' } as const;

export function compareSortValues(a: string | number | null | undefined, b: string | number | null | undefined, locale: string): number {
  const aEmpty = a === null || a === undefined || a === '';
  const bEmpty = b === null || b === undefined || b === '';
  if (aEmpty || bEmpty) return aEmpty === bEmpty ? 0 : aEmpty ? 1 : -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b), locale, { numeric: true, sensitivity: 'base' });
}

export function DataTable<Row>({
  columns, rows, rowKey, label, isArabic = true, loading = false, loadingLabel, empty, pageSize = 25, pagination,
  initialSort = null, stackOnPhone = true, minWidth, rowClassName, onRowClick,
}: DataTableProps<Row>) {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const [sort, setSort] = useState<SortState>(initialSort);
  const [localPage, setLocalPage] = useState(1);
  const visible = columns.filter((column) => !column.hidden);

  const sorted = useMemo(() => {
    const column = sort ? columns.find((c) => c.key === sort.key) : undefined;
    if (!sort || !column?.sortValue) return rows;
    const value = column.sortValue;
    const factor = sort.direction === 'asc' ? 1 : -1;
    // Empty values stay last whichever way the column is sorted.
    return [...rows].sort((a, b) => {
      const va = value(a);
      const vb = value(b);
      const aEmpty = va === null || va === undefined || va === '';
      const bEmpty = vb === null || vb === undefined || vb === '';
      if (aEmpty || bEmpty) return aEmpty === bEmpty ? 0 : aEmpty ? 1 : -1;
      return factor * compareSortValues(va, vb, isArabic ? 'ar' : 'en');
    });
  }, [rows, sort, columns, isArabic]);

  const localPages = !pagination && pageSize > 0 ? Math.max(1, Math.ceil(sorted.length / pageSize)) : 1;
  const safeLocalPage = Math.min(localPage, localPages);
  const shown = !pagination && pageSize > 0 ? sorted.slice((safeLocalPage - 1) * pageSize, safeLocalPage * pageSize) : sorted;
  const paging: DataTablePagination | null = pagination
    ?? (localPages > 1 ? { page: safeLocalPage, pages: localPages, total: sorted.length, onPage: setLocalPage } : null);

  const toggleSort = (key: string) => {
    setSort((current) => {
      if (!current || current.key !== key) return { key, direction: 'asc' };
      return current.direction === 'asc' ? { key, direction: 'desc' } : null;
    });
    setLocalPage(1);
  };

  if (loading && rows.length === 0) return <LoadingState label={loadingLabel ?? pick('جارٍ التحميل…', 'Loading…')} />;
  if (rows.length === 0) return empty ? <EmptyState>{empty}</EmptyState> : null;

  const textOf = (column: DataTableColumn<Row>) => column.label ?? (typeof column.header === 'string' ? column.header : undefined);

  return (
    <div className="space-y-3" aria-busy={loading || undefined}>
      <div className="overflow-x-auto">
        <table aria-label={label} className="kit-table w-full text-sm" data-stack={stackOnPhone ? 'true' : 'false'} style={minWidth ? { minWidth } : undefined}>
          <thead className="text-xs text-slate-500">
            <tr>
              {visible.map((column) => {
                const active = sort?.key === column.key ? sort.direction : null;
                const ariaSort = active === 'asc' ? 'ascending' : active === 'desc' ? 'descending' : column.sortValue ? 'none' : undefined;
                const SortIcon = active === 'asc' ? ArrowUp : active === 'desc' ? ArrowDown : ArrowUpDown;
                return (
                  <th aria-sort={ariaSort} className={`p-2 font-bold ${ALIGN[column.align ?? 'start']}`} key={column.key} scope="col">
                    {column.sortValue ? (
                      <button className="inline-flex items-center gap-1 rounded-md hover:text-slate-900" onClick={() => toggleSort(column.key)} type="button">
                        {column.header}
                        <SortIcon aria-hidden="true" className={`h-3.5 w-3.5 ${active ? 'text-slate-900' : 'text-slate-300'}`} />
                      </button>
                    ) : column.header}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {shown.map((row) => (
              <tr
                className={`border-t border-slate-100 ${onRowClick ? 'cursor-pointer hover:bg-slate-50' : ''} ${rowClassName?.(row) ?? ''}`.trim()}
                key={rowKey(row)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
              >
                {visible.map((column) => (
                  <td className={`p-2 ${ALIGN[column.align ?? 'start']} ${column.className ?? ''}`.trim()} data-label={textOf(column)} key={column.key}>
                    {column.cell(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {paging && paging.pages > 1 && (
        <nav aria-label={pick('صفحات الجدول', 'Table pages')} className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
          <span>
            {pick(`صفحة ${paging.page} من ${paging.pages}`, `Page ${paging.page} of ${paging.pages}`)}
            {paging.total !== undefined && ` · ${pick(`${paging.total} سجل`, `${paging.total} records`)}`}
          </span>
          <div className="flex gap-2">
            <Button disabled={paging.page <= 1 || loading} onClick={() => paging.onPage(paging.page - 1)} size="sm" variant="secondary">
              {isArabic ? <ChevronRight aria-hidden="true" className="h-4 w-4" /> : <ChevronLeft aria-hidden="true" className="h-4 w-4" />}
              {pick('السابق', 'Previous')}
            </Button>
            <Button disabled={paging.page >= paging.pages || loading} onClick={() => paging.onPage(paging.page + 1)} size="sm" variant="secondary">
              {pick('التالي', 'Next')}
              {isArabic ? <ChevronLeft aria-hidden="true" className="h-4 w-4" /> : <ChevronRight aria-hidden="true" className="h-4 w-4" />}
            </Button>
          </div>
        </nav>
      )}
    </div>
  );
}
