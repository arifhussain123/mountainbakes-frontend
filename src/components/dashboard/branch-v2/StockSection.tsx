'use client';

import { useEffect } from 'react';
import type { BranchStockHistoryRow, StockReconciliation } from '@mb/shared';

import { useBranchStockDay, useBranchStockHistory } from '@/lib/queries';
import { useStockRealtime } from '@/hooks/useStockRealtime';
import { Skeleton } from '@/components/ui/skeleton';
import { endDifference } from '@/components/stock/BranchStockStatement';
import { addDays } from '../daily-sales/ranges';
import { logger } from '@/utils/logger';
import { cn } from '@/lib/utils';

import { KeyFigures, Panel, PanelEmpty, SectionError, TEAL_FILL } from './parts';
import { barPct, compact, fullDate, shortDate, weekday } from './model';

/** The history table always reads a week — this is a dashboard card, not a report. */
const HISTORY_DAYS = 7;

const GAIN = 'text-emerald-700 dark:text-emerald-400';
const LOSS = 'text-red-700 dark:text-red-400';

/**
 * The stock half of the dashboard: today's ledger three ways (figures, statement,
 * flow bars) and the last seven business days as a table.
 *
 * AMOUNTS ARE STOCK VALUED AT TODAY'S PRICE LIST, not money taken — Sold here is
 * `units × current price` and will differ from Sales above. See
 * `BranchStockHistoryCard` for why that is the design.
 *
 * Today and seven days, whatever the period toggle says: what is on the shelf
 * is a fact about now.
 */
export function StockSection({
  token,
  branchId,
  today,
  beside,
  money,
}: {
  token: string;
  branchId: string | null;
  today: string;
  /** The card that shares the first row with today's stock figures. */
  beside: React.ReactNode;
  money: (n: number) => string;
}) {
  const dayQ = useBranchStockDay(token, { date: today, branchId });
  const historyQ = useBranchStockHistory(token, { branchId, days: HISTORY_DAYS });
  // Same invalidation stream the Stock page rides: a sale or a Production
  // approval moves stock, and this section is a view of exactly those movements.
  useStockRealtime();

  useEffect(() => {
    if (dayQ.error) logger.error('Branch dashboard: stock day request failed', dayQ.error);
    if (historyQ.error) logger.error('Branch dashboard: stock history request failed', historyQ.error);
  }, [dayQ.error, historyQ.error]);

  const row = dayQ.data?.row ?? null;
  const loading = dayQ.isPending;
  const failed = dayQ.isError && !row;

  return (
    <>
      <div className="grid gap-4 lg:grid-cols-2">
        {beside}
        <Panel title="Stock" note={`Valued at current prices · ${fullDate(today)}`} className="flex flex-col" bodyClassName="flex flex-1 flex-col">
          {failed ? (
            <SectionError what="today's stock" onRetry={() => dayQ.refetch()} retrying={dayQ.isFetching} />
          ) : (
            <KeyFigures
              plain
              label="Stock figures, today"
              loading={loading}
              className="flex-1 grid-cols-2 shadow-none sm:grid-cols-2 md:grid-cols-2 lg:grid-cols-2 xl:grid-cols-2"
              items={[
                { label: 'Carried in', value: money(row?.openingAmount ?? 0), note: row ? `${qty(row.openingQty)} items` : undefined },
                { label: 'New stock', value: money(row?.newAmount ?? 0), note: row ? `${qty(row.newQty)} items` : undefined },
                { label: 'Sold', value: money(row?.soldAmount ?? 0), note: row ? `${qty(row.soldQty)} items` : undefined },
                {
                  label: 'Left now',
                  value: money(row?.balanceAmount ?? 0),
                  note: row ? `${qty(row.balanceQty)} items · ${qty(endDifference(row).qty)} difference` : undefined,
                  valueClassName: 'text-primary',
                },
              ]}
            />
          )}
        </Panel>
      </div>

      {!failed && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Stock detail" note="Today, line by line" bodyClassName="pt-2">
            {loading || !row ? (
              <div className="space-y-2 py-2">
                {Array.from({ length: 5 }).map((_, i) => (
                  <Skeleton key={i} className="h-8 w-full" />
                ))}
              </div>
            ) : (
              <StockLedger row={row} reconciliation={dayQ.data?.reconciliation ?? null} money={money} />
            )}
          </Panel>
          <Panel title="Stock in and out" note="Number of items, today" className="flex flex-col" bodyClassName="flex-1">
            {loading || !row ? <Skeleton className="h-[240px] w-full" /> : <StockFlow row={row} />}
          </Panel>
        </div>
      )}

      <Panel
        title={`Stock history, last ${HISTORY_DAYS} days`}
        note="Sold is valued at current prices, not the till total"
        bodyClassName="px-0 pt-3 pb-0"
      >
        {historyQ.isPending ? (
          <div className="space-y-2 p-3.5">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-9 w-full" />
            ))}
          </div>
        ) : historyQ.isError && !historyQ.data ? (
          <div className="p-3.5">
            <SectionError
              what="stock history"
              onRetry={() => historyQ.refetch()}
              retrying={historyQ.isFetching}
            />
          </div>
        ) : (historyQ.data?.rows ?? []).length === 0 ? (
          <PanelEmpty>Days appear here once stock starts moving in this branch.</PanelEmpty>
        ) : (
          <>
            <StockHistory rows={historyQ.data!.rows} money={money} />
            {/* Only when the ledger read actually hit its cap. Silence would read
                as "this is the whole period". */}
            {historyQ.data!.capped && (
              <p className="border-t px-4 py-2.5 text-xs text-muted-foreground">
                Too much history to summarise in one read — showing from {fullDate(historyQ.data!.from)} onwards.
              </p>
            )}
          </>
        )}
      </Panel>
    </>
  );
}

