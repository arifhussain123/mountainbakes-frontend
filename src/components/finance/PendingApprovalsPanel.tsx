'use client';

import { useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { Hourglass, Trash2 } from 'lucide-react';
import {
  canManageMonthLedger,
  FINANCE_PENDING_APPROVAL_LABELS,
  type FinancePendingApproval,
  type FinancePendingApprovalKind,
} from '@mb/shared';
import { useAuth } from '@/hooks/useAuth';
import { useFinanceMutation, useFinancePendingApprovals } from '@/lib/finance';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { formatCurrency } from '@/utils/currency';
import { formatDate } from '@/utils/date';
import { ROUTES } from '@/utils/routes';

/**
 * Documents awaiting approval, shown on the Pending Approvals page. Not on the
 * Daily Ledger: the book shows only what is in it (owner, 2026-12-21).
 *
 * They are not in the book — a document posts its voucher when it is approved —
 * so they are listed above it rather than as ledger rows, the same way branch
 * cash transfers are. The list is NOT limited to the ledger's date: the
 * dashboard counts every pending document, and one dated weeks ago is exactly
 * the one that would otherwise never be found.
 *
 * Each row links to the screen that approves that kind of document; the
 * decision itself stays there, with its own checks.
 */
const REVIEW_ROUTE: Partial<Record<FinancePendingApprovalKind, string>> = {
  transaction: ROUTES.FINANCE_ENTRIES,
  // The working screens, not the read-only ledgers of the same subjects.
  partner_expense: ROUTES.FINANCE_PARTNER_TRANSACTIONS,
  salary: ROUTES.FINANCE_PAYROLL,
  advance: ROUTES.FINANCE_PAYROLL,
  // Opens on the payments waiting; approving posts the PV-/RV-.
  loan_payment: `${ROUTES.FINANCE_LOANS}?status=pending_approval`,
  // branch_income: no screen decides these any more — Admin deletes them here (soft delete, with a reason).
};

/**
 * `range` limits it to documents dated From–To (Pending Approvals by date, the
 * Monthly Ledger's month). Without one it is every waiting document, any date.
 */
export function PendingApprovalsPanel({
  range,
  title = 'Pending approval — not in the ledger yet',
  showEmpty = false,
  everyKind = false,
  hideDrafts = false,
}: {
  range?: { from?: string; to?: string };
  title?: string;
  /** Every kind, branch income approvals included, even with no date (Pending Approvals). */
  everyKind?: boolean;
  /** Leave out drafts: not sent for approval yet (owner, 2026-12-21 — Pending Approvals). */
  hideDrafts?: boolean;
  /** Say "nothing waiting" instead of rendering nothing. */
  showEmpty?: boolean;
} = {}) {
  const { user } = useAuth();
  const canDelete = canManageMonthLedger(user?.role);
  const [deleting, setDeleting] = useState<FinancePendingApproval[] | null>(null);
  const { data: all = [], isLoading } = useFinancePendingApprovals(range ?? {}, { everyKind });
  const items = hideDrafts ? all.filter((i) => i.status !== 'draft') : all;
  if (isLoading) return null;
  const branchIncome = items.filter((i) => i.kind === 'branch_income');
  if (items.length === 0) {
    return showEmpty ? (
      <p className="rounded-lg border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
        Nothing is waiting for approval{range ? ' on these dates' : ''} — no Income &amp; Expense entry{hideDrafts ? '' : ' or draft'}, partner
        transaction, salary, advance, loan payment or branch income.
      </p>
    ) : null;
  }

  const total = items.reduce((s, i) => s + i.amount, 0);

  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-3 dark:border-amber-900 dark:bg-amber-950/30">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-medium">
          <Hourglass className="h-4 w-4 text-amber-700 dark:text-amber-400" />
          {title}
          <span className="rounded-full bg-amber-200 px-2 py-0.5 text-xs font-semibold text-amber-900 dark:bg-amber-900 dark:text-amber-100">
            {items.length}
          </span>
        </p>
        <span className="flex items-center gap-2">
          {canDelete && branchIncome.length > 1 && (
            <Button size="sm" variant="outline" className="h-7 border-red-300 px-2 text-xs text-red-700 dark:text-red-400"
              onClick={() => setDeleting(branchIncome)}>
              <Trash2 className="mr-1 h-3.5 w-3.5" /> Delete all {branchIncome.length} branch income
            </Button>
          )}
          <span className="text-sm font-semibold tabular-nums">{formatCurrency(total)}</span>
        </span>
      </div>

      <ul className="divide-y divide-amber-200/70 dark:divide-amber-900/70">
        {items.map((i) => (
          <PendingRow key={`${i.kind}:${i.id}`} item={i} onDelete={canDelete ? () => setDeleting([i]) : undefined} />
        ))}
      </ul>
      <DeleteBranchIncomeDialog items={deleting} onClose={() => setDeleting(null)} />
    </div>
  );
}

