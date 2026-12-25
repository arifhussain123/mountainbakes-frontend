'use client';

import {
  useReactTable,
  getCoreRowModel,
  getPaginationRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  flexRender,
  type ColumnDef,
  type SortingState,
  type Table as TanstackTable,
  type Cell,
  type Row,
  type VisibilityState,
} from '@tanstack/react-table';
import { useState } from 'react';
import {
  Table, TableBody, TableCell, TableFooter, TableHeader, TableRow,
} from '@/components/ui/table';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Search, Download, SlidersHorizontal } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import type { PageSize } from '@mb/shared';
import { Pagination } from '@/components/data-engine/Pagination';
import { EmptyState } from './EmptyState';
import { SortableHeaderCell } from './SortableHeaderCell';
import { alignClass, bucketCells, mobileLabel } from './table-meta';

/**
 * One cell's content, rendered through a component whose TYPE never changes.
 *
 * `flexRender(columnDef.cell, ctx)` mounts the `cell` function itself as a
 * component. Most pages build `columns` inline, so every page re-render (a
 * token refresh, a background refetch) handed React a new function — a new
 * component type — and it remounted the cell, wiping any state inside it. That
 * is how Finance's Reject popup, whose open state lives in the row's
 * DocumentActions, closed the moment it opened. Calling `cell` from here keeps
 * the element tree's types stable, so that state survives; hook order inside a
 * cell is unchanged because every render calls the same column's `cell`.
 */
function CellContent<TData>({ cell }: { cell: Cell<TData, unknown> }) {
  const render = cell.column.columnDef.cell;
  if (typeof render !== 'function') return <>{render ?? null}</>;
  return <>{render(cell.getContext())}</>;
}

interface DataTableProps<TData> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  columns: ColumnDef<TData, any>[];
  data: TData[];
  loading?: boolean;
  searchPlaceholder?: string;
  onExport?: () => void;
  actions?: React.ReactNode;
  /**
   * Rendered to the LEFT of the search field, inside the same group.
   *
   * For a control that narrows what the table is showing before the search box
   * filters within it — a date, a status, a branch. That reading order is the
   * point, and it is why this is not just another `actions` node: `actions` sits
   * at the far right and reads as "things to do", while a scope control belongs
   * ahead of the search it scopes. On a phone it stacks above the search field
   * for the same reason.
   */
  leading?: React.ReactNode;
  pageSize?: number;
  /**
   * Columns to hide, e.g. `{ search: false }`.
   *
   * The global filter only matches values it can reach through a column accessor,
   * so making a field searchable without displaying it means adding a column and
   * hiding it here.
   */
  columnVisibility?: Record<string, boolean>;
  /** Shown when there are no rows after filtering. Defaults to a plain EmptyState. */
  empty?: React.ReactNode;
  /**
   * How rows render below `md`.
   *
   * `'cards'` (the default) turns each row into a card, routing cells by the
   * `meta.mobile` annotations on the column defs — see `table-meta.ts`.
   * `'table'` keeps the horizontally-scrolling table at every width, which is
   * the right call for a wide numeric ledger whose columns only mean something
   * side by side.
   */
  mobileLayout?: 'cards' | 'table';
  /**
   * Replaces the generic label:value card with the caller's own, per row, in
   * the `'cards'` phone layout. Loading skeletons, the empty state, the totals
   * card and the pager stay DataTable's, and the row is the same filtered,
   * sorted, paged row the wide table shows — so search and sort still apply.
   * For a ledger whose figures only read well as columns (the Stock page).
   */
  mobileCard?: (row: Row<TData>) => React.ReactNode;
  /**
   * SERVER-SIDE paging. When given, `data` is one page and the pager below the
   * table drives the caller rather than TanStack's in-memory row model — the
   * table shows every row it was handed and reports `total` as the count.
   * The search box becomes a controlled input the caller debounces and sends
   * to the API, because filtering one page in memory would hide rows that
   * exist on the others.
   */
  manual?: {
    page: number;
    pageSize: number;
    total: number;
    onPageChange: (page: number) => void;
    /** Lets the built-in pager offer the rows-per-page dropdown in manual mode too. */
    onPageSizeChange?: (pageSize: PageSize) => void;
    search: string;
    onSearchChange: (value: string) => void;
    /**
     * SERVER-SIDE sorting. When given, clicking a sortable header reports the
     * new state here instead of sorting the page in memory — one page sorted
     * locally would only ever be the right order for that page.
     */
    sorting?: SortingState;
    onSortingChange?: (sorting: SortingState) => void;
  };
  /**
   * Render a click-to-sort header on every column that allows sorting
   * (TanStack's default is every accessor column; set `enableSorting: false`
   * on a column to opt it out). Off by default so no existing table changes
   * its heading row.
   */
  sortable?: boolean;
  /** Hide the search/actions toolbar — when the caller renders its own filter bar. */
  toolbar?: boolean;
  /** Hide the built-in pager — when the caller renders its own (Data Engine's `Pagination`). */
  pager?: boolean;
  /**
   * Halve the space between columns in the wide table.
   *
   * For a table with so many figure columns that the default padding pushes the
   * last ones off the screen. Off by default, so no existing table changes; the
   * phone cards are a label/value grid and are not affected.
   */
  dense?: boolean;
  /**
   * Freeze the first column while the rest scroll sideways. For wide tables
   * (Items, Stock, Reports) where the row's identity must stay in view. Opt-in
   * so narrow tables are unchanged; the phone cards are not affected.
   */
  stickyFirstColumn?: boolean;
  /**
   * Show a "Columns" menu that toggles each hideable column's visibility.
   * Opt-in. When on, visibility is managed inside the table (seeded from
   * `columnVisibility`); when off, `columnVisibility` stays controlled as before.
   */
  columnChooser?: boolean;
  /**
   * Open a row's detail by clicking anywhere on it in the wide table. A click on
   * a control inside the row keeps its own meaning. Pointer convenience only:
   * the page must also put a real button in a cell, for the keyboard and phones.
   */
  onRowClick?: (row: TData) => void;
  /** Tint the rows this returns true for (ticked rows). */
  isRowSelected?: (row: TData) => boolean;
}