function qty(n: number): string {
  return Math.round(n).toLocaleString();
}

function signedQty(n: number): string {
  // A real minus sign, not a hyphen, so the column of figures lines up.
  return n > 0 ? `+${qty(n)}` : n < 0 ? `−${qty(-n)}` : qty(n);
}

const LEDGER_GRID = 'grid grid-cols-[minmax(0,1fr)_64px_112px] items-center gap-2';

/**
 * One business day as a statement.
 *
 * Every line is the API's figure. The closing balance is printed, not re-added;
 * "End difference" is what the lines above fail to account for and is zero on a
 * healthy day.
 */
function StockLedger({
  row,
  reconciliation,
  money,
}: {
  row: BranchStockHistoryRow;
  reconciliation: StockReconciliation | null;
  money: (n: number) => string;
}) {
  const diff = endDifference(row);
  const lines: { key: string; label: string; date: string; qty: string; amount: number; tone?: string; bold?: boolean }[] =
    [
      { key: 'opening', label: 'Previous balance', date: addDays(row.date, -1), qty: qty(row.openingQty), amount: row.openingAmount },
      { key: 'new', label: 'New stock items', date: row.date, qty: signedQty(row.newQty), amount: row.newAmount, tone: GAIN },
      { key: 'sold', label: 'Sale stock items', date: row.date, qty: signedQty(-row.soldQty), amount: row.soldAmount, tone: LOSS },
    ];
  // Shown only on the days they happened, so the common day stays five lines.
  if (row.returnedQty !== 0 || row.returnedAmount !== 0) {
    lines.push({ key: 'returned', label: 'Returned to production', date: row.date, qty: signedQty(-row.returnedQty), amount: row.returnedAmount, tone: 'text-amber-600 dark:text-amber-400' });
  }
  if (row.adjustmentQty !== 0 || row.adjustmentAmount !== 0) {
    lines.push({ key: 'adjustment', label: 'Stock adjustment', date: row.date, qty: signedQty(row.adjustmentQty), amount: row.adjustmentAmount, tone: 'text-sky-600 dark:text-sky-400' });
  }
  lines.push(
    { key: 'balance', label: 'Remaining stock items', date: row.date, qty: qty(row.balanceQty), amount: row.balanceAmount, bold: true, tone: row.balanceQty < 0 ? 'text-destructive' : undefined },
    { key: 'difference', label: 'End difference', date: row.date, qty: qty(diff.qty), amount: diff.amount, tone: diff.isZero ? undefined : 'text-destructive' },
  );

  return (
    <div role="table" aria-label={`Stock detail for ${fullDate(row.date)}`}>
      <div
        role="row"
        className={cn(LEDGER_GRID, 'border-b py-2 text-xs font-medium text-muted-foreground')}
      >
        <span role="columnheader">Detail</span>
        <span role="columnheader" className="text-right">Qty</span>
        <span role="columnheader" className="text-right">Amount</span>
      </div>
      {lines.map((l) => (
        <div key={l.key} role="row" className={cn(LEDGER_GRID, 'border-b border-border/60 py-2 text-[13px]')}>
          <div role="cell" className="min-w-0">
            <div className={l.bold ? 'font-semibold' : 'font-medium'}>{l.label}</div>
            <div className="text-xs text-muted-foreground">{fullDate(l.date)}</div>
          </div>
          <span role="cell" className={cn('text-right font-semibold tabular-nums', l.tone)}>{l.qty}</span>
          <span role="cell" className={cn('text-right font-semibold tabular-nums', l.tone)}>{money(l.amount)}</span>
        </div>
      ))}
      <ReconciliationNote reconciliation={reconciliation} />
    </div>
  );
}

