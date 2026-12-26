'use client';

import { FileSpreadsheet, FileText, Loader2, Download } from 'lucide-react';
import type { SalesAnalytics } from '@mb/shared';

import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { PAYMENT_METHOD_LABELS } from '@/utils/constants';
import { cn } from '@/lib/utils';

import { dayCount } from '../daily-sales/ranges';
import { useSalesExport } from '../daily-sales/useSalesExport';
import { KeyFigures, Panel, PanelEmpty, SectionError, SectionHeading, type KeyFigure } from './parts';
import { BarList, PART_COLORS, TrendGraph } from './charts';
import { bucketTrend, dayLabel, pctText, rangeLabel, share, type DashboardPeriod, type PeriodMeta } from './model';

const TOP_LIMIT = 5;

/**
 * The sales half of the dashboard: the graph beside the lowest stock, six
 * figures about the same days, then orders, payment mix and best sellers.
 * Everything but the panels the composer hands in is one
 * `/api/sales-analytics` answer.
 */
export function SalesSection({
  token,
  period,
  meta,
  today,
  branchName,
  analytics,
  loading,
  failed,
  stale,
  retrying,
  onRetry,
  compare,
  onCompareChange,
  money,
  orders,
  lowStock,
  recentOrders,
}: {
  token: string;
  period: DashboardPeriod;
  meta: PeriodMeta;
  today: string;
  branchName: string;
  analytics: SalesAnalytics | null;
  loading: boolean;
  failed: boolean;
  /** Showing the previous period's answer while the new one loads. */
  stale: boolean;
  retrying: boolean;
  onRetry: () => void;
  compare: boolean;
  onCompareChange: (next: boolean) => void;
  money: (n: number) => string;
  /** The Orders panel — summary data, so the composer owns it. */
  orders: React.ReactNode;
  lowStock: React.ReactNode;
  recentOrders: React.ReactNode;
}) {
  const { exporting, exportReport } = useSalesExport(token, {
    from: meta.from,
    to: meta.to,
    topLimit: TOP_LIMIT,
    compare,
  });

  const windowLabel = analytics ? rangeLabel(analytics.from, analytics.effectiveTo) : rangeLabel(meta.from, meta.to);
  // "No sales" means no money AND no unpaid staff sales — see DailySalesSection.
  const isEmpty = !!analytics && analytics.totalTransactions === 0 && analytics.staffCount === 0;

  const c = analytics?.comparison ?? null;

  return (
    <>
      <SectionHeading title="Sales" note={`${meta.trendLabel} · ${windowLabel} · ${branchName}`}>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant={compare ? 'secondary' : 'outline'}
            className={cn('h-9', compare && 'bg-accent text-accent-foreground hover:bg-accent')}
            aria-pressed={compare}
            onClick={() => onCompareChange(!compare)}
          >
            Compare
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger
              disabled={!!exporting}
              aria-label="Export sales report"
              render={<Button size="sm" variant="outline" className="h-9" />}
            >
              {exporting ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
              Export
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuGroup>
                <DropdownMenuLabel>Export report</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => exportReport('excel')} className="gap-2">
                  <FileSpreadsheet className="size-4" /> Excel
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => exportReport('pdf')} className="gap-2">
                  <FileText className="size-4" /> PDF
                </DropdownMenuItem>
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </SectionHeading>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        {failed ? (
          <SectionError what="sales figures" onRetry={onRetry} retrying={retrying} />
        ) : (
          <Panel
            title={meta.chartTitle}
            className={cn('transition-opacity', stale && 'opacity-60')}
            aside={
              !loading && analytics && (
                <div className="text-right">
                  <p className="text-xl leading-6 font-semibold tracking-[-0.02em] tabular-nums">{money(analytics.totalSales)}</p>
                  <p className="text-xs text-muted-foreground">
                    {/* No percentage against a period that took nothing. */}
                    {c && c.changePct !== null ? (
                      <>
                        <span className={cn('font-semibold', changeTone(c.direction))}>{signed(c.changePct)}</span> than before
                      </>
                    ) : c ? 'No sales in the previous period' : 'Total sales'}
                  </p>
                </div>
              )
            }
          >
            {loading ? (
              <Skeleton className="h-[270px] w-full" />
            ) : isEmpty || !analytics ? (
              <PanelEmpty>No sales recorded for this period.</PanelEmpty>
            ) : (
              <SalesGraph analytics={analytics} period={period} meta={meta} today={today} money={money} />
            )}
          </Panel>
        )}
        {lowStock}
      </div>

      {!failed && (
        <KeyFigures
          plain
          label="Sales figures"
          loading={loading}
          className={cn('transition-opacity', stale && 'opacity-60')}
          items={salesFigures(analytics, today, money)}
        />
      )}

      <div className={cn('grid gap-4 lg:grid-cols-2 transition-opacity', !failed && 'wide:grid-cols-3', stale && 'opacity-60')}>
        {orders}
        {!failed && (
          <>
            <Panel title="Payment methods" note={meta.trendLabel}>
              {loading ? (
                <div className="space-y-3">
                  <Skeleton className="h-3 w-full" />
                  <Skeleton className="h-9 w-full" />
                  <Skeleton className="h-9 w-full" />
                </div>
              ) : !analytics || analytics.paymentMethods.length === 0 ? (
                <PanelEmpty>No payments in this period yet.</PanelEmpty>
              ) : (
                <PaymentMix analytics={analytics} money={money} />
              )}
            </Panel>
            <Panel title="Top selling products" note={meta.trendLabel} className="lg:max-wide:col-span-2">
              {loading ? (
                <div className="space-y-3">
                  {Array.from({ length: TOP_LIMIT }).map((_, i) => <Skeleton key={i} className="h-8 w-full" />)}
                </div>
              ) : !analytics || analytics.topProducts.length === 0 ? (
                <PanelEmpty>Nothing sold in this period yet.</PanelEmpty>
              ) : (
                <BarList
                  rows={analytics.topProducts.map((p) => ({
                    key: p.productId || p.productName,
                    label: p.productName,
                    value: p.sales,
                    text: money(p.sales),
                    note: `${p.qty.toLocaleString()} sold`,
                  }))}
                />
              )}
            </Panel>
          </>
        )}
      </div>

      {recentOrders}
    </>
  );
}