export function DataTable<TData>({
  columns,
  data,
  loading,
  searchPlaceholder = 'Search…',
  onExport,
  actions,
  leading,
  pageSize = 20,
  columnVisibility,
  empty,
  mobileLayout = 'cards',
  mobileCard,
  manual,
  sortable = false,
  toolbar = true,
  pager = true,
  dense = false,
  stickyFirstColumn = false,
  columnChooser = false,
  onRowClick,
  isRowSelected,
}: DataTableProps<TData>) {
  const [localFilter, setLocalFilter] = useState('');
  const [localSorting, setLocalSorting] = useState<SortingState>([]);
  // When the column chooser is on, the table owns visibility (seeded from the
  // prop); otherwise `columnVisibility` stays a controlled, static prop.
  const [chooserVisibility, setChooserVisibility] = useState<VisibilityState>(columnVisibility ?? {});
  const effectiveVisibility = columnChooser ? chooserVisibility : columnVisibility;

  // Classes that freeze the first column over the table's own horizontal scroll.
  const stickyHead = stickyFirstColumn ? 'sticky left-0 z-20 bg-card' : undefined;
  const stickyCell = stickyFirstColumn ? 'sticky left-0 z-10 bg-card' : undefined;

  const globalFilter = manual ? manual.search : localFilter;
  const setGlobalFilter = manual ? manual.onSearchChange : setLocalFilter;

  const manualSorting = Boolean(manual?.onSortingChange);
  const sorting = manualSorting ? (manual?.sorting ?? []) : localSorting;
  const setSorting = (updater: SortingState | ((old: SortingState) => SortingState)) => {
    const next = typeof updater === 'function' ? updater(sorting) : updater;
    if (manualSorting) manual!.onSortingChange!(next);
    else setLocalSorting(next);
  };

  const table = useReactTable({
    data,
    columns,
    // With server paging the global filter is NOT applied in memory: the rows
    // handed in are already the search result, and filtering them again by the
    // same term would drop a row whose match is in a column not on screen.
    state: {
      globalFilter: manual ? '' : globalFilter,
      sorting,
      ...(effectiveVisibility ? { columnVisibility: effectiveVisibility } : {}),
    },
    onGlobalFilterChange: manual ? undefined : setLocalFilter,
    onColumnVisibilityChange: columnChooser ? setChooserVisibility : undefined,
    onSortingChange: setSorting,
    manualSorting,
    enableSorting: sortable,
    // One sort key at a time: the API takes one `sort=` and a person reads
    // one arrow at a time.
    enableMultiSort: false,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
    manualPagination: Boolean(manual),
    ...(manual ? { pageCount: Math.max(1, Math.ceil(manual.total / manual.pageSize)) } : {}),
    initialState: { pagination: { pageSize: manual ? manual.pageSize : pageSize } },
  });

  const cards = mobileLayout === 'cards';
  const emptyHint = globalFilter ? 'Try a different search term.' : undefined;

  const pageIndex = manual ? manual.page - 1 : table.getState().pagination.pageIndex;
  const pageSizeValue = manual ? manual.pageSize : table.getState().pagination.pageSize;
  const totalRows = manual ? manual.total : table.getFilteredRowModel().rows.length;

  /**
   * Whether any visible column asked for a totals row.
   *
   * A footer is handed the whole `table`, so what it sums is the footer's own
   * choice — but the useful choice is `getFilteredRowModel()`, NOT
   * `getRowModel()`. `getRowModel()` is the CURRENT PAGE, so on a paginated
   * table it would show a total that changes as you page through, which reads
   * exactly like a bug. Filtered rows means the total tracks the search box —
   * search "cake" and the total is the cakes — which is what someone typing in
   * that box is asking for.
   */
  const hasFooter = table.getAllLeafColumns().some((c) => c.getIsVisible() && c.columnDef.footer != null);

  // The "Columns" menu — shown in the toolbar, or in its own right-aligned bar
  // when a page renders its own filter row (`toolbar={false}`).
  const columnMenu = columnChooser ? (
    <DropdownMenu>
      <DropdownMenuTrigger className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'h-11 md:h-9')}>
        <SlidersHorizontal className="h-3.5 w-3.5 mr-1.5" />
        Columns
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-80 overflow-y-auto">
        {table
          .getAllLeafColumns()
          .filter((c) => c.getCanHide() && typeof c.columnDef.header === 'string' && c.columnDef.header !== '')
          .map((c) => (
            <DropdownMenuCheckboxItem
              key={c.id}
              checked={c.getIsVisible()}
              // Keep the menu open so several columns can be toggled at once.
              onSelect={(e) => e.preventDefault()}
              onCheckedChange={(v) => c.toggleVisibility(Boolean(v))}
            >
              {c.columnDef.header as string}
            </DropdownMenuCheckboxItem>
          ))}
      </DropdownMenuContent>
    </DropdownMenu>
  ) : null;

  return (
    <div className="space-y-4">
      {/* Toolbar — stacks on a phone so the search field gets the full width. */}
      {toolbar && (
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:items-center">
        {leading}
        <div className="relative w-full sm:max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            placeholder={searchPlaceholder}
            value={globalFilter}
            onChange={(e) => setGlobalFilter(e.target.value)}
            className="pl-9 h-11 md:h-9"
          />
        </div>
        </div>
        {(actions || onExport || columnChooser) && (
          <div className="flex w-full items-center gap-2 sm:w-auto">
            {actions}
            {columnMenu}
            {onExport && (
              <Button variant="outline" size="sm" onClick={onExport} className="h-11 flex-1 md:h-9 sm:flex-none">
                <Download className="h-3.5 w-3.5 mr-1.5" />
                Export
              </Button>
            )}
          </div>
        )}
      </div>
      )}

      {/* When the page renders its own filter row, the Columns menu still needs a
          home. Desktop only — the phone cards have no columns to choose. */}
      {!toolbar && columnMenu && <div className="hidden justify-end md:flex">{columnMenu}</div>}

      {/* Desktop table. Markup unchanged — only the visibility wrapper is new.
          `print-table-wrap` forces this branch onto paper regardless of how the
          `md:` breakpoint resolves against the print page box. */}
      <div
        className={cn(
          'rounded-lg border bg-card overflow-hidden',
          cards && 'hidden md:block print-table-wrap',
          // The first and last columns keep their inset from the card's edge.
          dense &&
            '[&_td]:px-1 [&_th]:px-1 [&_td:first-child]:pl-3 [&_th:first-child]:pl-3 [&_td:last-child]:pr-3 [&_th:last-child]:pr-3'
        )}
      >
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((hg) => (
              <TableRow key={hg.id} data-table-head>
                {hg.headers.map((h, i) => (
                  <SortableHeaderCell
                    key={h.id}
                    canSort={sortable && h.column.getCanSort()}
                    sorted={h.column.getIsSorted()}
                    onToggle={h.column.getToggleSortingHandler()}
                    align={h.column.columnDef.meta?.align}
                    className={i === 0 ? stickyHead : undefined}
                  >
                    {h.isPlaceholder ? null : flexRender(h.column.columnDef.header, h.getContext())}
                  </SortableHeaderCell>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {loading ? (
              Array.from({ length: 5 }).map((_, i) => (
                <TableRow key={i}>
                  {columns.map((_, j) => (
                    <TableCell key={j}>
                      <Skeleton className="h-4 w-full" />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : table.getRowModel().rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={columns.length} className="p-0">
                  {empty ?? (
                    <EmptyState title="No results found" description={emptyHint} className="border-0" />
                  )}
                </TableCell>
              </TableRow>
            ) : (
              table.getRowModel().rows.map((row) => (
                <TableRow
                  key={row.id}
                  data-state={isRowSelected?.(row.original) ? 'selected' : undefined}
                  className={cn('hover:bg-muted/30 transition-colors', onRowClick && 'cursor-pointer')}
                  onClick={onRowClick ? (e) => {
                    if (!(e.target as HTMLElement).closest('button, a, input, label, select')) onRowClick(row.original);
                  } : undefined}
                >
                  {row.getVisibleCells().map((cell, i) => (
                    <TableCell key={cell.id} className={cn(alignClass(cell.column.columnDef.meta?.align), i === 0 && stickyCell)}>
                      <CellContent cell={cell} />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            )}
          </TableBody>

          {/* Totals row. Rendered only when a column actually defines `footer`,
              so every existing table is untouched.
              A footer sums whatever it is given — see the note on `hasFooter`
              below for WHICH rows that is, because the honest answer is not
              "all of them" once a search box and pagination are in play. */}
          {hasFooter && !loading && table.getRowModel().rows.length > 0 && (
            <TableFooter>
              {table.getFooterGroups().map((fg) => (
                <TableRow key={fg.id} className="hover:bg-transparent">
                  {fg.headers.map((h, i) => (
                    <TableCell
                      key={h.id}
                      className={cn('font-semibold', alignClass(h.column.columnDef.meta?.align), i === 0 && stickyCell)}
                    >
                      {h.isPlaceholder ? null : flexRender(h.column.columnDef.footer, h.getContext())}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableFooter>
          )}
        </Table>
      </div>

      {/* Phone cards.
          A CSS branch rather than a `useIsMobile()` branch on purpose: the hook
          returns false on the server and on the first client render, so a JS
          branch would flash the wrong layout — and `display:none` keeps the
          inactive branch out of the tab order and the accessibility tree. */}
      {cards && (
        <div className="md:hidden no-print">
          <DataTableCards
            table={table}
            renderCard={mobileCard}
            loading={loading}
            empty={empty ?? <EmptyState title="No results found" description={emptyHint} />}
            showFooter={hasFooter}
          />
        </div>
      )}

      {/* Pagination — the one global component (Pagination.tsx), same as every
          caller that renders its own via pager={false}. A page that doesn't
          bother with that gets the identical UI for free, and there is no
          second pagination layout left anywhere in the app to drift from it. */}
      {pager && (
        <Pagination
          page={pageIndex + 1}
          pageSize={pageSizeValue}
          total={totalRows}
          onPageChange={(p) => (manual ? manual.onPageChange(p) : table.setPageIndex(p - 1))}
          onPageSizeChange={
            manual
              ? manual.onPageSizeChange
              : (size) => {
                  table.setPageSize(size);
                  table.setPageIndex(0);
                }
          }
          loading={loading}
        />
      )}
    </div>
  );
}

/**
 * The phone rendering of the same rows: one card each, cells routed into slots
 * by their `meta.mobile` role.
 *
 * Un-annotated tables still read correctly — `bucketCells` promotes the first
 * cell to the title and detects the actions column by id.
 */
function DataTableCards<TData>({
  table,
  renderCard,
  loading,
  empty,
  showFooter,
}: {
  table: TanstackTable<TData>;
  /** The caller's own card for a row; the generic label:value card when absent. */
  renderCard?: (row: Row<TData>) => React.ReactNode;
  loading?: boolean;
  empty: React.ReactNode;
  /** Append a totals card mirroring the desktop `<tfoot>`. */
  showFooter?: boolean;
}) {
  if (loading) {
    return (
      <div className="space-y-3">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="mb-card space-y-2 rounded-lg border bg-card p-3">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-3 w-1/3" />
            <Skeleton className="h-3 w-full" />
          </div>
        ))}
      </div>
    );
  }

  const rows = table.getRowModel().rows;
  if (rows.length === 0) return <>{empty}</>;

  return (
    <div className="space-y-3">
      {rows.map((row) => {
        if (renderCard) return <div key={row.id}>{renderCard(row)}</div>;
        const { title, subtitle, badges, figures, fields, actions } = bucketCells(row);
        return (
          // `mb-card`: the phone redesign's white card (light mode; globals.css).
          <div key={row.id} className="mb-card rounded-lg border bg-card p-3.5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                {title && (
                  <div className="font-medium">
                    <CellContent cell={title} />
                  </div>
                )}
                {subtitle && (
                  <div className="text-xs text-muted-foreground">
                    <CellContent cell={subtitle} />
                  </div>
                )}
              </div>
              {badges.length > 0 && (
                <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">
                  {badges.map((c) => (
                    <span key={c.id}><CellContent cell={c} /></span>
                  ))}
                </div>
              )}
            </div>

            {figures.length > 0 && (
              // The figure strip: one compact column per figure, label above
              // value. Each column takes an equal share of the row but never
              // less than its own content (longest label word, the whole value
              // — values do not wrap), and a row that cannot hold them all
              // wraps onto the next instead of scrolling sideways. `gap-px`
              // over a border-coloured background draws the dividers between
              // columns and between wrapped rows alike.
              <dl className="mt-2.5 flex flex-wrap gap-px overflow-hidden rounded-lg border bg-border">
                {figures.map((c) => (
                  <div key={c.id} className="flex flex-1 basis-0 flex-col items-center justify-between gap-1 bg-card px-1.5 py-2 text-center">
                    <dt className="text-[10px] font-medium leading-tight tracking-tight text-muted-foreground">{mobileLabel(c)}</dt>
                    <dd className="whitespace-nowrap text-sm font-medium leading-5 tabular-nums">
                      <CellContent cell={c} />
                    </dd>
                  </div>
                ))}
              </dl>
            )}

            {fields.length > 0 && (
              <dl className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                {fields.map((c) => {
                  // Full-width fields carry prose (notes, remarks, an issue
                  // description), so they stack and read left-to-right. Narrow
                  // fields are short values that line up better right-aligned
                  // against their label.
                  const full = c.column.columnDef.meta?.mobileFull;
                  return (
                    <div
                      key={c.id}
                      className={cn(
                        'flex gap-2',
                        full
                          ? 'col-span-2 flex-col items-start gap-0.5'
                          // `flex-wrap`: on a 320px phone each of the two columns
                          // is about 130px, and a label beside a value that cannot
                          // break ("Rs. 19,387.50", a date) is wider than that. The
                          // label never shrinks, so the value used to stick out of
                          // the card and make the page scroll sideways. Now it
                          // drops to its own line, still right-aligned.
                          : 'min-w-0 flex-wrap items-baseline justify-between gap-y-0'
                      )}
                    >
                      <dt className="shrink-0 text-muted-foreground">{mobileLabel(c)}</dt>
                      <dd
                        className={cn(
                          'min-w-0 font-medium',
                          full ? 'w-full text-left' : 'ml-auto text-right tabular-nums'
                        )}
                      >
                        <CellContent cell={c} />
                      </dd>
                    </div>
                  );
                })}
              </dl>
            )}

            {actions && (
              // Touch targets, centrally. `min-height` has no competing declaration
              // from the `h-8`/`size-8` on the icon buttons inside, and this
              // descendant selector outranks those single-class utilities anyway —
              // so every actions column reaches 44px without touching a call site.
              <div className="mt-3 flex flex-wrap items-center justify-end gap-1 border-t pt-2.5 [&_button]:min-h-11 [&_button]:min-w-11 [&_svg]:size-4.5">
                <CellContent cell={actions} />
              </div>
            )}
          </div>
        );
      })}

      {/* Totals, mirroring the desktop <tfoot>. Without this the phone layout
          would be the one place the total is missing — and a phone is where a
          branch manager actually reads this table.

          Only FIGURE columns are listed. A column with no footer (the product
          name) would render an empty label:value pair, and an identity column
          whose footer is just the row's label ("Total" on the ID column, which
          the desktop <tfoot> needs at its far left) would render as
          "ID: Total" — noise in a list that is meant to be numbers. Identity
          columns are exactly the ones bucketed as the card's title/subtitle, so
          that annotation is what filters them. */}
      {showFooter && (
        <div className="rounded-lg border bg-muted/50 p-3 max-md:rounded-[24px] max-md:border-0 max-md:bg-accent">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Total</p>
          <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
            {table.getFooterGroups().flatMap((fg) =>
              fg.headers
                .filter((h) => {
                  if (h.isPlaceholder || h.column.columnDef.footer == null) return false;
                  const slot = h.column.columnDef.meta?.mobile;
                  return slot !== 'title' && slot !== 'subtitle';
                })
                .map((h) => (
                  <div key={h.id} className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2">
                    <dt className="shrink-0 text-muted-foreground">
                      {flexRender(h.column.columnDef.header, h.getContext())}
                    </dt>
                    <dd className="ml-auto min-w-0 text-right font-semibold tabular-nums">
                      {flexRender(h.column.columnDef.footer, h.getContext())}
                    </dd>
                  </div>
                )),
            )}
          </dl>
        </div>
      )}
    </div>
  );
}