/**
 * Whether this statement agrees with the Stock page's per-product balances.
 * Says nothing when the API sent no cross-check — absent is not "agrees".
 */
function ReconciliationNote({ reconciliation }: { reconciliation: StockReconciliation | null }) {
  if (!reconciliation) return null;
  if (reconciliation.difference === 0) {
    return <p className={cn('mt-2 text-xs font-semibold', GAIN)}>✓ Agrees with the Stock page</p>;
  }
  return (
    <div className="mt-2 text-xs text-destructive">
      <p className="font-semibold">
        Differs from the Stock page by {signedQty(reconciliation.difference)} ({qty(reconciliation.statementQty)} here,{' '}
        {qty(reconciliation.itemsQty)} there)
      </p>
      {reconciliation.reasons.length > 0 && (
        <p className="text-muted-foreground">
          {reconciliation.reasons.map((r) => `${r.productName} ${signedQty(r.qty)}`).join(' · ')}
        </p>
      )}
    </div>
  );
}

function StockFlow({ row }: { row: BranchStockHistoryRow }) {
  const bars = [
    { label: 'Carried in', qty: row.openingQty },
    { label: 'New stock', qty: row.newQty },
    { label: 'Sold', qty: row.soldQty },
    // What the other three come to, so it is the marked one.
    { label: 'Left now', qty: row.balanceQty, marked: true },
  ];
  const max = Math.max(...bars.map((b) => b.qty));

  return (
    <div role="img" aria-label={bars.map((b) => `${b.label} ${qty(b.qty)}`).join(', ')} className="grid h-full min-h-[240px] grid-cols-4 gap-4">
      {bars.map((b) => (
        <div key={b.label} className="flex min-w-0 flex-col items-center gap-1.5">
          <span
            className={cn(
              'rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums',
              b.marked && 'bg-[#11211f] text-white dark:bg-[#e3efed] dark:text-[#11211f]',
            )}
          >
            {qty(b.qty)}
          </span>
          <div className="relative w-full max-w-9 flex-1 overflow-hidden rounded-t-md bg-muted">
            <div
              className={cn(
                'absolute inset-x-0 bottom-0 rounded-t-md',
                b.marked ? TEAL_FILL : 'bg-linear-to-b from-[#b9deda] to-[#a0d0ca] dark:from-[#3a7f79] dark:to-[#2b625e]',
              )}
              style={{ height: `${barPct(b.qty, max)}%`, minHeight: b.qty > 0 ? 3 : 0 }}
            />
          </div>
          <span className="text-center text-xs leading-tight text-muted-foreground">{b.label}</span>
        </div>
      ))}
    </div>
  );
}

// Phone: six columns that share the screen (`minmax(0,1fr)` lets each shrink) with
// tighter gaps and padding. From `md` up it is the original roomy grid.
const HISTORY_GRID =
  'grid grid-cols-[minmax(0,0.9fr)_repeat(5,minmax(0,1fr))] items-center gap-1 px-3 py-2.5 md:grid-cols-[1.1fr_repeat(5,1fr)] md:gap-2 md:px-4';

