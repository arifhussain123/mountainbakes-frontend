'use client';

import { useMemo, useRef, useState } from 'react';
import { createColumnHelper } from '@tanstack/react-table';
import { toast } from 'sonner';
import { Boxes, FileSpreadsheet, FileText, Loader2, PackageCheck, PackagePlus, SlidersHorizontal, Tag, type LucideIcon } from 'lucide-react';
import type { StoreReportColumn, StoreReportType } from '@mb/shared';
import { STORE_REPORTS, STORE_REPORT_TYPES } from '@mb/shared';
import { DataTable } from '@/components/shared/DataTable';
import { EmptyState } from '@/components/shared/EmptyState';
import { Button } from '@/components/ui/button';
import { downloadStoreReport, useStoreDashboard, useStoreItems, useStoreReport, useStoreStock } from '@/lib/store';
import { cn } from '@/lib/utils';
import {
  Card, DateRange, ErrorBlock, FilterSelect, StorePage, errorMessage, fd, num, presetRange, rate, rs, titleCase, useStoreSession, type RangePreset,
} from './parts';

/**
 * Store Reports (spec §14). Ten reports over one table: the columns come from
 * STORE_REPORTS, which the API's Excel export reads too, so the screen and
 * the file always agree.
 */

/** The five asked for most; the list below has every report. */
const CARDS: Array<{ type: StoreReportType; title: string; sub: string; icon: LucideIcon }> = [
  { type: 'stock_valuation', title: 'Stock value', sub: 'What is in the store and its worth', icon: Boxes },
  { type: 'daily_receiving', title: 'Received stock', sub: 'By date, item and supplier', icon: PackagePlus },
  { type: 'stock_issuance', title: 'Issued stock', sub: 'What Production took', icon: PackageCheck },
  { type: 'stock_adjustment', title: 'Corrections', sub: 'Count differences and damage', icon: SlidersHorizontal },
  { type: 'purchase_price_history', title: 'Price changes', sub: 'Old and new prices', icon: Tag },
];

type Row = Record<string, unknown>;
const col = createColumnHelper<Row>();
const LAST_TYPE_KEY = 'mb.store.reports.type';

const isNumeric = (c: StoreReportColumn) => c.kind === 'qty' || c.kind === 'money' || c.kind === 'rate';

function readLastType(): StoreReportType {
  try {
    const v = typeof window !== 'undefined' ? window.localStorage.getItem(LAST_TYPE_KEY) : null;
    if (v && (STORE_REPORT_TYPES as readonly string[]).includes(v)) return v as StoreReportType;
  } catch {
    // Storage blocked (private mode): fall back to the first report.
  }
  return STORE_REPORT_TYPES[0];
}

function format(c: StoreReportColumn, v: unknown): string {
  if (v === null || v === undefined || v === '') return '—';
  switch (c.kind) {
    case 'date': return fd(String(v));
    case 'money': return rs(Number(v));
    case 'rate': return rate(Number(v));
    case 'qty': return num(Number(v));
    default: return String(v);
  }
}

