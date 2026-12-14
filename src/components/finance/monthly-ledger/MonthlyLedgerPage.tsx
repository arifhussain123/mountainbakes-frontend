'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ROUTES } from '@/utils/routes';
import { toast } from 'sonner';
import {
  AlertTriangle, CalendarRange, ChevronRight, FileSearch, History, Lock, LockOpen, PencilLine,
  ShieldCheck, TrendingDown, TrendingUp, Wallet, Receipt, Scale, Landmark,
} from 'lucide-react';
import {
  businessDateStr,
  canManageMonthLedger,
  financeMonthLabel,
  type FinanceMonthEvent,
  type FinanceMonthLedger,
  type FinanceMonthRecord,
  type FinanceMonthStatementType,
} from '@mb/shared';
import { useAuth } from '@/hooks/useAuth';
import {
  useFinanceMonthEvents,
  useFinanceMonthHistory,
  useFinanceMonthLedger,
  useFinanceMutation,
} from '@/lib/finance';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { EmptyState } from '@/components/shared/EmptyState';
import { FinancePageHeader, Money } from '../finance-ui';
import { MonthStatementView } from './MonthStatementView';

/**
 * Monthly Ledger Management — each finance month closed and frozen ON ITS OWN.
 *
 *   Opening (Admin-approved) + Total Income (RV) − Total Expense (PV) = Closing
 *
 * Every figure is the API's: live from the ledger while the month is open, the
 * freeze snapshot once it is frozen. A month's closing is NEVER carried into
 * the next month — the previous month's closing is shown beside the opening,
 * view only, and the Admin sets each month's opening explicitly.
 *
 * Super Admin and Finance Admin set / approve the opening, freeze and reopen.
 * The other Finance IDs view, open the statements, print and export. Branch,
 * Production and Store accounts never reach this page (RouteGuard) and the API
 * refuses them on every endpoint.
 */
