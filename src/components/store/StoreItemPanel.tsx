'use client';

import Link from 'next/link';
import { BookOpen, Printer, SlidersHorizontal } from 'lucide-react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { StoreStockRow } from '@mb/shared';
import { Button, buttonVariants } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { useStoreItemLedger } from '@/lib/store';
import { cn } from '@/lib/utils';
import { ROUTES } from '@/utils/routes';
import { ErrorBlock, Pill, fd, num, qty, rate, rs, stockTone, titleCase } from './parts';
import { balancePoints } from './stock-model';

/**
 * One item, opened from the Store Stock table: what it is, what happened to it
 * in the date range the page shows, and its balance over that range. The
 * figures are the table row's own, so the two can never disagree.
 */
export function StoreItemPanel({ row, token, from, to, canAdjust, onAdjust, onPrint, onClose }: {
  row: StoreStockRow | null;
  token: string;
  from: string;
  to: string;
  canAdjust: boolean;
  onAdjust: (id: string) => void;
  onPrint: (row: StoreStockRow) => void;
  onClose: () => void;
}) {
  return (
    <Sheet open={!!row} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="gap-0 overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-[430px]">
        {row && (
          <Body row={row} token={token} from={from} to={to} canAdjust={canAdjust} onAdjust={onAdjust} onPrint={onPrint} />
        )}
      </SheetContent>
    </Sheet>
  );
}

function Body({ row, token, from, to, canAdjust, onAdjust, onPrint }: {
  row: StoreStockRow;
  token: string;
  from: string;
  to: string;
  canAdjust: boolean;
  onAdjust: (id: string) => void;
  onPrint: (row: StoreStockRow) => void;
}) {
  const u = row.baseUnit;
  const tone = stockTone(row.status, row.availableQty, row.minStock);
  const info: Array<[string, React.ReactNode]> = [
    ['Item ID', <span key="id" className="font-mono text-xs">{row.itemNo}</span>],
    ['Category', row.category],
    ['Available', <b key="a">{qty(row.availableQty, u)}</b>],
    ['Committed', qty(row.committed, u)],
    ['Free now', qty(row.availableQty - row.committed, u)],
    ['Low-stock level', qty(row.minStock, u)],
    ['Unit price now', row.unitPrice != null ? rate(row.unitPrice, u) : 'No price'],
    ['Stock value', rs(row.stockValue)],
    ['Batches', num(row.activeBatches)],
    ['Last received', fd(row.lastReceived)],
    ['Status', <Pill key="s" tone={tone.tone}>{tone.label}</Pill>],
  ];
  const figures: Array<[string, number]> = [
    ['Opening', row.opening], ['Received', row.received], ['Issued', row.issued],
    ['Returned', row.returned], ['Adjusted', row.adjusted], ['Available', row.closing],
  ];
  return (
    <>
      <SheetHeader className="gap-3 p-5 pr-14">
        <SheetTitle className="text-2xl font-bold leading-tight">{titleCase(row.name)}</SheetTitle>
        <SheetDescription className="sr-only">Stock details for {row.name}</SheetDescription>
        <div className="flex flex-wrap gap-2">
          {canAdjust && (
            <Button size="sm" onClick={() => onAdjust(row.id)}><SlidersHorizontal className="mr-1.5 h-3.5 w-3.5" />Adjust</Button>
          )}
          <Link href={`${ROUTES.STORE_LEDGER}?item=${row.id}`} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
            <BookOpen className="mr-1.5 h-3.5 w-3.5" />Ledger
          </Link>
          <Button size="sm" variant="outline" onClick={() => onPrint(row)}><Printer className="mr-1.5 h-3.5 w-3.5" />Print</Button>
        </div>
      </SheetHeader>

      <Section title="Item info">
        <dl className="grid grid-cols-[130px_minmax(0,1fr)] gap-y-2 text-[13px]">
          {info.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="min-w-0 tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
      </Section>

      <Section title="Stock this period" right={from === to ? fd(from) : `${fd(from)} – ${fd(to)}`}>
        <div className="grid grid-cols-3 gap-2">
          {figures.map(([k, v]) => (
            <div key={k} className="min-w-0 rounded-xl bg-muted/60 px-3 py-2.5">
              <div className={cn('truncate text-lg font-bold tabular-nums', !v && 'text-muted-foreground')}>{num(v)}</div>
              <div className="text-xs text-muted-foreground">{k}</div>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Balance over time" right={u}>
        <BalanceChart token={token} row={row} from={from} to={to} />
      </Section>
    </>
  );
}

function Section({ title, right, children }: { title: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="border-t px-5 py-4">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h3 className="text-[15px] font-bold">{title}</h3>
        {right ? <span className="text-xs text-muted-foreground">{right}</span> : null}
      </div>
      {children}
    </section>
  );
}

const day = (t: number) => fd(new Date(t).toISOString());

function BalanceChart({ token, row, from, to }: { token: string; row: StoreStockRow; from: string; to: string }) {
  const q = useStoreItemLedger(token, row.id, from, to);
  if (q.isError) return <ErrorBlock error={q.error} onRetry={() => void q.refetch()} />;
  if (!q.data) return <Skeleton className="h-44 w-full" />;
  const points = balancePoints(q.data, from, to);
  if (points.length < 2) {
    return <p className="text-[13px] text-muted-foreground">Pick a range longer than one day to see the balance change.</p>;
  }
  return (
    <div className="h-44">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis
            dataKey="t" type="number" scale="time" domain={['dataMin', 'dataMax']} tickCount={4}
            tickFormatter={(t: number) => day(t).slice(0, 6)}
            tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }} tickLine={false} axisLine={false}
          />
          <YAxis width={44} domain={[0, 'auto']} tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }} tickLine={false} axisLine={false} />
          <Tooltip
            contentStyle={{ backgroundColor: 'var(--card)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12 }}
            labelFormatter={(t) => day(Number(t))}
            formatter={(v) => [qty(Number(v), row.baseUnit), 'Balance']}
          />
          <Line type="stepAfter" dataKey="balance" stroke="var(--chart-1)" strokeWidth={2} dot={false} activeDot={{ r: 4 }} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
