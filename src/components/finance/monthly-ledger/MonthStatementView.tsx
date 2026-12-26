'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { ArrowDownWideNarrow, ArrowLeft, ArrowUpNarrowWide, Download, Loader2, Printer, Receipt, Wallet } from 'lucide-react';
import { financeMonthLabel, type FinanceMonthStatement, type FinanceMonthStatementType } from '@mb/shared';
import { useAuth } from '@/hooks/useAuth';
import { useDocumentPrint } from '@/hooks/useDocumentPrint';
import { useFinanceMonthStatement } from '@/lib/finance';
import { printFinanceStatement } from '@/lib/print';
import { apiCall } from '@/utils/api';
import { saveBlob } from '@/utils/saveBlob';
import { formatDate } from '@/utils/date';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { EmptyState } from '@/components/shared/EmptyState';
import { PrintPortal } from '@/components/shared/PrintPortal';
import { PopPrintButton } from '@/components/print/PopPrintButton';
import { Money, useMoney } from '../finance-ui';

/**
 * Income Details (RV) or Expense Details (PV) for one month — two independent
 * statements, each exactly three columns: Date | RV/PV detail | Amount.
 *
 * The rows and the total are the API's (`/api/finance/monthly-ledger/entries`),
 * the same vouchers the month's Total Income / Total Expense card sums; this
 * screen only sorts them by date and lays them out. Print A4 and Print POS
 * print ONLY this statement; Export Excel downloads the API's .xlsx.
 */