export function MonthlyLedgerPage() {
  const { user } = useAuth();
  const isAdmin = canManageMonthLedger(user?.role);
  const [month, setMonth] = useState(() => businessDateStr().slice(0, 7));
  const [view, setView] = useState<FinanceMonthStatementType | null>(null);
  const [dialog, setDialog] = useState<'opening' | 'freeze' | 'reopen' | 'details' | null>(null);

  const q = useFinanceMonthLedger(month);
  const history = useFinanceMonthHistory();
  const l = q.data;
  const label = financeMonthLabel(month);
  const [monthName, year] = label.split(' ');
  const frozen = l?.status === 'frozen';

  if (view) {
    return <MonthStatementView month={month} type={view} onBack={() => setView(null)} />;
  }

  return (
    <div className="space-y-6">
      <FinancePageHeader
        title="Monthly Ledger Management"
        description="Each month's opening, income, expense and closing balance, frozen and kept on its own. A month's closing is never carried into the next month."
      />

      {/* ── Month selector + status + controls ─────────────────────────── */}
      <div className="flex flex-col gap-3 rounded-xl border bg-card p-4 lg:flex-row lg:items-end">
        <div className="space-y-1">
          <Label className="text-xs text-muted-foreground">Financial month</Label>
          <Input
            type="month"
            value={month}
            max={businessDateStr().slice(0, 7)}
            onChange={(e) => e.target.value && setMonth(e.target.value)}
            className="h-10 w-full sm:w-48"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2 lg:pb-1">
          <div>
            <p className="text-xs text-muted-foreground">Month · Year</p>
            <p className="text-lg font-semibold leading-tight">{monthName} · {year}</p>
          </div>
          {l && <StatusBadge frozen={frozen} />}
        </div>
        <div className="flex flex-wrap gap-2 lg:ml-auto">
          <Button variant="outline" size="sm" className="h-9" disabled={!l} onClick={() => setDialog('details')}>
            <FileSearch className="mr-1 h-4 w-4" /> View Closing Details
          </Button>
          <Button variant="outline" size="sm" className="h-9"
            onClick={() => document.getElementById('closing-history')?.scrollIntoView({ behavior: 'smooth' })}>
            <History className="mr-1 h-4 w-4" /> Closing History
          </Button>
          {isAdmin && frozen && (
            <Button variant="outline" size="sm" className="h-9 border-amber-400 text-amber-700 dark:text-amber-400"
              onClick={() => setDialog('reopen')}>
              <LockOpen className="mr-1 h-4 w-4" /> Reopen Month
            </Button>
          )}
          {isAdmin && !frozen && (
            <Button size="sm" className="h-9" disabled={!l || !l.ended} onClick={() => setDialog('freeze')}
              title={l && !l.ended ? 'A month can be frozen from the 1st of the next month' : undefined}>
              <Lock className="mr-1 h-4 w-4" /> Freeze &amp; Close Month
            </Button>
          )}
        </div>
      </div>

      {isAdmin && l && !frozen && !l.ended && (
        <p className="-mt-3 text-xs text-muted-foreground">
          {label} can be frozen from the 1st of next month, once every day of it is over.
        </p>
      )}
      {!isAdmin && (
        <Notice tone="info" icon={<ShieldCheck className="h-4 w-4" />}>
          You can view, print and export these statements. Only Admin and Finance Admin can set the opening
          balance, freeze or reopen a month.
        </Notice>
      )}
      {l && !frozen && !l.openingApproved && (
        <Notice tone="warn" icon={<AlertTriangle className="h-4 w-4" />}>
          {label}&apos;s opening balance is {l.record?.openingStatus === 'draft' ? 'a draft, not yet approved' : 'not set'}.
          It counts as Rs. 0 until an Admin approves it. If the month is frozen first, it is frozen with an opening of
          Rs. 0.
        </Notice>
      )}
      {l && !frozen && l.pendingCount > 0 && (
        <Notice tone="warn" icon={<AlertTriangle className="h-4 w-4" />}>
          {l.pendingCount} item{l.pendingCount === 1 ? '' : 's'} in {label} {l.pendingCount === 1 ? 'is' : 'are'} still
          awaiting approval. Approve or reject them before freezing the month.{' '}
          <Link
            className="font-semibold underline"
            href={`${ROUTES.FINANCE_APPROVALS}?businessDate.gte=${month}-01&businessDate.lte=${monthEnd(month)}`}
          >
            See them in Pending Approvals
          </Link>
        </Notice>
      )}
      {frozen && l?.record && (
        <Notice tone="frozen" icon={<Lock className="h-4 w-4" />}>
          CLOSED / FROZEN by {l.record.closedByName ?? '—'}
          {l.record.closedAt ? ` on ${new Date(l.record.closedAt).toLocaleString('en-PK')}` : ''}. No voucher dated in
          {' '}{label} can be posted, edited or deleted until an Admin reopens the month.
        </Notice>
      )}

      {/* ── Summary cards ──────────────────────────────────────────────── */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <SummaryCard label="Opening Balance" icon={<Landmark className="h-4 w-4" />} loading={q.isLoading}
          value={l?.openingBalance} hint={l ? (l.openingApproved ? 'Approved by Admin' : 'Not approved — counts as 0') : undefined} />
        <SummaryCard label="Total Income" icon={<Wallet className="h-4 w-4" />} loading={q.isLoading} tone="income"
          value={l?.totalIncome} hint={l ? `${l.incomeCount} RV vouchers · View details` : undefined}
          onClick={() => setView('income')} />
        <SummaryCard label="Total Expense" icon={<Receipt className="h-4 w-4" />} loading={q.isLoading} tone="expense"
          value={l?.totalExpense} hint={l ? `${l.expenseCount} PV vouchers · View details` : undefined}
          onClick={() => setView('expense')} />
        <SummaryCard label="Closing Balance" icon={<Scale className="h-4 w-4" />} loading={q.isLoading} emphasis
          value={l?.closingBalance} hint={frozen ? 'Frozen snapshot' : 'Live from the ledger'} />
        <ResultCard ledger={l} loading={q.isLoading} />
      </div>
      <p className="-mt-3 text-xs text-muted-foreground">
        Opening Balance + Total Income − Total Expense = Closing Balance. Income is every Receipt Voucher (RV) and
        expense every Payment Voucher (PV) dated in {label}.
      </p>

      {/* ── Opening balance control ────────────────────────────────────── */}
      <OpeningPanel ledger={l} loading={q.isLoading} isAdmin={isAdmin} monthName={monthName ?? ''} year={year ?? ''}
        onEdit={() => setDialog('opening')} />

      {/* ── Monthly closing history ────────────────────────────────────── */}
      <section id="closing-history" className="space-y-3">
        <h3 className="text-sm font-semibold">Monthly Closing History</h3>
        <HistoryList months={history.data} loading={history.isLoading} onOpen={setMonth} />
      </section>

      {l && (
        <>
          <OpeningDialog open={dialog === 'opening'} onOpenChange={(o) => setDialog(o ? 'opening' : null)} ledger={l} label={label} />
          <FreezeDialog open={dialog === 'freeze'} onOpenChange={(o) => setDialog(o ? 'freeze' : null)} ledger={l} label={label} />
          <ReopenDialog open={dialog === 'reopen'} onOpenChange={(o) => setDialog(o ? 'reopen' : null)} month={month} label={label} />
          <DetailsDialog open={dialog === 'details'} onOpenChange={(o) => setDialog(o ? 'details' : null)} ledger={l} label={label} isAdmin={isAdmin} />
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

/** 'YYYY-MM' → its last day, 'YYYY-MM-DD'. */
function monthEnd(month: string): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`;
}

function StatusBadge({ frozen }: { frozen: boolean }) {
  return (
    <Badge variant="secondary" className={cn('gap-1 px-2.5 py-1 text-xs font-semibold',
      frozen ? 'bg-slate-800 text-white dark:bg-slate-200 dark:text-slate-900'
        : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300')}>
      {frozen ? <Lock className="h-3 w-3" /> : <LockOpen className="h-3 w-3" />}
      {frozen ? 'CLOSED / FROZEN' : 'OPEN'}
    </Badge>
  );
}

function Notice({ tone, icon, children }: { tone: 'info' | 'warn' | 'frozen'; icon: ReactNode; children: ReactNode }) {
  return (
    <div className={cn('flex items-start gap-2 rounded-lg border p-3 text-sm',
      tone === 'info' && 'border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-200',
      tone === 'warn' && 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200',
      tone === 'frozen' && 'border-slate-300 bg-slate-100 text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200')}>
      <span className="mt-0.5 shrink-0">{icon}</span>
      <p>{children}</p>
    </div>
  );
}

function SummaryCard({
  label, value, icon, loading, tone, emphasis, hint, onClick,
}: {
  label: string; value: number | undefined; icon: ReactNode; loading: boolean;
  tone?: 'income' | 'expense'; emphasis?: boolean; hint?: string; onClick?: () => void;
}) {
  const body = (
    <>
      <div className="flex items-center justify-between text-xs uppercase tracking-wide text-muted-foreground">
        <span className="flex items-center gap-1.5">{icon}{label}</span>
        {onClick && <ChevronRight className="h-4 w-4" />}
      </div>
      {loading ? <Skeleton className="mt-2 h-7 w-32" /> : (
        <Money value={value ?? 0} className={cn('mt-1 block whitespace-nowrap text-xl font-bold lg:text-lg xl:text-xl',
          tone === 'income' && 'text-emerald-600 dark:text-emerald-400',
          tone === 'expense' && 'text-red-600 dark:text-red-400',
          emphasis && 'text-primary')} />
      )}
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </>
  );
  const cls = cn('rounded-xl border bg-card p-4 text-left', emphasis && 'border-primary/40 bg-primary/5');
  return onClick ? (
    <button type="button" onClick={onClick} className={cn(cls, 'transition hover:border-primary hover:shadow-sm focus-visible:outline-2')}>
      {body}
    </button>
  ) : <div className={cls}>{body}</div>;
}

function ResultCard({ ledger, loading }: { ledger: FinanceMonthLedger | undefined; loading: boolean }) {
  const profit = ledger?.result !== 'loss';
  return (
    <div className={cn('rounded-xl border p-4',
      !ledger ? 'bg-card' : profit ? 'border-emerald-300 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/40'
        : 'border-red-300 bg-red-50 dark:border-red-900 dark:bg-red-950/40')}>
      <div className="flex items-center gap-1.5 text-xs uppercase tracking-wide text-muted-foreground">
        {profit ? <TrendingUp className="h-4 w-4" /> : <TrendingDown className="h-4 w-4" />} Profit / Loss
      </div>
      {loading || !ledger ? <Skeleton className="mt-2 h-7 w-32" /> : (
        <>
          <p className={cn('mt-1 text-xl font-bold', profit ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400')}>
            {profit ? 'Profit / Surplus' : 'Loss / Deficit'}
          </p>
          <Money value={ledger.closingBalance} signed className="text-sm font-semibold" />
        </>
      )}
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b py-2 last:border-b-0">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-right text-sm font-medium">{children}</dd>
    </div>
  );
}

function OpeningPanel({
  ledger, loading, isAdmin, monthName, year, onEdit,
}: {
  ledger: FinanceMonthLedger | undefined; loading: boolean; isAdmin: boolean; monthName: string; year: string; onEdit: () => void;
}) {
  const r = ledger?.record;
  const status = r?.openingStatus === 'approved' ? 'Approved' : r?.openingStatus === 'draft' ? 'Draft (not approved)' : 'Not set';
  return (
    <section className="rounded-xl border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b p-4">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold"><CalendarRange className="h-4 w-4" /> Monthly Opening Balance</h3>
          <p className="text-xs text-muted-foreground">
            Set by Admin for each month. The previous month&apos;s closing is shown for reference only and is never imported.
          </p>
        </div>
        {isAdmin && ledger?.status !== 'frozen' && (
          <Button size="sm" className="h-9" disabled={!ledger} onClick={onEdit}>
            <PencilLine className="mr-1 h-4 w-4" /> Set / Approve Opening Balance
          </Button>
        )}
      </div>
      {loading ? <div className="p-4"><Skeleton className="h-40 w-full" /></div> : (
        <dl className="grid grid-cols-1 gap-x-8 px-4 py-2 md:grid-cols-2">
          <div>
            <Field label="Financial Month">{monthName}</Field>
            <Field label="Financial Year">{year}</Field>
            <Field label="Opening Balance">{r?.openingBalance != null ? <Money value={r.openingBalance} /> : '—'}</Field>
            <Field label="Previous Month Closing (view only)">
              {ledger?.previousMonthClosing != null ? <Money value={ledger.previousMonthClosing} />
                : <span className="text-muted-foreground">{ledger?.previousMonthStatus === 'open' ? 'Not frozen yet' : '—'}</span>}
            </Field>
          </div>
          <div>
            <Field label="Opening Balance Remarks">{r?.openingRemarks || '—'}</Field>
            <Field label="Created By">{r?.openingCreatedByName ?? '—'}{r?.openingCreatedAt ? ` · ${new Date(r.openingCreatedAt).toLocaleDateString('en-PK')}` : ''}</Field>
            <Field label="Approved By">{r?.openingApprovedByName ?? '—'}{r?.openingApprovedAt ? ` · ${new Date(r.openingApprovedAt).toLocaleDateString('en-PK')}` : ''}</Field>
            <Field label="Status">
              <span className={cn(r?.openingStatus === 'approved' ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400')}>{status}</span>
            </Field>
          </div>
        </dl>
      )}
    </section>
  );
}

function HistoryList({ months, loading, onOpen }: { months: FinanceMonthRecord[] | undefined; loading: boolean; onOpen: (m: string) => void }) {
  if (loading) return <Skeleton className="h-40 w-full rounded-lg" />;
  if (!months || months.length === 0) {
    return <EmptyState icon={History} title="No months recorded yet" description="A month appears here once its opening is set or it is frozen." />;
  }
  return (
    <>
      <div className="hidden overflow-x-auto rounded-lg border bg-card md:block">
        <Table>
          <TableHeader>
            <TableRow data-table-head>
              {['Month', 'Status', 'Opening', 'Income', 'Expense', 'Closing', 'Closed By', 'Closed At'].map((h) => (
                <TableHead key={h} className={cn('text-xs font-semibold uppercase tracking-wide text-muted-foreground',
                  ['Opening', 'Income', 'Expense', 'Closing'].includes(h) && 'text-right')}>{h}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {months.map((m) => (
              <TableRow key={m.month} className="cursor-pointer hover:bg-muted/30" onClick={() => onOpen(m.month)}>
                <TableCell className="font-medium">{financeMonthLabel(m.month)}</TableCell>
                <TableCell><StatusBadge frozen={m.isFrozen} /></TableCell>
                <TableCell className="text-right">{m.openingBalance != null ? <Money value={m.openingBalance} /> : '—'}</TableCell>
                <TableCell className="text-right">{m.totalIncome != null ? <Money value={m.totalIncome} className="text-emerald-600 dark:text-emerald-400" /> : '—'}</TableCell>
                <TableCell className="text-right">{m.totalExpense != null ? <Money value={m.totalExpense} className="text-red-600 dark:text-red-400" /> : '—'}</TableCell>
                <TableCell className="text-right font-semibold">{m.closingBalance != null ? <Money value={m.closingBalance} /> : '—'}</TableCell>
                <TableCell className="text-sm text-muted-foreground">{m.closedByName ?? '—'}</TableCell>
                <TableCell className="whitespace-nowrap text-sm text-muted-foreground">{m.closedAt ? new Date(m.closedAt).toLocaleString('en-PK') : '—'}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <div className="space-y-2 md:hidden">
        {months.map((m) => (
          <button key={m.month} type="button" onClick={() => onOpen(m.month)} className="w-full rounded-lg border bg-card p-3 text-left">
            <div className="flex items-center justify-between">
              <span className="font-medium">{financeMonthLabel(m.month)}</span>
              <StatusBadge frozen={m.isFrozen} />
            </div>
            <div className="mt-2 grid grid-cols-2 gap-1 text-xs">
              <span className="text-muted-foreground">Opening</span><span className="text-right">{m.openingBalance != null ? <Money value={m.openingBalance} /> : '—'}</span>
              <span className="text-muted-foreground">Closing</span><span className="text-right font-semibold">{m.closingBalance != null ? <Money value={m.closingBalance} /> : '—'}</span>
            </div>
          </button>
        ))}
      </div>
    </>
  );
}

// ── Dialogs ──────────────────────────────────────────────────────────────────

function OpeningDialog({ open, onOpenChange, ledger, label }: {
  open: boolean; onOpenChange: (o: boolean) => void; ledger: FinanceMonthLedger; label: string;
}) {
  const r = ledger.record;
  const wasApproved = r?.openingStatus === 'approved';
  const [amount, setAmount] = useState('');
  const [remarks, setRemarks] = useState('');
  const [reason, setReason] = useState('');
  const mut = useFinanceMutation();
  const approveMut = useFinanceMutation();

  function reset() {
    setAmount(r?.openingBalance != null ? String(r.openingBalance) : '');
    setRemarks(r?.openingRemarks ?? '');
    setReason('');
  }

  async function save(approve: boolean) {
    const value = Number(amount);
    if (amount.trim() === '' || !Number.isFinite(value)) { toast.error('Enter the opening balance (Rs. 0 is allowed).'); return; }
    if (wasApproved && !reason.trim()) { toast.error('Give a reason for changing an approved opening balance.'); return; }
    try {
      await mut.mutateAsync({
        path: '/api/finance/monthly-ledger/opening',
        body: { month: ledger.month, amount: value, remarks: remarks.trim() || null, reason: reason.trim() || null, approve },
      });
      toast.success(approve ? `${label} opening balance saved and approved` : `${label} opening balance saved as draft`);
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save the opening balance');
    }
  }

  async function approveDraft() {
    try {
      await approveMut.mutateAsync({ path: '/api/finance/monthly-ledger/opening/approve', body: { month: ledger.month } });
      toast.success(`${label} opening balance approved`);
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not approve');
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (o) reset(); onOpenChange(o); }}>
      <DialogContent className="md:max-w-md">
        <DialogHeader>
          <DialogTitle>Set / Approve Opening Balance — {label}</DialogTitle>
          <DialogDescription>
            Enter this month&apos;s opening balance yourself. The previous month&apos;s closing is never imported.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="rounded-lg border bg-muted/40 p-3 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">Previous month closing (view only)</span>
              <span>{ledger.previousMonthClosing != null ? <Money value={ledger.previousMonthClosing} /> : '—'}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Current opening</span>
              <span>{r?.openingBalance != null ? <><Money value={r.openingBalance} /> ({r.openingStatus})</> : 'Not set'}</span></div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="opening-amount">Opening Balance (Rs.)</Label>
            <Input id="opening-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="opening-remarks">Opening Balance Remarks</Label>
            <Textarea id="opening-remarks" rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="e.g. Cash counted on the 1st" />
          </div>
          {wasApproved && (
            <div className="space-y-1">
              <Label htmlFor="opening-reason">Reason for change (required)</Label>
              <Textarea id="opening-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why the approved opening is being changed" />
            </div>
          )}
        </div>
        <DialogFooter className="flex-wrap gap-2">
          {r?.openingStatus === 'draft' && (
            <Button variant="outline" disabled={approveMut.isPending} onClick={() => void approveDraft()}>Approve current draft</Button>
          )}
          <Button variant="outline" disabled={mut.isPending} onClick={() => void save(false)}>Save as draft</Button>
          <Button disabled={mut.isPending} onClick={() => void save(true)}>{mut.isPending ? 'Saving…' : 'Save & Approve'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function FreezeDialog({ open, onOpenChange, ledger, label }: {
  open: boolean; onOpenChange: (o: boolean) => void; ledger: FinanceMonthLedger; label: string;
}) {
  const mut = useFinanceMutation();
  async function freeze() {
    try {
      await mut.mutateAsync({ path: '/api/finance/monthly-ledger/freeze', body: { month: ledger.month } });
      toast.success(`${label} frozen and closed`);
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not freeze this month');
    }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="md:max-w-md">
        <DialogHeader>
          <DialogTitle>Freeze &amp; Close {label}</DialogTitle>
          <DialogDescription>
            Are you sure you want to freeze and close this month&apos;s ledger? The closing balance will be saved as a
            permanent monthly record.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5 rounded-lg border bg-muted/40 p-3 text-sm">
          <div className="flex justify-between">
            <span className="text-muted-foreground">Opening balance{ledger.openingApproved ? '' : ' (not approved — counted as 0)'}</span>
            <Money value={ledger.openingBalance} />
          </div>
          <div className="flex justify-between"><span className="text-muted-foreground">Total income ({ledger.incomeCount} RV)</span><Money value={ledger.totalIncome} /></div>
          <div className="flex justify-between"><span className="text-muted-foreground">Total expense ({ledger.expenseCount} PV)</span><Money value={ledger.totalExpense} /></div>
          <div className="flex justify-between border-t pt-1.5 font-semibold"><span>Closing balance</span><Money value={ledger.closingBalance} /></div>
        </div>
        <p className="text-xs text-muted-foreground">
          After freezing, no voucher dated in {label} can be posted, edited or deleted until an Admin reopens the month.
          The closing balance is NOT carried into next month.
        </p>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button disabled={mut.isPending} onClick={() => void freeze()}>
            <Lock className="mr-1 h-4 w-4" />{mut.isPending ? 'Freezing…' : 'Freeze & Close Month'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ReopenDialog({ open, onOpenChange, month, label }: {
  open: boolean; onOpenChange: (o: boolean) => void; month: string; label: string;
}) {
  const [reason, setReason] = useState('');
  const mut = useFinanceMutation();
  async function reopen() {
    if (reason.trim().length < 5) { toast.error('Give a reason of at least 5 characters.'); return; }
    try {
      await mut.mutateAsync({ path: '/api/finance/monthly-ledger/reopen', body: { month, reason: reason.trim() } });
      toast.success(`${label} reopened`);
      setReason('');
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not reopen this month');
    }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="md:max-w-md">
        <DialogHeader>
          <DialogTitle>Reopen {label}</DialogTitle>
          <DialogDescription>
            Reopening lets vouchers dated in {label} be corrected again. The frozen snapshot stays in the history, and
            freezing again records the recalculated closing.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1">
          <Label htmlFor="reopen-reason">Reason (required)</Label>
          <Textarea id="reopen-reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why this month must be reopened" />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button disabled={mut.isPending || reason.trim().length < 5} onClick={() => void reopen()}>
            <LockOpen className="mr-1 h-4 w-4" />{mut.isPending ? 'Reopening…' : 'Reopen Month'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const EVENT_LABEL: Record<FinanceMonthEvent['action'], string> = {
  opening_created: 'Opening balance created',
  opening_changed: 'Opening balance changed',
  opening_approved: 'Opening balance approved',
  month_frozen: 'Month frozen & closed',
  month_reopened: 'Month reopened',
  closing_recalculated: 'Closing recalculated after reopening',
};

const VALUE_LABEL: Record<string, string> = {
  openingBalance: 'Opening', totalIncome: 'Income', totalExpense: 'Expense', closingBalance: 'Closing',
  entryCount: 'Vouchers', status: 'Status', remarks: 'Remarks', closedAt: 'Closed at', closedBy: 'Closed by',
};
const MONEY_KEYS = new Set(['openingBalance', 'totalIncome', 'totalExpense', 'closingBalance']);

function values(v: Record<string, unknown> | null): string {
  if (!v) return '—';
  return Object.entries(v)
    .filter(([, x]) => x !== null && x !== undefined && x !== '')
    .map(([k, x]) => {
      const shown = MONEY_KEYS.has(k)
        ? `Rs. ${Number(x).toLocaleString('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
        : k === 'closedAt' ? new Date(String(x)).toLocaleString('en-PK') : String(x);
      return `${VALUE_LABEL[k] ?? k}: ${shown}`;
    })
    .join(' · ');
}

function DetailsDialog({ open, onOpenChange, ledger, label, isAdmin }: {
  open: boolean; onOpenChange: (o: boolean) => void; ledger: FinanceMonthLedger; label: string; isAdmin: boolean;
}) {
  const r = ledger.record;
  const events = useFinanceMonthEvents(ledger.month, open && isAdmin);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="md:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Closing Details — {label}</DialogTitle>
          <DialogDescription>{ledger.status === 'frozen' ? 'The frozen monthly record.' : 'This month is open; figures are live from the ledger.'}</DialogDescription>
        </DialogHeader>
        <div className="max-h-[65dvh] space-y-4 overflow-y-auto pr-1">
          <dl className="rounded-lg border px-3">
            <Field label="Status"><StatusBadge frozen={ledger.status === 'frozen'} /></Field>
            <Field label="Opening Balance"><Money value={ledger.openingBalance} /></Field>
            <Field label="Total Income"><Money value={ledger.totalIncome} /></Field>
            <Field label="Total Expense"><Money value={ledger.totalExpense} /></Field>
            <Field label="Closing Balance"><Money value={ledger.closingBalance} className="font-bold" /></Field>
            <Field label="Vouchers">{r?.entryCount ?? ledger.incomeCount + ledger.expenseCount}</Field>
            <Field label="Closed By">{r?.closedByName ?? '—'}</Field>
            <Field label="Closed At">{r?.closedAt ? new Date(r.closedAt).toLocaleString('en-PK') : '—'}</Field>
            {r?.reopenedAt && (
              <>
                <Field label="Last Reopened By">{r.reopenedByName ?? '—'} · {new Date(r.reopenedAt).toLocaleString('en-PK')}</Field>
                <Field label="Reopen Reason">{r.reopenReason ?? '—'}</Field>
              </>
            )}
          </dl>
          {isAdmin && (
            <div className="space-y-2">
              <h4 className="text-sm font-semibold">Audit history</h4>
              {events.isLoading ? <Skeleton className="h-24 w-full" /> : (events.data ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">No changes recorded for this month yet.</p>
              ) : (
                <ol className="space-y-2">
                  {events.data!.map((e) => (
                    <li key={e.id} className="rounded-lg border p-2.5 text-sm">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <span className="font-medium">{EVENT_LABEL[e.action] ?? e.action}</span>
                        <span className="text-xs text-muted-foreground">{new Date(e.createdAt).toLocaleString('en-PK')} · {e.actorName ?? '—'}</span>
                      </div>
                      {e.previousValues && <p className="mt-1 text-xs text-muted-foreground">Before: {values(e.previousValues)}</p>}
                      {e.newValues && <p className="text-xs text-muted-foreground">After: {values(e.newValues)}</p>}
                      {e.reason && <p className="mt-1 text-xs">Reason: {e.reason}</p>}
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
