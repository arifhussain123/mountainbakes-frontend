'use client';

import Link from 'next/link';
import { BookOpen, PackagePlus, Printer, ShoppingCart, SlidersHorizontal } from 'lucide-react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { StorePlanItem, StoreStockRow } from '@mb/shared';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { useStoreItemHistory, useStoreItemLedger } from '@/lib/store';
import { cn } from '@/lib/utils';
import { ROUTES } from '@/utils/routes';
import { ErrorBlock, Pill, daysText, fd, heroBg, linkBtn, num, qty, rate, rs, stockTone, titleCase } from './parts';
import { balancePoints } from './stock-model';

/**
 * One item, opened from the Stock table: how long it lasts, its batches, what
 * happened to it in the date range the page shows, and its balance over that
 * range. A wide screen shows it beside the table, a smaller one as a sheet. The
 * figures are the table row's own, so the two can never disagree.
 */
interface PanelProps {
  row: StoreStockRow;
  /** Missing for an inactive item. */
  plan: StorePlanItem | undefined;
  token: string;
  from: string;
  to: string;
  canAdjust: boolean;
  canOrder: boolean;
  canReceive: boolean;
  onAdjust: (id: string) => void;
  onPrint: (row: StoreStockRow) => void;
}

export function StoreItemPanel({ row, onClose, ...rest }: Omit<PanelProps, 'row'> & { row: StoreStockRow | null; onClose: () => void }) {
  return (
    <Sheet open={!!row} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="gap-0 overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-[430px] [&>button]:text-white">
        {row && (
          <>
            <SheetHeader className="sr-only"><SheetTitle>{titleCase(row.name)}</SheetTitle><SheetDescription>Stock details</SheetDescription></SheetHeader>
            <StoreItemDetail row={row} {...rest} />
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

export function StoreItemDetail({ row, plan, token, from, to, canAdjust, canOrder, canReceive, onAdjust, onPrint }: PanelProps) {
  const u = row.baseUnit;
  const tone = stockTone(row.status, row.availableQty, row.minStock);
  const info: Array<[string, React.ReactNode]> = [
    ['Item ID', <span key="id" className="font-mono text-xs">{row.itemNo}</span>],
    ['Category', row.category],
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
      <div className={cn('px-5 py-5 pr-14', heroBg)}>
        <h2 className="text-xl font-bold leading-tight">{titleCase(row.name)}</h2>
        <p className="text-sm text-white/90">{row.itemCode}, {row.category}</p>
        <p className="mt-3 text-[34px] font-extrabold leading-tight tabular-nums">{qty(row.availableQty, u)}</p>
        <p className="text-[15px] text-white/90">in store, worth {rs(row.stockValue)}</p>
      </div>
      <div className="px-5 pt-3">
        {plan && (
          <dl className="divide-y divide-border text-[15px]">
            {([
              ['Will last', daysText(plan)],
              ['Used each day', plan.dailyUse ? qty(plan.dailyUse, u) : 'Not used lately'],
              ['Supplier', plan.supplierName ?? 'Not received yet'],
              [`Price of one ${plan.packageName}`, plan.price === null ? 'No price yet' : `${rs(plan.price)} for ${qty(plan.packageQty, u)}`],
              ...(plan.onOrderQty > 0 ? [['On order', qty(plan.onOrderQty, u)]] : []),
            ] as Array<[string, string]>).map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 py-2.5"><dt className="text-muted-foreground">{k}</dt><dd className="text-right font-bold">{v}</dd></div>
            ))}
          </dl>
        )}
        <Batches token={token} id={row.id} unit={u} />
        <div className="flex flex-wrap gap-2.5 py-4">
          {canOrder && plan && <Link href={`${ROUTES.STORE_REORDER}?item=${row.id}`} className={linkBtn()}><ShoppingCart className="mr-1.5 size-4" />Order</Link>}
          {canReceive && plan && <Link href={`${ROUTES.STORE_RECEIVING}?item=${row.id}`} className={linkBtn('outline')}><PackagePlus className="mr-1.5 size-4" />Receive</Link>}
          {canAdjust && <Button variant="outline" onClick={() => onAdjust(row.id)}><SlidersHorizontal className="mr-1.5 size-4" />Adjust</Button>}
          <Link href={`${ROUTES.STORE_LEDGER}?item=${row.id}`} className={linkBtn('outline')}><BookOpen className="mr-1.5 size-4" />Ledger</Link>
          <Button variant="outline" onClick={() => onPrint(row)}><Printer className="mr-1.5 size-4" />Print</Button>
        </div>
      </div>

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

/** What is left of each batch, in the order the system issues them. */
function Batches({ token, id, unit }: { token: string; id: string; unit: string }) {
  const q = useStoreItemHistory(token, id);
  const rows = (q.data?.batches ?? []).filter((b) => b.remainingQty > 0)
    .sort((a, b) => a.receivedAt.localeCompare(b.receivedAt) || a.batchNo.localeCompare(b.batchNo));
  if (q.isLoading) return <Skeleton className="mt-3 h-20" />;
  if (!rows.length) return null;
  return (
    <div className="pt-3">
      <h3 className="text-[15px] font-bold">Batches, use the first one first</h3>
      <ul className="divide-y divide-border text-[15px]">
        {rows.slice(0, 6).map((b) => (
          <li key={b.id} className="flex justify-between gap-3 py-2">
            <span>{b.batchNo}</span>
            <span className="tabular-nums">{qty(b.remainingQty, unit)}</span>
            <span className="text-muted-foreground">{b.expiryDate ? `Expires ${fd(b.expiryDate)}` : 'No expiry date'}</span>
          </li>
        ))}
      </ul>
      {rows.length > 6 && <p className="text-sm text-muted-foreground">{rows.length - 6} more in the ledger.</p>}
    </div>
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
