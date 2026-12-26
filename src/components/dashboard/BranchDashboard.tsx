'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ClipboardList, Plus, WifiOff } from 'lucide-react';
import { businessDateStr, type ReportSummary } from '@mb/shared';

import { useAuth } from '@/hooks/useAuth';
import { useOnline } from '@/hooks/useOnline';
import { useSettings } from '@/hooks/useSettings';
import { useReportSummary, useSalesAnalytics } from '@/lib/queries';
import { formatTime } from '@/utils/date';
import { logger } from '@/utils/logger';
import { cn } from '@/lib/utils';
import { ROUTES } from '@/utils/routes';
import { buttonVariants } from '@/components/ui/button';
import { BANNER_MAIN_BUTTON, BANNER_WHITE_BUTTON, PageBanner, greeting, useNow } from '@/components/shared/PageBanner';
import { GeofenceStatusCard } from '@/components/geofence/GeofenceStatusCard';
import { LoginHistoryCard } from '@/components/dashboard/LoginHistoryCard';

import { KeyFigures, Panel, SectionError, Segmented, type KeyFigure } from './branch-v2/parts';
import { BarList, Ring } from './branch-v2/charts';
import { SalesSection } from './branch-v2/SalesSection';
import { StockSection } from './branch-v2/StockSection';
import { LatestNotes, LowestStock, RecentOrders } from './branch-v2/SidePanels';
import { PERIODS, dayLabel, pctText, periodMeta, share, type DashboardPeriod, type PeriodMeta } from './branch-v2/model';

/**
 * Branch Dashboard — Figma "Branch …" pages (2026-12-26).
 *
 * Top to bottom: the period's key figures, the sales graph beside the lowest
 * stock, what the sales were made of, the newest orders, then stock.
 *
 * ─── Where each figure comes from ────────────────────────────────────────────
 *
 * Each request is already aggregated by the API and scoped to the
 * caller's own branch SERVER-side from the JWT. Nothing on this screen is
 * totalled in the browser.
 *
 *   /api/reports/summary     the key figures, the bars, Orders
 *   /api/sales-analytics     the graph, its figures, products, payments
 *   /api/stock/history?date  today's stock statement, figures and flow
 *   /api/stock/history?days  the seven-day history table
 *
 * and the product balances, newest orders and notifications in SidePanels.
 *
 * The period toggle reframes the first two. Stock is always today and seven
 * days: what is on the shelf is a fact about now.
 *
 * `docs/branch-dashboard-v2-api-map.md` has the full account.
 */