/** Column headings: the full word, and what fits a sixth of a phone screen. */
const HISTORY_HEADS: [full: string, short: string][] = [
  ['Previous', 'Prev'],
  ['New', 'New'],
  ['Sold', 'Sold'],
  ['Ret / Adj', 'Ret/Adj'],
  ['Remaining', 'Left'],
];

/**
 * `Ret / Adj` is what makes a row add up — returns to Production and admin
 * corrections, netted and signed, so Previous + New − Sold + Ret/Adj = Remaining.
 */
function StockHistory({ rows, money }: { rows: BranchStockHistoryRow[]; money: (n: number) => string }) {
  return (
    // On a phone the table FITS the screen instead of scrolling sideways: seven
    // days of six figures is something to take in at a glance, and half of it
    // used to sit off-screen behind a scroll nobody knew was there. The old
    // 640px minimum is gone at every width — it forced the same hidden scroll on
    // a tablet in portrait, where the sidebar leaves about 450px and the full
    // figures fit. The scroll from `md` up is only a safety net for an amount
    // long enough to outgrow its column.
    <div className="md:overflow-x-auto">
      <div role="table" aria-label="Branch stock history">
        <div
          role="row"
          className={cn(HISTORY_GRID, 'border-y bg-fin-soft text-xs font-medium text-muted-foreground')}
        >
          <span role="columnheader">Date</span>
          {HISTORY_HEADS.map(([full, short]) => (
            <span key={full} role="columnheader" aria-label={full} className="text-right max-md:tracking-normal">
              <span className="md:hidden">{short}</span>
              <span className="max-md:hidden">{full}</span>
            </span>
          ))}
        </div>
        {rows.map((r) => {
          const otherQty = r.adjustmentQty - r.returnedQty;
          const otherAmount = r.adjustmentAmount - r.returnedAmount;
          return (
            <div
              key={r.date}
              role="row"
              className={cn(HISTORY_GRID, 'border-b border-border/60 transition-colors last:border-b-0 hover:bg-fin-row-hover')}
            >
              {/* "Thu 08 Oct" — stacked as weekday over date on a phone, where
                  the column is too narrow for it on one line. */}
              <span role="cell" className="text-[13px] font-medium max-md:text-xs max-md:leading-tight">
                {weekday(r.date)}
                <span className="max-md:block max-md:font-medium max-md:text-muted-foreground"> {shortDate(r.date)}</span>
              </span>
              <Figure q={qty(r.openingQty)} a={money(r.openingAmount)} short={compact(r.openingAmount)} />
              <Figure q={qty(r.newQty)} a={money(r.newAmount)} short={compact(r.newAmount)} tone={r.newQty ? GAIN : undefined} />
              <Figure q={qty(r.soldQty)} a={money(r.soldAmount)} short={compact(r.soldAmount)} tone={r.soldQty ? LOSS : undefined} />
              {otherQty === 0 && otherAmount === 0 ? (
                <Figure q="—" a="" tone="text-muted-foreground/60" />
              ) : (
                <Figure q={signedQty(otherQty)} a={money(otherAmount)} short={compact(otherAmount)} tone="text-fin-share" />
              )}
              <Figure
                q={qty(r.balanceQty)}
                a={money(r.balanceAmount)}
                short={compact(r.balanceAmount)}
                tone={r.balanceQty < 0 ? 'text-destructive' : undefined}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Quantity over amount — the shape every history cell takes.
 *
 * `short` is the amount as it is shown on a phone: abbreviated ("184.5k") with no
 * currency prefix, because "Rs. 184,520" is wider than a sixth of the screen. The
 * exact figure stays one tap away in the day's statement above, and is what a
 * screen reader is given either way.
 */
function Figure({ q, a, short, tone }: { q: string; a: string; short?: string; tone?: string }) {
  return (
    <div role="cell" className="min-w-0 text-right">
      <div className={cn('text-[13px] font-semibold tabular-nums', tone)}>{q}</div>
      <div className="text-[11px] text-muted-foreground tabular-nums" aria-label={a || undefined}>
        <span className="md:hidden">{short ?? a}</span>
        <span className="max-md:hidden">{a}</span>
      </div>
    </div>
  );
}
