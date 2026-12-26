'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ClipboardList, Plus, WifiOff } from 'lucide-react';
import { businessDateStr, type ReportSummary } from '@mb/shared';

import { useAuth } from '@/hooks/useAuth';
import { useOnline } from '@/hooks/useOnline';
import { useSettings } from '@/hooks/useSettings';
import { useReportSummary } from '@/lib/queries';
import { formatTime } from '@/utils/date';
import { logger } from '@/utils/logger';
import { cn } from '@/lib/utils';
import { ROUTES } from '@/utils/routes';
import { buttonVariants } from '@/components/ui/button';
import { BANNER_MAIN_BUTTON, BANNER_WHITE_BUTTON, PageBanner, greeting, useNow } from '@/components/shared/PageBanner';
import { GeofenceStatusCard } from '@/components/geofence/GeofenceStatusCard';
import { LoginHistoryCard } from '@/components/dashboard/LoginHistoryCard';

import { KeyFigures, Panel, SectionError, Segmented, type KeyFigure } from './branch-v2/parts';
import { Ring } from './branch-v2/charts';
import { SalesSection } from './branch-v2/SalesSection';
import { StockSection } from './branch-v2/StockSection';
import { LatestNotes } from './branch-v2/SidePanels';
import { PERIODS, PERIOD_LABEL, dayLabel, pctText, share, type DashboardPeriod } from './branch-v2/model';
import { readSettings, withSpan, type GraphSettings } from './branch-v2/graph-model';

/**
 * Branch Dashboard — Figma "Branch …" pages (2026-12-26).
 *
 * Top to bottom: the period's key figures, the graphs (Figma page "New Graphs",
 * 2026-12-27), orders, then stock.
 *
 * ─── Where each figure comes from ────────────────────────────────────────────
 *
 * Each request is scoped to the caller's own branch SERVER-side from the JWT,
 * and every total is the API's own. Only the bars of the sales-by-hour graph
 * are added up in the browser: the API has no such figure.
 *
 *   /api/reports/summary          the key figures, Orders
 *   /api/sales-analytics          sales by day, products, payments
 *   /api/orders?from&to           sale times, for the graph by hour
 *   /api/data/expenses/aggregate  expenses by day and category
 *   /api/stock/history            today's stock statement, seven-day table
 *
 * and the product balances and notifications in their panels.
 *
 * The period and the graph's "Show" setting are one choice, so the graphs and
 * the key figures always speak of the same days. Stock is always today: what is
 * on the shelf is a fact about now.
 *
 * `docs/branch-dashboard-v2-api-map.md` has the full account.
 */

const SETTINGS_KEY = 'mb:dashboard-graph';

/** This device's graph settings. Storage can be full or blocked; the graph works without it. */
function savedSettings(): GraphSettings {
  try {
    return readSettings(window.localStorage.getItem(SETTINGS_KEY));
  } catch {
    return readSettings(null);
  }
}