export function MonthStatementView({
  month,
  type,
  onBack,
}: {
  month: string;
  type: FinanceMonthStatementType;
  onBack: () => void;
}) {
  const { token } = useAuth();
  const money = useMoney();
  const [sort, setSort] = useState<'asc' | 'desc'>('asc');
  const [exporting, setExporting] = useState(false);
  const { printing, print } = useDocumentPrint();
  const q = useFinanceMonthStatement(month, type, sort);
  const st = q.data;

  const isIncome = type === 'income';
  const label = financeMonthLabel(month);
  const [monthName, year] = label.split(' ');
  const detailHeader = isIncome ? 'RV / Income Detail' : 'PV / Expense Detail';
  const title = isIncome ? 'Income Details' : 'Expense Details';
  const totalLabel = isIncome ? 'Total Income' : 'Total Expense';

  async function exportExcel() {
    setExporting(true);
    try {
      const blob = await apiCall<Blob>(`/api/finance/monthly-ledger/entries/export?month=${month}&type=${type}`, {}, token);
      saveBlob(blob, `Mountain_Bakes_${isIncome ? 'Income' : 'Expense'}_${monthName}_${year}.xlsx`);
      toast.success('Excel exported');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Export failed');
    } finally {
      setExporting(false);
    }
  }

  const now = new Date();
  const printDate = now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  const printTime = now.toLocaleTimeString('en-PK', { hour: '2-digit', minute: '2-digit' });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" className="h-9" onClick={onBack}>
          <ArrowLeft className="mr-1 h-4 w-4" /> Back to Monthly Ledger
        </Button>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button variant="outline" size="sm" className="h-9" disabled={!st} onClick={() => print()}>
            <Printer className="mr-1 h-4 w-4" /> Print A4
          </Button>
          <PopPrintButton
            label="Print POS"
            size="sm"
            variant="outline"
            className="h-9"
            disabled={!st}
            print={(hooks) => printFinanceStatement({
              type,
              monthText: monthName ?? '',
              yearText: year ?? '',
              printDateText: printDate,
              printTimeText: printTime,
              currencySymbol: money.symbol,
              lines: (st?.entries ?? []).map((e) => ({
                dateText: formatDate(e.date), voucherNo: e.voucherNo, detail: e.detail, amount: e.amount,
              })),
              total: st?.total ?? 0,
            }, { paper: hooks.paper, onJobUpdate: hooks.onJobUpdate })}
          />
          <Button variant="outline" size="sm" className="h-9" disabled={exporting || !st} onClick={() => void exportExcel()}>
            {exporting ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Download className="mr-1 h-4 w-4" />}
            Export Excel
          </Button>
        </div>
      </div>

      <div className="rounded-xl border bg-card">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b p-4">
          <div className="flex items-center gap-3">
            <span className={cn(
              'flex h-10 w-10 items-center justify-center rounded-lg',
              isIncome ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400'
                : 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-400',
            )}>
              {isIncome ? <Wallet className="h-5 w-5" /> : <Receipt className="h-5 w-5" />}
            </span>
            <div>
              <h2 className="text-2xl leading-8 font-semibold tracking-[-0.02em]">{title} — {label}</h2>
              <p className="text-xs text-muted-foreground">
                {isIncome ? 'Receipt Vouchers (RV): money received' : 'Payment Vouchers (PV): money paid out'} in {label}.
              </p>
            </div>
          </div>
          <div className="text-right">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">{totalLabel}</p>
            {q.isLoading ? <Skeleton className="mt-1 h-7 w-32" /> : (
              <Money value={st?.total ?? 0} className={cn('text-xl font-bold', isIncome ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400')} />
            )}
          </div>
        </div>

        {q.isError ? (
          <p className="p-8 text-center text-sm text-muted-foreground">The statement could not be loaded.</p>
        ) : q.isLoading ? (
          <div className="space-y-2 p-4">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-8 w-full" />)}</div>
        ) : (st?.entries.length ?? 0) === 0 ? (
          <EmptyState
            icon={isIncome ? Wallet : Receipt}
            title={`No ${isIncome ? 'income' : 'expense'} vouchers in ${label}`}
            description="Vouchers appear here once they are posted to the ledger."
          />
        ) : (
          <>
            {/* Tablet and desktop: the three columns. */}
            <div className="hidden overflow-x-auto sm:block">
              <Table>
                <TableHeader>
                  <TableRow data-table-head>
                    <TableHead className="w-36">
                      <button type="button" className="inline-flex items-center gap-1 font-semibold"
                        onClick={() => setSort(sort === 'asc' ? 'desc' : 'asc')} title="Sort by date">
                        Date {sort === 'asc' ? <ArrowUpNarrowWide className="h-3.5 w-3.5" /> : <ArrowDownWideNarrow className="h-3.5 w-3.5" />}
                      </button>
                    </TableHead>
                    <TableHead>{detailHeader}</TableHead>
                    <TableHead className="w-44 text-right">Amount</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {st!.entries.map((e) => (
                    <TableRow key={e.id}>
                      <TableCell className="whitespace-nowrap text-sm">{formatDate(e.date)}</TableCell>
                      <TableCell className="text-sm">
                        <span className="mr-2 font-mono text-xs font-semibold">{e.voucherNo}</span>
                        {e.detail}
                      </TableCell>
                      <TableCell className="text-right"><Money value={e.amount} /></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
                <TableFooter>
                  <TableRow>
                    <TableCell colSpan={2} className="font-semibold">{totalLabel} ({st!.entries.length} vouchers)</TableCell>
                    <TableCell className="text-right"><Money value={st!.total} className="font-bold" /></TableCell>
                  </TableRow>
                </TableFooter>
              </Table>
            </div>

            {/* Phone: one card per voucher. */}
            <div className="space-y-2 p-3 sm:hidden">
              <div className="flex justify-end">
                <Button variant="ghost" size="sm" onClick={() => setSort(sort === 'asc' ? 'desc' : 'asc')}>
                  Date {sort === 'asc' ? 'oldest first' : 'newest first'}
                </Button>
              </div>
              {st!.entries.map((e) => (
                <div key={e.id} className="rounded-lg border p-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-sm font-medium">{formatDate(e.date)}</span>
                    <Money value={e.amount} className="font-semibold" />
                  </div>
                  <p className="mt-1 text-xs"><span className="font-mono font-semibold">{e.voucherNo}</span> {e.detail}</p>
                </div>
              ))}
              <div className="flex items-baseline justify-between rounded-lg bg-muted p-3 font-semibold">
                <span>{totalLabel}</span>
                <Money value={st!.total} />
              </div>
            </div>
          </>
        )}
      </div>

      <PrintPortal active={printing}>
        {st && (
          <StatementA4
            statement={st}
            monthName={monthName ?? ''}
            year={year ?? ''}
            printedAt={`${printDate}, ${printTime}`}
            format={(v) => money.format(v)}
          />
        )}
      </PrintPortal>
    </div>
  );
}

/** The A4 portrait statement — only this is printed, never the page around it. */
function StatementA4({
  statement,
  monthName,
  year,
  printedAt,
  format,
}: {
  statement: FinanceMonthStatement;
  monthName: string;
  year: string;
  printedAt: string;
  format: (v: number) => string;
}) {
  const isIncome = statement.type === 'income';
  const cell = { border: '1px solid #999', padding: '4px 6px' } as const;
  return (
    <div style={{ fontFamily: 'Arial, Helvetica, sans-serif', color: '#000', fontSize: '11px' }}>
      <div style={{ textAlign: 'center', marginBottom: '10px' }}>
        <div style={{ fontSize: '20px', fontWeight: 700, letterSpacing: '1px' }}>MOUNTAIN BAKES</div>
        <div style={{ fontSize: '13px', fontWeight: 700 }}>FINANCE DEPARTMENT</div>
        <div style={{ fontSize: '13px' }}>Monthly {isIncome ? 'Income' : 'Expense'} Statement</div>
      </div>
      <table style={{ width: '100%', marginBottom: '10px', fontSize: '11px' }}>
        <tbody>
          <tr>
            <td><b>Financial Month:</b> {monthName}</td>
            <td><b>Financial Year:</b> {year}</td>
            <td style={{ textAlign: 'right' }}><b>Statement Type:</b> {isIncome ? 'Income (RV)' : 'Expense (PV)'}</td>
          </tr>
          <tr>
            <td colSpan={3}><b>Printed:</b> {printedAt}</td>
          </tr>
        </tbody>
      </table>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr style={{ background: '#eee' }}>
            <th style={{ ...cell, width: '18%', textAlign: 'left' }}>Date</th>
            <th style={{ ...cell, textAlign: 'left' }}>{isIncome ? 'RV' : 'PV'} / {isIncome ? 'Income' : 'Expense'} Details</th>
            <th style={{ ...cell, width: '20%', textAlign: 'right' }}>Amount</th>
          </tr>
        </thead>
        <tbody>
          {statement.entries.map((e) => (
            <tr key={e.id}>
              <td style={cell}>{formatDate(e.date)}</td>
              <td style={cell}><b>{e.voucherNo}</b> {e.detail}</td>
              <td style={{ ...cell, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{format(e.amount)}</td>
            </tr>
          ))}
          {statement.entries.length === 0 && (
            <tr><td colSpan={3} style={{ ...cell, textAlign: 'center' }}>No vouchers in this month.</td></tr>
          )}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={2} style={{ ...cell, fontWeight: 700 }}>{isIncome ? 'Total Income' : 'Total Expense'} ({statement.entries.length} vouchers)</td>
            <td style={{ ...cell, fontWeight: 700, textAlign: 'right' }}>{format(statement.total)}</td>
          </tr>
        </tfoot>
      </table>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '48px' }}>
        <div style={{ borderTop: '1px solid #000', width: '40%', paddingTop: '4px', textAlign: 'center' }}>Authorized Signature</div>
        <div style={{ borderTop: '1px solid #000', width: '40%', paddingTop: '4px', textAlign: 'center' }}>Finance Department</div>
      </div>
    </div>
  );
}