export function StoreReportsPage() {
  const session = useStoreSession();
  const { token, today } = session;

  const [type, setType] = useState<StoreReportType>(readLastType);
  const [preset, setPreset] = useState<RangePreset>('month');
  const [custom, setCustom] = useState<{ from: string; to: string }>({ from: '', to: '' });
  const [itemId, setItemId] = useState('');
  const [exporting, setExporting] = useState<StoreReportType | null>(null);
  const table = useRef<HTMLDivElement>(null);

  const def = STORE_REPORTS[type];
  const range = preset === 'custom' ? custom : presetRange(preset, today) ?? { from: '', to: '' };
  // An undated report ("as of now") still sends a range; the API ignores it.
  const from = def.dated ? range.from : today;
  const to = def.dated ? range.to : today;

  const itemsQ = useStoreItems(token, true);
  const reportQ = useStoreReport(token, type, from, to, itemId || null);
  const rows = useMemo(() => reportQ.data?.rows ?? [], [reportQ.data]);
  const itemName = itemId ? (itemsQ.data ?? []).find((i) => i.id === itemId)?.name : null;

  const pickType = (v: string) => {
    const t = v as StoreReportType;
    setType(t);
    try { window.localStorage.setItem(LAST_TYPE_KEY, t); } catch { /* storage blocked: not remembered */ }
  };

  const columns = useMemo(() => {
    const titleKey = def.columns.find((c) => !c.kind || c.kind === 'text')?.key;
    return def.columns.map((c) => {
      const numeric = isNumeric(c);
      return col.accessor((r) => (numeric ? Number(r[c.key] ?? 0) : String(r[c.key] ?? '')), {
        id: c.key,
        header: c.header,
        sortingFn: numeric || c.kind === 'date' ? 'basic' : 'text',
        meta: {
          align: numeric || c.kind === 'date' ? 'center' : undefined,
          mobile: c.key === titleKey ? 'title' : c.kind === 'money' ? 'figure' : undefined,
        },
        cell: (x) => {
          const text = format(c, x.row.original[c.key]);
          if (numeric) return <span className={cn(c.kind === 'money' && 'font-semibold', 'whitespace-nowrap tabular-nums')}>{text}</span>;
          if (c.kind === 'date') return <span className="whitespace-nowrap tabular-nums">{text}</span>;
          return <span className={c.key === titleKey ? 'font-semibold' : undefined}>{text}</span>;
        },
      });
    });
  }, [def]);

  const totals = useMemo(() => def.columns
    .filter((c) => c.kind === 'money')
    .map((c) => ({ key: c.key, header: c.header, sum: rows.reduce((a, r) => a + (Number(r[c.key]) || 0), 0) })), [def, rows]);

  const exportXlsx = async (t: StoreReportType) => {
    const dated = STORE_REPORTS[t].dated;
    const [a, b] = dated ? [range.from, range.to] : [today, today];
    if (!a || !b) return;
    setExporting(t);
    try {
      await downloadStoreReport(token, t, a, b, itemId || null);
    } catch (e) {
      toast.error(errorMessage(e, 'Could not export this report. Try again.'));
    } finally {
      setExporting(null);
    }
  };

  const rangeText = def.dated
    ? (from && to ? (from === to ? fd(from) : `${fd(from)} – ${fd(to)}`) : '')
    : `as of now${today ? ` (${fd(today)})` : ''}`;

  return (
    <StorePage session={session} subtitle="Store reports. Every report exports to Excel with the same columns." needs="reports">
      <DateRange
        today={today}
        from={range.from}
        to={range.to}
        preset={preset}
        onChange={(n) => { setPreset(n.preset); if (n.preset === 'custom') setCustom({ from: n.from, to: n.to }); }}
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {CARDS.map((x) => (
          <Card key={x.type} className="p-4">
            <div className="flex items-center gap-3">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-[#fcebbf] text-[#7c0a20]"><x.icon aria-hidden className="size-5" /></span>
              <div className="min-w-0"><b className="block text-base">{x.title}</b><span className="text-sm text-muted-foreground">{x.sub}</span></div>
            </div>
            <div className="mt-4 flex gap-2.5">
              <Button size="sm" aria-label={`Open ${x.title}`} onClick={() => { pickType(x.type); table.current?.scrollIntoView({ behavior: 'smooth' }); }}>Open</Button>
              <Button size="sm" variant="outline" aria-label={`Download ${x.title} as Excel`} disabled={!!exporting} onClick={() => void exportXlsx(x.type)}>
                {exporting === x.type ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <FileSpreadsheet className="mr-1.5 h-4 w-4" />}Excel
              </Button>
            </div>
          </Card>
        ))}
      </div>
      <Summary token={token} from={range.from} to={range.to} today={today} />

      <div ref={table} className="flex scroll-mt-4 flex-wrap items-center gap-2">
        <FilterSelect label="Report" value={type} onChange={pickType} className="max-w-full font-semibold">
          {STORE_REPORT_TYPES.map((t) => <option key={t} value={t}>{STORE_REPORTS[t].label}</option>)}
        </FilterSelect>
        <FilterSelect label="Item" value={itemId} onChange={setItemId} className="max-w-[220px]">
          <option value="">All items</option>
          {(itemsQ.data ?? []).map((i) => <option key={i.id} value={i.id}>{i.name} · {i.itemNo}{i.status === 'active' ? '' : ' (inactive)'}</option>)}
        </FilterSelect>
        <Button variant="outline" className="sm:ml-auto" onClick={() => void exportXlsx(type)} disabled={!!exporting || !from || !to}>
          {exporting ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <FileSpreadsheet className="mr-1.5 h-4 w-4" />}
          {exporting ? 'Exporting…' : 'Export to Excel'}
        </Button>
      </div>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <h2 className="text-base font-bold">{def.label}</h2>
        <span className="text-sm text-muted-foreground">
          {rangeText}{itemName ? ` · ${itemName}` : ''}{reportQ.data ? ` · ${rows.length} row${rows.length === 1 ? '' : 's'}` : ''}
        </span>
      </div>

      {reportQ.isError ? (
        <ErrorBlock error={reportQ.error} onRetry={() => void reportQ.refetch()} />
      ) : (
        <>
          {totals.length > 0 && rows.length > 0 && (
            <div className="flex flex-wrap gap-x-5 gap-y-1.5 rounded-2xl border border-border bg-card px-4 py-3 text-[13.5px] text-muted-foreground">
              {totals.map((t) => (
                <span key={t.key}>{t.header} <b className="ml-1 text-[15px] tabular-nums text-foreground">{rs(t.sum)}</b></span>
              ))}
            </div>
          )}
          <DataTable
            key={type}
            columns={columns}
            data={rows}
            loading={reportQ.isLoading || (!from && !reportQ.isError)}
            sortable
            toolbar={false}
            stickyFirstColumn
            columnChooser
            pageSize={50}
            dense={def.columns.length > 10}
            empty={<EmptyState icon={FileText} title="No rows in this range." description={def.dated ? 'Pick a wider range or another item.' : 'Nothing is in store for this filter.'} />}
          />
        </>
      )}
    </StorePage>
  );
}

/** Where the money is: stock value by category, and what Production used most. */
function Summary({ token, from, to, today }: { token: string; from: string; to: string; today: string }) {
  const stock = useStoreStock(token, today, today).data?.rows;
  const used = useStoreDashboard(token, from, to, 'month').data?.consumption;
  const cats = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of stock ?? []) m.set(r.category, (m.get(r.category) ?? 0) + Number(r.stockValue || 0));
    return [...m].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  }, [stock]);
  const top = [...(used ?? [])].sort((a, b) => b.value - a.value).slice(0, 5);
  const bars = ['bg-[#c8102e]', 'bg-[#f8b92b]', 'bg-[#7c0a20]'];
  return (
    <div className="grid items-start gap-5 min-[900px]:grid-cols-2">
      <Card className="p-5">
        <h2 className="text-xl font-bold">Stock value by category</h2>
        <p className="text-[15px] text-muted-foreground">Now, total {rs(cats.reduce((a, [, v]) => a + v, 0))}</p>
        <ul className="mt-4 flex flex-col gap-3.5">
          {cats.map(([k, v], i) => (
            <li key={k} className="grid grid-cols-[90px_minmax(0,1fr)_110px] items-center gap-3 text-[15px] font-bold">
              <span className="truncate">{k}</span>
              <span aria-hidden className="h-4 overflow-hidden rounded-md bg-[#fbe7db] dark:bg-white/10"><i className={cn('block h-full rounded-md', bars[i % 3])} style={{ width: `${(v / cats[0]![1]) * 100}%` }} /></span>
              <span className="text-right tabular-nums">{rs(v)}</span>
            </li>
          ))}
        </ul>
        {stock && !cats.length && <p className="text-[15px] text-muted-foreground">Nothing is in store.</p>}
      </Card>
      <Card className="p-5">
        <h2 className="text-xl font-bold">Most used</h2>
        <p className="text-[15px] text-muted-foreground">Value issued to Production in these dates</p>
        <ol className="mt-3 divide-y divide-border border-t border-border">
          {top.map((x, i) => (
            <li key={x.id} className="flex items-center gap-3 py-2.5 text-[15px] font-bold">
              <span className="flex size-7 items-center justify-center rounded-lg bg-[#fcebbf] text-sm text-[#7c0a20]">{i + 1}</span>
              <span className="min-w-0 flex-1 truncate">{titleCase(x.name)}</span>
              <span className="tabular-nums">{rs(x.value)}</span>
            </li>
          ))}
        </ol>
        {used && !top.length && <p className="pt-3 text-[15px] text-muted-foreground">Nothing was issued in these dates.</p>}
      </Card>
    </div>
  );
}
