'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { FINANCE_PAYMENT_METHOD_LABELS, LOAN_ENTRY_TYPE_LABELS, LOAN_PAYMENT_VOUCHER, type LoanEntry } from '@mb/shared';
import { Ban, Check, X } from 'lucide-react';
import { useFinanceMutation } from '@/lib/finance';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { AttachmentGallery } from '@/components/shared/AttachmentGallery';
import { formatDateTime } from '@/utils/date';
import { Money, StatusBadge } from '../finance-ui';

/**
 * One loan register entry in full — every field, the photo, and who posted it.
 *
 * A payment waiting for approval is decided here (Finance roles with
 * `approve`): approving posts its PV-/RV- to the Daily Ledger; rejecting needs a
 * reason and is final.
 *
 * Cancel (Finance roles with `adjust`) is the only correction: a posted entry
 * is never edited. It leaves every list and total (the audit trail keeps it with
 * the reason), and an approved payment's voucher leaves the Daily Ledger with
 * it — the server enforces all of that.
 */
export function LoanEntryDetailsDialog({
  entry,
  onClose,
  canCancel,
  canApprove,
}: {
  entry: LoanEntry | null;
  onClose: () => void;
  canCancel: boolean;
  canApprove: boolean;
}) {
  const mut = useFinanceMutation<{ entry: LoanEntry }>();
  /** Which reason is being asked for, if any. */
  const [asking, setAsking] = useState<'cancel' | 'reject' | null>(null);
  const [reason, setReason] = useState('');

  const close = () => {
    setAsking(null);
    setReason('');
    onClose();
  };

  async function approve() {
    if (!entry) return;
    try {
      const { entry: done } = await mut.mutateAsync({ path: `/api/finance/loans/entries/${entry.id}/approve`, body: {} });
      toast.success(`${done.voucherNo} approved — ${done.ledgerVoucherNo} posted to the Daily Ledger`);
      close();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not approve this payment');
    }
  }

  async function decide(action: 'cancel' | 'reject') {
    if (!entry) return;
    try {
      await mut.mutateAsync({ path: `/api/finance/loans/entries/${entry.id}/${action}`, body: { reason } });
      toast.success(`${entry.voucherNo} ${action === 'cancel' ? 'cancelled' : 'rejected'}`);
      close();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : `Could not ${action} this entry`);
    }
  }

  const pending = entry?.status === 'pending_approval';

  const row = (label: string, value: React.ReactNode) => (
    <div className="flex items-baseline justify-between gap-4 border-b py-1.5 last:border-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right font-medium">{value}</dd>
    </div>
  );

  return (
    <Dialog open={!!entry} onOpenChange={(o) => !o && close()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto md:max-w-lg">
        {entry && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <span className="font-mono">{entry.voucherNo}</span>
                <StatusBadge status={entry.status} />
              </DialogTitle>
              <DialogDescription>
                {LOAN_ENTRY_TYPE_LABELS[entry.entryType]}
                {entry.settles ? ` — for a ${LOAN_ENTRY_TYPE_LABELS[entry.settles]}` : ' — loan register, not posted to the Daily Ledger'}
              </DialogDescription>
            </DialogHeader>

            <dl className="text-sm">
              {row('Client', `${entry.clientName} (${entry.clientCode})`)}
              {entry.companyName && row('Company', entry.companyName)}
              {row('Business date', entry.businessDate)}
              {entry.settles &&
                row(
                  'Daily Ledger voucher',
                  entry.ledgerVoucherNo ? (
                    <span className="font-mono">{entry.ledgerVoucherNo}</span>
                  ) : pending ? (
                    `${LOAN_PAYMENT_VOUCHER[entry.settles].label}, given on approval`
                  ) : (
                    '—'
                  ),
                )}
              {row('Ledger head', entry.ledgerHeadName)}
              {entry.branchName && row('Branch', entry.branchName)}
              {entry.paymentMethod && row('Payment method', FINANCE_PAYMENT_METHOD_LABELS[entry.paymentMethod] ?? entry.paymentMethod)}
              {row(
                entry.debit > 0 ? 'Debit' : 'Credit',
                <Money
                  value={entry.debit > 0 ? entry.debit : entry.credit}
                  className={entry.debit > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}
                />,
              )}
              {row(pending ? 'Balance now (this payment not counted)' : 'Balance after this entry', <Money value={entry.balance} />)}
              {row(entry.settles ? 'Entered by' : 'Posted by', `${entry.createdByName ?? '—'} · ${formatDateTime(entry.createdAt)}`)}
              {entry.approvedAt && row('Approved by', `${entry.approvedByName ?? '—'} · ${formatDateTime(entry.approvedAt)}`)}
            </dl>

            <div className="space-y-1 text-sm">
              <p className="text-muted-foreground">Description</p>
              <p className="whitespace-pre-wrap break-words">{entry.description}</p>
            </div>
            {entry.note && (
              <div className="space-y-1 text-sm">
                <p className="text-muted-foreground">Note</p>
                <p className="whitespace-pre-wrap break-words">{entry.note}</p>
              </div>
            )}

            <AttachmentGallery attachments={entry.attachments} title={`${entry.voucherNo} photo`} emptyText="No photo." />

            {(entry.status === 'cancelled' || entry.status === 'rejected') && (
              <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
                <p className="font-semibold">{entry.status === 'rejected' ? 'Rejected' : 'Cancelled'} — not in any balance</p>
                <p className="whitespace-pre-wrap">{entry.cancelReason}</p>
                <p className="text-xs opacity-80">
                  {entry.cancelledByName ?? '—'}
                  {entry.cancelledAt ? ` · ${formatDateTime(entry.cancelledAt)}` : ''}
                </p>
              </div>
            )}

            {asking ? (
              <div className="space-y-2 rounded-lg border p-3">
                <Label htmlFor="loan-decision-reason">
                  {asking === 'reject' ? 'Why is this payment being rejected?' : 'Why is this entry being cancelled?'}
                </Label>
                <Textarea id="loan-decision-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
                {asking === 'cancel' && (
                  <p className="text-xs text-muted-foreground">
                    {entry.voucherNo} will disappear from the loan pages. Only the audit trail keeps it.
                  </p>
                )}
                {asking === 'cancel' && entry.ledgerVoucherNo && (
                  <p className="text-xs text-muted-foreground">
                    {entry.ledgerVoucherNo} leaves the Daily Ledger with it. On a closed day it is reversed today instead.
                  </p>
                )}
                <div className="flex justify-end gap-2">
                  <Button variant="outline" size="sm" disabled={mut.isPending} onClick={() => setAsking(null)}>
                    Go back
                  </Button>
                  <Button
                    variant="destructive"
                    size="sm"
                    disabled={mut.isPending || reason.trim().length < 3}
                    onClick={() => void decide(asking)}
                  >
                    {mut.isPending ? 'Saving…' : asking === 'reject' ? 'Reject payment' : 'Cancel entry'}
                  </Button>
                </div>
              </div>
            ) : (
              <>
                {canApprove && pending && (
                  <div className="grid grid-cols-2 gap-2">
                    <Button variant="outline" className="text-destructive" disabled={mut.isPending} onClick={() => setAsking('reject')}>
                      <X className="h-3.5 w-3.5" />
                      Reject
                    </Button>
                    <Button disabled={mut.isPending} onClick={() => void approve()}>
                      <Check className="h-3.5 w-3.5" />
                      {mut.isPending ? 'Approving…' : `Approve & post ${LOAN_PAYMENT_VOUCHER[entry.settles ?? 'refundable_loan'].prefix}`}
                    </Button>
                  </div>
                )}
                {canCancel && (entry.status === 'posted' || pending) && (
                  <Button variant="outline" className="w-full text-destructive" disabled={mut.isPending} onClick={() => setAsking('cancel')}>
                    <Ban className="h-3.5 w-3.5" />
                    Cancel this entry
                  </Button>
                )}
              </>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