export function BranchDashboard() {
  const { token, user } = useAuth();
  const { settings } = useSettings();
  const online = useOnline();
  const now = useNow();
  const [period, setPeriod] = useState<DashboardPeriod>('daily');
  const [compare, setCompare] = useState(true);

  const cur = settings?.currencySymbol || 'Rs.';
  const money = (n: number) => `${cur} ${Math.round(n).toLocaleString()}`;

  // The business date, not the calendar one: between midnight and 2 AM they
  // differ, and every API here groups on the business date.
  const today = businessDateStr();
  const meta = useMemo(() => periodMeta(period, today), [period, today]);
  const branchId = user?.branchId ?? null;
  const branchName = user?.branchName || 'Your branch';

  // `basic`: this screen reads the summary's totals only — the product ranking
  // and payment mix come from sales-analytics, so the server skips those
  // group-bys. `keepPrevious` leaves the last period's figures up (dimmed)
  // while the next loads, rather than collapsing the page to skeletons.
  const summaryQ = useReportSummary(token, period, branchId, null, 'basic', { keepPrevious: true });
  const analyticsQ = useSalesAnalytics(
    token,
    { from: meta.from, to: meta.to, topLimit: 5, compare },
    { enabled: !!token, keepPrevious: true },
  );

  useEffect(() => {
    if (summaryQ.error) logger.error('Branch dashboard: summary request failed', summaryQ.error);
    if (analyticsQ.error) logger.error('Branch dashboard: sales analytics request failed', analyticsQ.error);
  }, [summaryQ.error, analyticsQ.error]);

  const summary = summaryQ.data ?? null;
  const analytics = analyticsQ.data ?? null;
  const summaryLoading = summaryQ.isPending;
  const analyticsLoading = analyticsQ.isPending;
  const summaryFailed = summaryQ.isError && !summary;
  const analyticsFailed = analyticsQ.isError && !analytics;
  const summaryStale = summaryQ.isPlaceholderData;

  // Cached figures are never presented as live: offline, or after a failed
  // refresh, the heading says when they were fetched.
  const showingCache = !!summary && (!online || summaryQ.isError);

  const ordersPanel = (
    <OrdersPanel
      summary={summary}
      meta={meta}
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
            ? `${branchName} · ${meta.summaryLabel}: ${summary.totalPending.toLocaleString()} ${summary.totalPending === 1 ? 'order' : 'orders'} waiting`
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
            {meta.summaryLabel} at a glance · {dayLabel(today)} {today.slice(0, 4)}
          </p>
          {showingCache && (
            <p role="status" className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400">
              <WifiOff className="size-3.5" aria-hidden />
              {online ? 'Could not refresh' : 'Offline'} · last updated {formatTime(new Date(summaryQ.dataUpdatedAt))}
            </p>
          )}
        </div>
        <Segmented options={PERIODS} value={period} onChange={setPeriod} label="Period" className="max-md:w-full" />
      </div>

      {/* Renders nothing unless geofencing applies to this user. */}
      <GeofenceStatusCard />

      {summaryFailed ? (
        <SectionError what="the dashboard" onRetry={() => summaryQ.refetch()} retrying={summaryQ.isFetching} />
      ) : (
        <KeyFigures
          label={`Key figures, ${meta.summaryLabel}`}
          items={summaryFigures(summary, period, money)}
          loading={summaryLoading}
          className={cn('transition-opacity', summaryStale && 'opacity-60')}
        />
      )}

      <SalesSection
        token={token}
        period={period}
        meta={meta}
        today={today}
        branchName={branchName}
        analytics={analytics}
        loading={analyticsLoading}
        failed={analyticsFailed}
        stale={analyticsQ.isPlaceholderData}
        retrying={analyticsQ.isFetching}
        onRetry={() => analyticsQ.refetch()}
        compare={compare}
        onCompareChange={setCompare}
        money={money}
        orders={ordersPanel}
        lowStock={<LowestStock token={token} />}
        recentOrders={
          <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <RecentOrders money={money} />
            <div className="flex min-w-0 flex-col gap-4">
              {!summaryFailed && (
                <MoneyBars summary={summary} meta={meta} loading={summaryLoading} stale={summaryStale} money={money} />
              )}
              <LatestNotes />
            </div>
          </div>
        }
      />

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

/** Sales, Net, Expenses and Discounts as four bars on ONE scale. */
function MoneyBars({
  summary: s,
  meta,
  loading,
  stale,
  money,
}: {
  summary: ReportSummary | null;
  meta: PeriodMeta;
  loading: boolean;
  stale: boolean;
  money: (n: number) => string;
}) {
  const row = (key: string, value = 0, soft = false) => ({ key, label: key, value, text: money(value), soft });
  return (
    <Panel title="Money in and out" note={meta.summaryLabel} className={cn('transition-opacity', stale && 'opacity-60')}>
      <BarList
        loading={loading}
        rows={[
          row('Sales', s?.totalRevenue),
          row('Net amount', s?.totalProfit),
          row('Expenses', s?.totalExpenses, true),
          row('Discounts', s?.totalDiscount, true),
        ]}
      />
    </Panel>
  );
}

function OrdersPanel({
  summary: s,
  meta,
  loading,
  failed,
  stale,
  money,
}: {
  summary: ReportSummary | null;
  meta: PeriodMeta;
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
    <Panel title="Orders" note={meta.summaryLabel} className={cn('transition-opacity', stale && 'opacity-60')}>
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