function PendingRow({ item, onDelete }: { item: FinancePendingApproval; onDelete?: () => void }) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2 text-sm">
      <span className="font-mono text-xs">{item.refNo}</span>
      <span className="font-medium">{FINANCE_PENDING_APPROVAL_LABELS[item.kind]}</span>
      <span className="font-semibold tabular-nums">{formatCurrency(item.amount)}</span>
      <span className="min-w-0 break-words text-muted-foreground">
        {[item.description, formatDate(item.date)].filter(Boolean).join(' · ')}
        {item.status === 'draft' ? ' · draft' : ''}
      </span>
      {REVIEW_ROUTE[item.kind] ? (
        <Link href={REVIEW_ROUTE[item.kind]!} className="ml-auto text-xs font-medium text-primary hover:underline">
          Review
        </Link>
      ) : onDelete ? (
        <button type="button" onClick={onDelete} className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-red-700 hover:underline dark:text-red-400">
          <Trash2 className="h-3.5 w-3.5" /> Delete
        </button>
      ) : (
        <span className="ml-auto text-xs text-muted-foreground">Admin can delete this</span>
      )}
    </li>
  );
}

/**
 * Soft-delete pending branch income approvals — the ones no screen decides any
 * more. Nothing is destroyed: each is stamped deleted (who, when, why) exactly
 * as a Help Desk delete stamps it, and the Audit Trail records it. Admin and
 * Finance Admin only; the API refuses everyone else.
 */
function DeleteBranchIncomeDialog({ items, onClose }: { items: FinancePendingApproval[] | null; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const mut = useFinanceMutation<{ deleted: string[]; skipped: string[] }>();
  const list = items ?? [];
  const total = list.reduce((s, i) => s + i.amount, 0);

  async function confirm() {
    if (reason.trim().length < 5) { toast.error('Give a reason of at least 5 characters.'); return; }
    try {
      const r = await mut.mutateAsync({
        path: '/api/finance/pending-approvals/branch-income/delete',
        body: { ids: list.map((i) => i.id), reason: reason.trim() },
      });
      toast.success(`Deleted ${r.deleted.length} branch income approval${r.deleted.length === 1 ? '' : 's'}`);
      setReason('');
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not delete');
    }
  }

  return (
    <Dialog open={list.length > 0} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="md:max-w-md">
        <DialogHeader>
          <DialogTitle>Delete {list.length} pending branch income approval{list.length === 1 ? '' : 's'}</DialogTitle>
          <DialogDescription>
            They stop counting as pending, so they no longer block a month&apos;s freeze. Each is stamped deleted with your
            name and reason and stays readable in the records; no voucher is touched, because none was ever posted.
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-40 space-y-1 overflow-y-auto rounded-lg border bg-muted/40 p-2 text-xs">
          {list.map((i) => (
            <div key={i.id} className="flex justify-between gap-2">
              <span>{i.refNo} · {i.description} · {formatDate(i.date)}</span>
              <span className="tabular-nums">{formatCurrency(i.amount)}</span>
            </div>
          ))}
          <div className="flex justify-between border-t pt-1 font-semibold"><span>Total</span><span>{formatCurrency(total)}</span></div>
        </div>
        <div className="space-y-1">
          <Label htmlFor="bi-reason">Reason (required)</Label>
          <Textarea id="bi-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Old approval, superseded by cash transfers" />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button variant="destructive" disabled={mut.isPending || reason.trim().length < 5} onClick={() => void confirm()}>
            {mut.isPending ? 'Deleting…' : `Delete ${list.length}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
