'use client';

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis } from 'recharts';
import { useAuth } from '@/hooks/useAuth';
import { useSettings } from '@/hooks/useSettings';
import { useBranchStockHistory } from '@/lib/queries';
import { Skeleton } from '@/components/ui/skeleton';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { RANGES, formatDay, otherQty } from '@/components/dashboard/BranchStockHistoryCard';
import { cn } from '@/lib/utils';

/**
 * The branch's recent days beside the stock table (wide screens only; below
 * that the page shows the full BranchStockHistoryCard). Same query, same rows.
 */
export function BranchStockHistoryPanel({ days, onDaysChange, branchId }: {
  days: number;
  onDaysChange: (days: number) => void;
  branchId: string;
}) {
  const { token } = useAuth();
  const { settings } = useSettings();
  const cur = settings?.currencySymbol || 'Rs.';
  const { data, isPending } = useBranchStockHistory(token ?? '', { branchId, days });
  const rows = data?.rows ?? [];
  const chart = [...rows].sort((a, b) => a.date.localeCompare(b.date)).map((r) => ({ day: formatDay(r.date), New: r.newQty, Sold: r.soldQty }));

  return (
    <section className="rounded-lg border bg-card p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[15px] font-bold">Stock history</h2>
        <Select items={RANGES} value={String(days)} onValueChange={(v) => v && onDaysChange(Number(v))}>
          <SelectTrigger aria-label="Days shown" className="h-8 w-32"><SelectValue /></SelectTrigger>
          <SelectContent>
            {RANGES.map((r) => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      {isPending ? (
        <Skeleton className="mt-3 h-72 w-full" />
      ) : rows.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">No stock history yet.</p>
      ) : (
        <>
          <div className="mt-3 h-36">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chart} margin={{ top: 4, right: 0, bottom: 0, left: 0 }} barGap={2}>
                <CartesianGrid vertical={false} stroke="var(--border)" />
                <XAxis dataKey="day" tickFormatter={(d: string) => d.slice(4, 6)} tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }} tickLine={false} axisLine={false} />
                <Tooltip cursor={{ fill: 'var(--muted)' }} contentStyle={{ backgroundColor: 'var(--card)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12 }} />
                <Bar dataKey="New" fill="var(--chart-1)" radius={[3, 3, 0, 0]} isAnimationActive={false} />
                <Bar dataKey="Sold" fill="var(--chart-2)" radius={[3, 3, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-1 flex gap-4 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-[2px] bg-chart-1" />New</span>
            <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-[2px] bg-chart-2" />Sold</span>
          </div>
          <ul className="mt-3 max-h-[460px] divide-y overflow-y-auto border-t">
            {rows.map((r) => (
              <li key={r.date} className="flex items-start justify-between gap-3 py-2.5 text-[13px]">
                <div>
                  <p className="font-semibold">{formatDay(r.date)}</p>
                  <p className="text-xs tabular-nums text-muted-foreground">
                    +{r.newQty.toLocaleString()} new · −{r.soldQty.toLocaleString()} sold
                    {otherQty(r) !== 0 && <> · {otherQty(r) > 0 ? '+' : '−'}{Math.abs(otherQty(r)).toLocaleString()} ret/adj</>}
                  </p>
                </div>
                <div className="text-right tabular-nums">
                  <p className={cn('font-bold', r.balanceQty < 0 && 'text-destructive')}>{r.balanceQty.toLocaleString()}</p>
                  <p className="whitespace-nowrap text-xs text-muted-foreground">{cur} {Math.round(r.balanceAmount).toLocaleString()}</p>
                </div>
              </li>
            ))}
          </ul>
          <p className="border-t pt-2 text-xs text-muted-foreground">
            Value at current prices, not the till total.
            {data?.capped && ` Showing from ${data.from} onwards.`}
          </p>
        </>
      )}
    </section>
  );
}