function signed(pct: number): string {
  return `${pct > 0 ? '+' : ''}${pct}%`;
}

function changeTone(direction: string): string {
  if (direction === 'up') return 'text-emerald-700 dark:text-emerald-400';
  if (direction === 'down') return 'text-red-700 dark:text-red-400';
  return 'text-muted-foreground';
}

function salesFigures(a: SalesAnalytics | null, today: string, money: (n: number) => string): KeyFigure[] {
  const c = a?.comparison ?? null;
  return [
    { label: "Today's sales", value: money(a?.todaySales ?? 0), note: dayLabel(today) },
    {
      label: 'Average a day',
      value: money(a?.averageDailySales ?? 0),
      note: a ? `Over ${dayCount(a.from, a.effectiveTo)} days` : undefined,
    },
    // An em dash rather than Rs. 0 when nothing sold: there is no best or worst
    // day without a day. Lowest is over TRADING days only.
    {
      label: 'Highest day',
      value: a?.highestDay ? money(a.highestDay.sales) : '—',
      note: a?.highestDay
        ? `${dayLabel(a.highestDay.date)} · ${a.highestDay.transactions.toLocaleString()} sales`
        : 'No sales yet',
    },
    {
      label: 'Lowest day',
      value: a?.lowestDay ? money(a.lowestDay.sales) : '—',
      note: a?.lowestDay ? dayLabel(a.lowestDay.date) : 'No sales yet',
    },
    {
      label: 'Number of sales',
      value: (a?.totalTransactions ?? 0).toLocaleString(),
      note: a ? rangeLabel(a.from, a.effectiveTo) : undefined,
    },
    {
      label: 'Previous period',
      value: c ? money(c.sales) : '—',
      note: !c
        ? 'Turn on Compare to see it'
        : c.changePct === null
          ? 'No sales then'
          : `${signed(c.changePct)} since then`,
    },
  ];
}

function SalesGraph({
  analytics,
  period,
  meta,
  today,
  money,
}: {
  analytics: SalesAnalytics;
  period: DashboardPeriod;
  meta: PeriodMeta;
  today: string;
  money: (n: number) => string;
}) {
  const buckets = bucketTrend(analytics.daily, period, today);
  // Per day it is the API's own average. Per week / month it is the same total
  // spread over the bars drawn, which is what a line across those bars means.
  const average =
    period === 'daily' ? analytics.averageDailySales : buckets.length ? analytics.totalSales / buckets.length : 0;

  return (
    <>
      <div className="mb-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="h-0.5 w-4 rounded-full bg-chart-1" />
          Sales
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="w-4 border-t border-dashed border-[#a8bab8]" />
          Average {money(average)}
        </span>
      </div>
      <TrendGraph
        kind={period === 'daily' ? 'line' : 'bars'}
        label={`${meta.chartTitle}, ${rangeLabel(analytics.from, analytics.effectiveTo)}`}
        average={average}
        format={money}
        points={buckets.map((b) => ({
          key: b.key,
          label: b.label,
          title: b.title,
          value: b.sales,
          detail: `${b.transactions.toLocaleString()} sales`,
          current: b.current,
        }))}
      />
    </>
  );
}

function PaymentMix({ analytics, money }: { analytics: SalesAnalytics; money: (n: number) => string }) {
  // The rows sum exactly to `totalSales` (staff sales are excluded from both).
  const total = analytics.totalSales;
  const methods = analytics.paymentMethods.map((m, i) => ({
    ...m,
    name: PAYMENT_METHOD_LABELS[m.method] ?? m.method,
    pct: share(m.total, total) ?? 0,
    color: PART_COLORS[i % PART_COLORS.length]!,
  }));

  return (
    <>
      <div
        role="img"
        aria-label={methods.map((m) => `${m.name} ${pctText(m.pct)}`).join(', ')}
        className="flex h-3 gap-0.5 overflow-hidden rounded-full bg-muted"
      >
        {methods.filter((m) => m.pct > 0).map((m) => (
          <div key={m.method} className="h-full" style={{ width: `${m.pct}%`, background: m.color }} />
        ))}
      </div>
      <ul className="mt-3 divide-y">
        {methods.map((m) => (
          <li key={m.method} className="flex items-center gap-2.5 py-2.5 last:pb-0">
            <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: m.color }} />
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-medium">{m.name}</p>
              <p className="text-xs text-muted-foreground tabular-nums">
                {m.count.toLocaleString()} sales · {pctText(m.pct)}
              </p>
            </div>
            <span className="text-[13px] font-semibold tabular-nums">{money(m.total)}</span>
          </li>
        ))}
      </ul>
    </>
  );
}
