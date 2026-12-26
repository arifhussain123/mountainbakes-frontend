'use client';

import { FileSpreadsheet, FileText, Loader2, Download } from 'lucide-react';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useDayOrders, useExpensesByDay, useSalesAnalytics } from '@/lib/queries';

import { addDays } from '../daily-sales/ranges';
import { useSalesExport } from '../daily-sales/useSalesExport';
import { PERIOD_LABEL, dayLabel } from './model';
import {
  averageOf,
  beforeSoFar,
  changeText,
  expenseGroups,
  historyStart,
  hourPoints,
  hourTotals,
  monthPoints,
  salesUntil,
  spanStart,
  topPoint,
  weekPoints,
  type GraphSettings,
} from './graph-model';
import { SalesGraphPanel, type GraphStat } from './SalesGraphPanel';
import { BestSellers, ExpenseHalfRing, LowStock, MonthCalendar, PaymentSquares, SalesAndExpenses } from './GraphCards';

const TOP_LIMIT = 5;

/**
 * The graphs (Figma page "New Graphs", 2026-12-27).
 *
 * Two `/api/sales-analytics` answers carry them: every day since the 1st of
 * last month, and the chosen period's payments and best sellers. Expenses are
 * summed by day and category in the database. The one figure with no API total
 * is sales by hour, which is added up here from the day's own orders.
 */
export function SalesSection({
  token,
  today,
  now,
  settings,
  onSettings,
  money,
}: {
  token: string;
  /** Business date. */
  today: string;
  now: Date;
  settings: GraphSettings;
  onSettings: (next: GraphSettings) => void;
  money: (n: number) => string;
}) {
  const { span, compare } = settings;
  const from = spanStart(span, today);
  const label = PERIOD_LABEL[span];
  const byHour = span === 'daily';
  const otherDay = compare === 'before' ? addDays(today, -1) : compare === 'lastWeek' ? addDays(today, -7) : null;

  const daysQ = useSalesAnalytics(token, { from: historyStart(today), to: today, topLimit: TOP_LIMIT, compare: false });
  const windowQ = useSalesAnalytics(token, { from, to: today, topLimit: TOP_LIMIT, compare: false });
  const expensesQ = useExpensesByDay(token, historyStart(today));
  const todayQ = useDayOrders(token, byHour ? today : null, true);
  const otherQ = useDayOrders(token, byHour ? otherDay : null, false);
  const { exporting, exportReport } = useSalesExport(token, { from, to: today, topLimit: TOP_LIMIT, compare: compare !== 'none' });

  const days = daysQ.data?.daily ?? [];
  const expenses = expensesQ.data ?? [];
  const comparing = compare !== 'none';

  const points = byHour
    ? hourPoints(hourTotals(todayQ.data ?? []), otherQ.data ? hourTotals(otherQ.data) : null, now.getTime())
    : span === 'weekly'
      ? weekPoints(days, today, comparing)
      : monthPoints(days, today, comparing);
  const top = topPoint(points);

  const otherName = byHour ? (compare === 'lastWeek' ? `last ${dayLabel(otherDay!).slice(0, 3)}` : 'yesterday') : span === 'weekly' ? 'last week' : 'last month';
  const otherLabel = otherName.charAt(0).toUpperCase() + otherName.slice(1);
  // The server's own total for the period, never the sum of the bars.
  const total = windowQ.data?.totalSales ?? null;
  // A day half gone is measured against the same half of the other day.
  const otherSoFar = byHour ? salesUntil(otherQ.data ?? [], now.getTime() - (compare === 'lastWeek' ? 7 : 1) * 86_400_000) : beforeSoFar(points);
  const change = comparing && total !== null ? changeText(total, otherSoFar, byHour ? `${otherName} by this time` : `the same days of ${otherName}`) : null;

  const stats: GraphStat[] = [
    { label: byHour ? 'Busiest hour' : 'Best day', value: top ? top.title : '—', note: top ? money(top.value ?? 0) : undefined },
    { label: byHour ? 'Average an hour' : 'Average a day', value: points.length ? money(averageOf(points)) : '—' },
  ];
  if (byHour && otherDay) {
    // The dense day list reaches back to last month, so the day is always in it.
    const whole = days.find((d) => d.date === otherDay);
    stats.push({ label: `${otherLabel}, whole day`, value: whole ? money(whole.sales) : '—' });
  } else if (comparing) {
    stats.push({ label: `${otherLabel}, same days`, value: points.length ? money(otherSoFar) : '—' });
  } else {
    stats.push({ label: 'Number of sales', value: windowQ.data ? windowQ.data.totalTransactions.toLocaleString() : '—' });
  }

  const graphQs = byHour ? [windowQ, todayQ, ...(otherDay ? [otherQ] : [])] : [windowQ, daysQ];
  const failed = graphQs.some((q) => q.isError && !q.data);
  const loading = graphQs.some((q) => q.isPending);

  return (
    <>
      <SalesGraphPanel
        title={byHour ? 'Sales today' : `Sales ${label.toLowerCase()}`}
        total={total === null ? null : money(total)}
        change={loading || failed ? null : change}
        stats={loading || failed ? [] : stats}
        points={points}
        names={{ value: label, top: byHour ? 'Busiest hour' : 'Best day', before: comparing ? otherLabel : null }}
        settings={settings}
        onSettings={onSettings}
        money={money}
        loading={loading}
        failed={failed}
        retrying={graphQs.some((q) => q.isFetching)}
        onRetry={() => graphQs.forEach((q) => void q.refetch())}
        aside={
          <DropdownMenu>
            <DropdownMenuTrigger
              disabled={!!exporting}
              aria-label="Export sales report"
              className="grid size-9 place-items-center rounded-lg bg-white text-[#11211f] hover:bg-[#e4f1ef] focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b5d5a] focus-visible:outline-none disabled:opacity-60 max-md:size-11"
            >
              {exporting ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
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
        }
      />

      {!(daysQ.isError && !daysQ.data) && (
        <div className="grid gap-4 lg:grid-cols-2">
          <MonthCalendar days={days} today={today} money={money} loading={daysQ.isPending} />
          <SalesAndExpenses
            days={days}
            expenses={expenses}
            today={today}
            money={money}
            loading={daysQ.isPending || expensesQ.isPending}
            failed={expensesQ.isError && !expensesQ.data}
            retrying={expensesQ.isFetching}
            onRetry={() => expensesQ.refetch()}
          />
        </div>
      )}

      {!(windowQ.isError && !windowQ.data) && (
        <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
          <PaymentSquares methods={windowQ.data?.paymentMethods ?? []} note={label} money={money} loading={windowQ.isPending} />
          <ExpenseHalfRing
            groups={expenseGroups(expenses, from)}
            sales={total ?? 0}
            note={label}
            money={money}
            loading={windowQ.isPending || expensesQ.isPending}
            failed={expensesQ.isError && !expensesQ.data}
            retrying={expensesQ.isFetching}
            onRetry={() => expensesQ.refetch()}
          />
          <BestSellers products={windowQ.data?.topProducts ?? []} note={label} money={money} loading={windowQ.isPending} className="lg:max-xl:col-span-2" />
        </div>
      )}

      <LowStock token={token} />
    </>
  );
}