export function BranchDashboard() {
  const { token, user } = useAuth();
  const { settings } = useSettings();
  const online = useOnline();
  const now = useNow();
  // A reload opens on today again; how the graph looks is remembered.
  const [graph, setGraph] = useState<GraphSettings>(() => withSpan(savedSettings(), 'daily'));
  const period = graph.span;

  const cur = settings?.currencySymbol || 'Rs.';
  const money = (n: number) => `${cur} ${Math.round(n).toLocaleString()}`;

  // The business date, not the calendar one: between midnight and 2 AM they
  // differ, and every API here groups on the business date.
  const today = businessDateStr();
  const periodLabel = PERIOD_LABEL[period];
  const changeGraph = (next: GraphSettings) => {
    setGraph(next);
    try {
      window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
    } catch {
      // Kept for this visit only.
    }
  };
  const branchId = user?.branchId ?? null;
  const branchName = user?.branchName || 'Your branch';

  // `basic`: this screen reads the summary's totals only — the product ranking
  // and payment mix come from sales-analytics, so the server skips those
  // group-bys. `keepPrevious` leaves the last period's figures up (dimmed)
  // while the next loads, rather than collapsing the page to skeletons.
  const summaryQ = useReportSummary(token, period, branchId, null, 'basic', { keepPrevious: true });

  useEffect(() => {
    if (summaryQ.error) logger.error('Branch dashboard: summary request failed', summaryQ.error);
  }, [summaryQ.error]);

  const summary = summaryQ.data ?? null;
  const summaryLoading = summaryQ.isPending;
  const summaryFailed = summaryQ.isError && !summary;
  const summaryStale = summaryQ.isPlaceholderData;

  // Cached figures are never presented as live: offline, or after a failed
  // refresh, the heading says when they were fetched.
  const showingCache = !!summary && (!online || summaryQ.isError);

  const ordersPanel = (
    <OrdersPanel
      summary={summary}
      note={periodLabel}
      loading={summaryLoading}
      failed={summaryFailed}
      stale={summaryStale}
      money={money}
    />
  );

  return (
    <div className="mx-auto flex max-w-[1400px] flex-col gap-4 tabular-nums">
      <PageBanner
        title={user?.displayName ? `${greeting(now)}, ${user.displayName}` : greeting(now)}
        note={
          summary && !summaryStale
            ? `${branchName} · ${periodLabel}: ${summary.totalPending.toLocaleString()} ${summary.totalPending === 1 ? 'order' : 'orders'} waiting`
            : branchName
        }
        actions={
          <>
            <Link href={`${ROUTES.BRANCH_SALES}?new=1`} className={cn(buttonVariants(), BANNER_MAIN_BUTTON)}>
              <Plus aria-hidden /> New sale
            </Link>
            <Link href={ROUTES.BRANCH_NEW_ORDERS} className={cn(buttonVariants({ variant: 'outline' }), BANNER_WHITE_BUTTON)}>
              <ClipboardList aria-hidden /> New order
            </Link>
          </>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">
            {periodLabel} at a glance · {dayLabel(today)} {today.slice(0, 4)}
          </p>
          {showingCache && (
            <p role="status" className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400">
              <WifiOff className="size-3.5" aria-hidden />
              {online ? 'Could not refresh' : 'Offline'} · last updated {formatTime(new Date(summaryQ.dataUpdatedAt))}
            </p>
          )}
        </div>
        <Segmented options={PERIODS} value={period} onChange={(next: DashboardPeriod) => changeGraph(withSpan(graph, next))} label="Period" className="max-md:w-full" />
      </div>

      {/* Renders nothing unless geofencing applies to this user. */}
      <GeofenceStatusCard />

      {summaryFailed ? (
        <SectionError what="the dashboard" onRetry={() => summaryQ.refetch()} retrying={summaryQ.isFetching} />
      ) : (
        <KeyFigures
          label={`Key figures, ${periodLabel}`}
          items={summaryFigures(summary, period, money)}
          loading={summaryLoading}
          className={cn('transition-opacity', summaryStale && 'opacity-60')}
        />
      )}

      <SalesSection token={token} today={today} now={now} settings={graph} onSettings={changeGraph} money={money} />

      <div className="grid gap-4 lg:grid-cols-2">
        {ordersPanel}
        <LatestNotes />
      </div>

      <StockSection token={token} branchId={branchId} today={today} money={money} />

      {/* Not in the design, and last for that reason: it is a record to consult
          ("was that me?"), not part of the shop's trading. */}
      <LoginHistoryCard />
    </div>
  );
}

/** Completed is what is left once pending and cancelled are taken off the total. */
function completedOrders(s: ReportSummary): number {
  return Math.max(0, s.totalOrders - s.totalPending - s.totalCancelled);
}

function summaryFigures(s: ReportSummary | null, period: DashboardPeriod, money: (n: number) => string): KeyFigure[] {
  const revenue = s?.totalRevenue ?? 0;
  const expensePct = share(s?.totalExpenses ?? 0, revenue);
  const discountPct = share(s?.totalDiscount ?? 0, revenue);
  // The budget for the range the actual came from — a week's takings against a
  // daily target is a figure that is always over. Absent or zero is "not set",
  // never 0%.
  const budget = s?.budget?.[period] ?? 0;
  const budgetPct = budget > 0 ? Math.round((revenue / budget) * 100) : null;
  return [
    { label: 'Sales', value: money(revenue), note: s ? `${completedOrders(s).toLocaleString()} completed orders` : undefined },
    // `totalProfit` is revenue − expenses on the server (reports.routes.ts),
    // which is exactly what the caption says.
    {
      label: 'Net amount',
      value: money(s?.totalProfit ?? 0),
      note: 'Sales − Expenses',
      valueClassName: (s?.totalProfit ?? 0) < 0 ? 'text-destructive' : undefined,
    },
    {
      label: 'Orders',
      value: (s?.totalOrders ?? 0).toLocaleString(),
      note: s ? `${s.totalPending.toLocaleString()} pending · ${s.totalCancelled.toLocaleString()} cancelled` : undefined,
    },
    {
      label: 'Expenses',
      value: money(s?.totalExpenses ?? 0),
      note: expensePct === null ? 'No sales to compare against' : `${pctText(expensePct)} of sales`,
    },
    // Already deducted from Sales by the server — shown so a branch can see what
    // it gave away, not to be subtracted again.
    {
      label: 'Discounts',
      value: money(s?.totalDiscount ?? 0),
      note: discountPct === null ? 'Already off Sales' : `${pctText(discountPct)} · already off Sales`,
    },
    budgetPct === null
      ? { label: 'Budget', value: 'Not set', note: 'Ask Admin to set one', valueClassName: 'text-muted-foreground' }
      : {
          label: 'Budget reached',
          value: `${budgetPct}%`,
          note: `of ${money(budget)}`,
          valueClassName: budgetPct >= 100 ? 'text-emerald-700 dark:text-emerald-400' : undefined,
        },
  ];
}

function OrdersPanel({
  summary: s,
  note,
  loading,
  failed,
  stale,
  money,
}: {
  summary: ReportSummary | null;
  note: string;
  loading: boolean;
  failed: boolean;
  stale: boolean;
  money: (n: number) => string;
}) {
  const completed = s ? completedOrders(s) : 0;
  const pct = s ? share(completed, s.totalOrders) : null;
  const pctOf = (n: number) => share(n, s?.totalOrders ?? 0) ?? 0;
  const parts = [
    { key: 'Completed', n: completed, color: 'var(--chart-1)' },
    { key: 'Pending', n: s?.totalPending ?? 0, color: 'var(--chart-2)' },
    { key: 'Cancelled', n: s?.totalCancelled ?? 0, color: 'var(--chart-5)' },
  ];

  return (
    <Panel
      title="Orders"
      note={note}
      className={cn('transition-opacity', stale && 'opacity-60')}
      // The side menu has no entry for this page.
      aside={
        <Link
          href={ROUTES.BRANCH_ORDERS}
          className="rounded text-[13px] font-semibold text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none max-md:py-2"
        >
          All orders
        </Link>
      }
    >
      {failed ? (
        <p className="py-6 text-sm text-muted-foreground">Unable to load orders. Retry at the top of the page.</p>
      ) : (
        <div className="flex flex-wrap items-center gap-5">
          <Ring
            label={pct === null ? 'No orders yet' : `${Math.round(pct)}% of orders completed`}
            parts={parts.map((p) => ({ key: p.key, pct: pctOf(p.n), color: p.color }))}
          >
            <div className="text-2xl leading-7 font-semibold tracking-[-0.02em]">
              {loading ? '…' : pct === null ? '—' : `${Math.round(pct)}%`}
            </div>
            <div className="text-xs text-muted-foreground">{pct === null && !loading ? 'No orders' : 'completed'}</div>
          </Ring>
          <dl className="min-w-[180px] flex-1 divide-y">
            {parts.map((p) => (
              <div key={p.key} className="flex items-center gap-2 py-2 text-[13px]">
                <span aria-hidden className="size-2 rounded-full" style={{ background: p.color }} />
                <dt>{p.key}</dt>
                <dd className="ml-auto font-semibold tabular-nums">{loading ? '…' : p.n.toLocaleString()}</dd>
              </div>
            ))}
            <div className="flex justify-between py-2 text-[13px]">
              <dt className="font-medium">All orders</dt>
              <dd className="font-semibold tabular-nums">{loading ? '…' : (s?.totalOrders ?? 0).toLocaleString()}</dd>
            </div>
            <div className="flex justify-between py-2 text-[13px]">
              <dt className="text-muted-foreground">Average order</dt>
              <dd className="font-semibold tabular-nums">{loading ? '…' : money(s?.averageOrderValue ?? 0)}</dd>
            </div>
          </dl>
        </div>
      )}
    </Panel>
  );
}
