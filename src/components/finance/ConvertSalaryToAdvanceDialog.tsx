'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import type { EmployeeAdvance, LedgerEntry, SalaryPayment } from '@mb/shared';
import { useFinanceMutation } from '@/lib/finance';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Money } from './finance-ui';

/** What POST /salaries/:id/convert-to-advance answers. */
interface ConvertResult {
  salaryNo: string;
  advance: EmployeeAdvance;
  ledgerEntry: LedgerEntry | null;
  ledgerRemoved: string | null;
  ledgerReversed: string | null;
  releasedAdvanceNos: string[];
  postingError: string | null;
}

/** A payslip can be converted at every stage but the stuck approved-not-posted one. */
export function canConvertSalary(salary: SalaryPayment): boolean {
  return salary.status !== 'approved';
}

/**
 * Payroll → Salaries → "Convert to Advance".
 *
 * For money keyed as a salary that was really handed over as an advance. The
 * payslip is deleted (kept for audit) and an ADV- advance for its net amount
 * takes its place; a paid payslip's voucher is swapped for the advance's own.
 */
export function ConvertSalaryToAdvanceDialog({
  salary,
  onOpenChange,
  onDone,
}: {
  /** The payslip to convert; null closes the dialog. */
  salary: SalaryPayment | null;
  onOpenChange: (open: boolean) => void;
  onDone?: (result: ConvertResult) => void;
}) {
  const [reason, setReason] = useState('');
  const mut = useFinanceMutation<ConvertResult, { reason: string }>();
  const paid = salary?.status === 'posted' || salary?.status === 'locked';

  async function submit() {
    if (!salary) return;
    if (reason.trim().length < 3) {
      toast.error('Please give a reason of at least 3 characters');
      return;
    }
    try {
      const result = await mut.mutateAsync({
        path: `/api/finance/payroll/salaries/${salary.id}/convert-to-advance`,
        body: { reason: reason.trim() },
      });
      const details = [
        result.ledgerEntry ? `Posted as ${result.ledgerEntry.voucherNo}` : null,
        result.ledgerRemoved ? `${result.ledgerRemoved} removed` : null,
        result.ledgerReversed ? `Reversed: ${result.ledgerReversed}` : null,
        result.releasedAdvanceNos.length ? `Owed again: ${result.releasedAdvanceNos.join(', ')}` : null,
      ].filter(Boolean);
      toast.success(`${result.salaryNo} converted to ${result.advance.advanceNo}`, {
        description: details.join(' · ') || 'The advance is waiting for approval.',
      });
      if (result.postingError) {
        toast.warning(`${result.advance.advanceNo} could not be posted`, {
          description: `${result.postingError} It is waiting in Advances for approval.`,
        });
      }
      setReason('');
      onOpenChange(false);
      onDone?.(result);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not convert this payslip');
    }
  }

  return (
    <Dialog open={salary !== null} onOpenChange={onOpenChange}>
      <DialogContent className="md:max-w-md">
        <DialogHeader>
          <DialogTitle>Convert {salary?.salaryNo} into an advance</DialogTitle>
          <DialogDescription>
            For money entered as a salary that was really given as an advance.
          </DialogDescription>
        </DialogHeader>

        {salary && (
          <div className="space-y-3 text-sm">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg border p-3">
              <div>
                <dt className="text-xs text-muted-foreground">Employee</dt>
                <dd className="font-medium">{salary.employeeName}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Salary month</dt>
                <dd className="font-medium tabular-nums">{salary.salaryMonth}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Advance amount</dt>
                <dd><Money value={salary.netSalary} className="font-semibold" /></dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Date</dt>
                <dd className="font-medium">{salary.paymentDate ?? 'Today'}</dd>
              </div>
            </dl>

            <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
              <li>
                A new advance for <Money value={salary.netSalary} /> is created for {salary.employeeName}, with the same
                account, payment method and photo.
              </li>
              <li>{salary.salaryNo} is deleted. It stays in the audit trail with your reason.</li>
              {paid ? (
                <li>
                  Its payment voucher is replaced by the advance&apos;s own voucher, so the cash total does not change.
                  On a closed day the old voucher is reversed today instead, and the advance is dated today.
                </li>
              ) : (
                <li>Nothing was posted yet, so the advance goes for approval like any other.</li>
              )}
              {salary.deductions > 0 && (
                <li>Any advances this payslip deducted become outstanding again.</li>
              )}
              <li>The employee can then be given a normal payslip for {salary.salaryMonth}.</li>
            </ul>

            <div className="space-y-1">
              <Label htmlFor="convert-reason">Reason</Label>
              <Textarea
                id="convert-reason"
                autoFocus
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. Given on the 15th as an advance, not the month's salary"
              />
            </div>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={mut.isPending || !salary} onClick={() => void submit()}>
            {mut.isPending ? 'Converting…' : 'Convert to Advance'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
