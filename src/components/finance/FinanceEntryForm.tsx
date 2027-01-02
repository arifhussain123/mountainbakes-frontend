'use client';

import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import {
  businessDateStr,
  CreateFinanceTransactionSchema,
  FINANCE_ACCOUNT_LABELS,
  FINANCE_PAYMENT_METHOD_LABELS,
  FINANCE_PAYMENT_METHODS,
  financeCanReview,
  type Attachment,
  type CreateFinanceTransactionInput,
  type FinanceTransaction,
  type LedgerHeadType,
  type Restriction,
} from '@mb/shared';
import { useAuth } from '@/hooks/useAuth';
import { useBranches } from '@/lib/queries';
import { useFinanceMutation, useLedgerHeads } from '@/lib/finance';
import { ApiError } from '@/utils/api';
import { RestrictionNotice, RestrictionPanel } from '@/components/shared/RestrictionNotice';
import { restrictionFromError, useRestrictionCheck } from '@/lib/restrictions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { AttachmentGallery } from '@/components/shared/AttachmentGallery';
import { PhotoCapture } from '@/components/shared/PhotoCapture';
import { cn } from '@/lib/utils';
import { formatDateTime } from '@/utils/date';
import { Send, TriangleAlert, Undo2 } from 'lucide-react';

/**
 * Expense entries are only ever booked against Production or Other — never a
 * retail branch, and never company-wide.
 */
export function expenseBranches<T extends { name: string }>(branches: T[]): T[] {
  return branches.filter((b) => ['production', 'other'].includes(b.name.trim().toLowerCase()));
}

/** Income or Expense — which side of the books the entry lands on. */
export function EntryTypeToggle({
  value,
  onChange,
  disabled,
}: {
  value: LedgerHeadType;
  onChange: (type: LedgerHeadType) => void;
  disabled?: boolean;
}) {
  return (
    <div className="space-y-2">
      <Label>Type</Label>
      <div className="grid grid-cols-2 gap-2">
        {(['income', 'expense'] as const).map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={value === t}
            disabled={disabled}
            onClick={() => onChange(t)}
            className={cn(
              'rounded-lg border px-3 py-2 text-sm font-medium capitalize transition-colors disabled:opacity-50',
              value === t ? 'border-primary bg-accent text-primary' : 'border-input hover:bg-accent',
            )}
          >
            {t}
          </button>
        ))}
      </div>
    </div>
  );
}

/** What the server says back for a submission — the wording the brief asks for. */
export const SUBMITTED_MESSAGE = 'Transaction submitted for Finance Admin approval.';

/**
 * Raise a manual income or expense document.
 *
 * The income/expense toggle is NOT a form field (the new-entry dialog holds it). The API takes only
 * a ledger head id and reads the type off the head itself — trusting a
 * client-supplied type would let a mis-set toggle book an expense as income (see
 * the note at the top of finance.schemas.ts). Here it only filters which heads
 * the dropdown offers.
 *
 * SAVE ONLY — NOTHING GOES STRAIGHT TO FINANCE ADMIN (the owner's order,
 * 2026-10-28). A new entry is saved as a draft and a rejected one's correction
 * is saved as it stands; either then shows in the list, where View offers Edit
 * and Submit for Approval (FinanceEntryDetails). Cash deposits follow the same
 * path: with Accounts first, then submitted to Finance Admin.
 *
 * A rejected entry opens with the approver's remarks at the top — they are what
 * the correction answers.
 */

interface DuplicateIncomeMatch {
  voucherNo: string;
  entryDate: string;
  amount: number;
  ledgerHeadName: string;
}

/** Narrows ApiError.details (unknown) to the shape assertNotDuplicateIncome attaches. */
function isDuplicateIncomeDetails(
  details: unknown,
): details is { code: 'duplicate_income'; existing: DuplicateIncomeMatch } {
  return (
    typeof details === 'object' &&
    details !== null &&
    (details as { code?: unknown }).code === 'duplicate_income' &&
    typeof (details as { existing?: unknown }).existing === 'object'
  );
}
/** A value that only changes once it has stopped changing for `ms`. */
function useSettled<T>(value: T, ms = 400): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return settled;
}

export function FinanceEntryForm({
  entry,
  type,
  onSuccess,
}: {
  /** Set by the new-entry dialog, which shows the Type buttons itself. */
  type?: LedgerHeadType;
  /** Present when editing an existing draft or rejected document. */
  entry?: FinanceTransaction;
  onSuccess?: () => void;
}) {
  const { token, user } = useAuth();
  const branchesQ = useBranches(token ?? '');
  const headsQ = useLedgerHeads();
  const mut = useFinanceMutation();

  const headType: LedgerHeadType = type ?? entry?.txnType ?? 'expense';
  /**
   * Photos are uploaded the moment they are captured, so this holds the STORED
   * attachments — not pending files. The form field carries only their ids.
   *
   * On an existing entry they are already bound and cannot be changed (the
   * update endpoint has no attachmentIds field, by design), so the form shows
   * them read-only rather than offering the camera again.
   */
  const [photos, setPhotos] = useState<Attachment[]>(entry?.attachments ?? []);
  const [duplicateWarning, setDuplicateWarning] = useState<{
    match: DuplicateIncomeMatch;
    data: CreateFinanceTransactionInput;
  } | null>(null);

  const form = useForm<CreateFinanceTransactionInput>({
    resolver: zodResolver(CreateFinanceTransactionSchema),
    defaultValues: {
      ledgerHeadId: entry?.ledgerHeadId ?? '',
      branchId: entry?.branchId ?? null,
      description: entry?.description ?? '',
      amount: (entry?.amount ?? undefined) as unknown as number,
      paymentMethod: (entry?.paymentMethod as CreateFinanceTransactionInput['paymentMethod']) ?? 'cash',
      account: entry?.account ?? 'cash',
      businessDate: entry?.businessDate ?? businessDateStr(),
      referenceNo: entry?.referenceNo ?? '',
      notes: entry?.notes ?? '',
      asDraft: true,
      attachmentIds: (entry?.attachments ?? []).map((a) => a.id),
    },
  });

  // The other side of the books has its own heads and branches.
  const { setValue } = form;
  const shownType = useRef(headType);
  useEffect(() => {
    if (shownType.current === headType) return;
    shownType.current = headType;
    setValue('ledgerHeadId', '');
    setValue('branchId', null);
  }, [headType, setValue]);

  /** Keep the validated field in step with the gallery above it. */
  function setPhotoField(next: Attachment[]) {
    setPhotos(next);
    form.setValue(
      'attachmentIds',
      next.map((a) => a.id),
      { shouldValidate: true },
    );
  }

  const heads = (headsQ.data ?? []).filter((h) => h.type === headType);
  const ledgerHeadId = form.watch('ledgerHeadId');
  const account = form.watch('account');
  const paymentMethod = form.watch('paymentMethod');
  const branchId = form.watch('branchId');
  const businessDate = form.watch('businessDate');
  const amount = form.watch('amount');
  const description = form.watch('description');

  /**
   * Restriction Rules (migration 136) — the ledger back-entry period and
   * Company Share keyed as income. The server answers for exactly this head,
   * date and amount, because that is what an Admin approval is bound to; the
   * amount is debounced so the question is asked once per figure, not per digit.
   *
   * On an edit it is only asked when one of the three has actually changed —
   * the server does not re-examine an untouched entry either, and asking would
   * hold a description fix hostage to an approval already used.
   */
  const settledAmount = useSettled(Number.isFinite(Number(amount)) && Number(amount) > 0 ? Number(amount) : null);
  const entryMoved =
    !entry ||
    entry.ledgerHeadId !== ledgerHeadId ||
    entry.businessDate !== businessDate ||
    (settledAmount !== null && Number(entry.amount) !== settledAmount);
  const checkEnabled = !!ledgerHeadId && !!businessDate && entryMoved;
  const preflight = useRestrictionCheck(
    token ?? '',
    'finance-entry',
    { ledgerHeadId, businessDate, amount: settledAmount },
    checkEnabled,
  );
  /** The restriction a save was refused with, when the preflight had not already shown it. */
  const [refused, setRefused] = useState<Restriction | null>(null);
  // Held back while the server is being asked, when it cannot be reached, and
  // when it has said no. With no head chosen yet there is nothing to ask.
  const restricted = checkEnabled && !preflight.allowed;
  const approvalType =
    preflight.restriction?.code === 'LEDGER_BACKDATE' || preflight.restriction?.code === 'COMPANY_SHARE_INCOME'
      ? preflight.restriction.code
      : null;

  // Income keeps the full branch list (plus company-wide) untouched.
  const branches = headType === 'expense' ? expenseBranches(branchesQ.data ?? []) : (branchesQ.data ?? []);

  async function save(data: CreateFinanceTransactionInput, resubmit = false) {
    setDuplicateWarning(null);
    setRefused(null);
    if (restricted) return;
    try {
      if (entry) {
        // Editing touches a draft or a returned document (the Accountant) or a
        // pending one (an approver) — a posted one has no update path at all.
        // attachmentIds is stripped alongside asDraft: an edit revises the
        // figures, and the photos bound at creation stay bound (see the note on
        // UpdateFinanceTransactionSchema). A returned entry's correction is
        // saved as it stands, or saved and resubmitted in one request.
        await mut.mutateAsync({
          path: `/api/finance/income/entries/${entry.id}`,
          method: 'PUT',
          body: { ...data, asDraft: undefined, attachmentIds: undefined, resubmit: resubmit || undefined },
        });
        toast.success(
          resubmit
            ? SUBMITTED_MESSAGE
            : entry.status === 'pending_approval'
            ? 'Changes saved — it is still awaiting approval'
            : entry.status === 'rejected'
              ? 'Correction saved — open it with View to resubmit it for approval'
              : 'Draft saved — open it with View to submit it for approval',
        );
      } else {
        await mut.mutateAsync({
          path: '/api/finance/income/entries',
          body: { ...data, asDraft: true },
        });
        toast.success(
          financeCanReview(user?.role)
            ? 'Saved — open it with View to submit it for approval'
            : 'Saved — the Accountant will check it and submit it for approval',
        );
      }
      onSuccess?.();
    } catch (err) {
      // The server rejects a NEW income entry that matches an already-posted
      // Branch Income entry (same head/amount/date) rather than silently
      // double-counting it — see assertNotDuplicateIncome. Offer to override
      // instead of just failing, for the rare genuine coincidence.
      const duplicate =
        !entry && err instanceof ApiError && err.status === 409 && isDuplicateIncomeDetails(err.details)
          ? err.details.existing
          : null;
      if (duplicate) {
        setDuplicateWarning({ match: duplicate, data });
        return;
      }
      // A restriction is explained by the notice in this form, not a toast.
      const restriction = restrictionFromError(err);
      if (restriction) {
        setRefused(restriction);
        preflight.refetch();
        return;
      }
      toast.error(err instanceof Error ? err.message : 'Could not save this entry');
    }
  }

  async function createAnyway() {
    if (!duplicateWarning) return;
    const { data } = duplicateWarning;
    setDuplicateWarning(null);
    await save({ ...data, confirmDuplicate: true });
  }

  const errors = form.formState.errors;

  return (
    <form onSubmit={form.handleSubmit((d) => save(d))} className="space-y-4">
      {entry?.status === 'rejected' && (
        <div className="flex items-start gap-2.5 rounded-lg border border-orange-200 bg-orange-50 p-3 text-sm dark:border-orange-900 dark:bg-orange-950/40">
          <Undo2 className="mt-0.5 h-4 w-4 flex-shrink-0 text-orange-600 dark:text-orange-400" />
          <div className="min-w-0 space-y-1">
            <p className="font-semibold text-orange-900 dark:text-orange-200">
              Returned by Finance Admin — correct it below and resubmit
            </p>
            <p className="whitespace-pre-wrap break-words text-orange-900 dark:text-orange-200">
              {entry.rejectionReason ?? 'No remarks were given.'}
            </p>
            <p className="text-xs text-orange-800/80 dark:text-orange-300/80">
              {entry.rejectedByName ?? 'Finance Admin'}
              {entry.rejectedAt ? ` · ${formatDateTime(entry.rejectedAt)}` : ''}
            </p>
          </div>
        </div>
      )}
      {/* Fixed while editing: changing it would mean a different head, and the
          document's type is what an approver already saw when it was submitted. */}
      {entry && <EntryTypeToggle value={headType} onChange={() => {}} disabled />}

      <div className="space-y-1">
        <Label>Ledger head</Label>
        <Select
          value={ledgerHeadId}
          onValueChange={(v) => form.setValue('ledgerHeadId', (v as string) ?? '', { shouldValidate: true })}
        >
          <SelectTrigger className="w-full">
            <SelectValue placeholder={headsQ.isLoading ? 'Loading…' : 'Select a ledger head'} />
          </SelectTrigger>
          <SelectContent>
            {heads.map((h) => (
              <SelectItem key={h.id} value={h.id}>
                {h.name}
                {h.groupName ? ` · ${h.groupName}` : ''}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {errors.ledgerHeadId && <p className="text-xs text-destructive">{errors.ledgerHeadId.message}</p>}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label>Business date</Label>
          <Input type="date" {...form.register('businessDate')} />
          {errors.businessDate && <p className="text-xs text-destructive">{errors.businessDate.message}</p>}
        </div>
        <div className="space-y-1">
          <Label>Amount</Label>
          <Input
            type="number"
            min={0}
            step="0.01"
            inputMode="decimal"
            placeholder="0.00"
            {...form.register('amount', { valueAsNumber: true })}
          />
          {errors.amount && <p className="text-xs text-destructive">{errors.amount.message}</p>}
        </div>
      </div>

      <div className="space-y-1">
        <Label>Description</Label>
        <Input placeholder="e.g. October office rent" {...form.register('description')} />
        {errors.description && <p className="text-xs text-destructive">{errors.description.message}</p>}
      </div>

      <div className="space-y-2">
        <Label>Account</Label>
        <div className="grid grid-cols-2 gap-2">
          {(['cash', 'bank'] as const).map((a) => (
            <button
              key={a}
              type="button"
              onClick={() => form.setValue('account', a)}
              className={cn(
                'rounded-lg border px-3 py-2 text-sm font-medium transition-colors',
                account === a ? 'border-primary bg-accent text-primary' : 'border-input hover:bg-accent',
              )}
            >
              {FINANCE_ACCOUNT_LABELS[a]}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-1">
        <Label>Payment method</Label>
        <Select
          value={paymentMethod}
          onValueChange={(v) =>
            form.setValue('paymentMethod', (v as CreateFinanceTransactionInput['paymentMethod']) ?? 'cash')
          }
        >
          <SelectTrigger className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {FINANCE_PAYMENT_METHODS.map((m) => (
              <SelectItem key={m} value={m}>
                {FINANCE_PAYMENT_METHOD_LABELS[m] ?? m}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-1">
        <Label>Branch (optional)</Label>
        <Select
          value={branchId ?? '__none__'}
          onValueChange={(v) => form.setValue('branchId', v === '__none__' ? null : ((v as string) ?? null))}
        >
          <SelectTrigger className="w-full">
            <SelectValue placeholder={headType === 'expense' ? 'Select a branch' : 'Company-wide'} />
          </SelectTrigger>
          <SelectContent>
            {headType !== 'expense' && <SelectItem value="__none__">Company-wide</SelectItem>}
            {branches.map((b) => (
              <SelectItem key={b.id} value={b.id}>
                {b.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Not asked for on a new entry. Kept only for correcting an entry that
          already carries one (AI capture saves the bill's invoice number). */}
      {entry?.referenceNo && (
        <div className="space-y-1">
          <Label>Reference (optional)</Label>
          <Input placeholder="Cheque no, invoice no, transfer reference" {...form.register('referenceNo')} />
        </div>
      )}

      <div className="space-y-1">
        <Label>Notes (optional)</Label>
        <Textarea rows={2} placeholder="Anything an approver should know" {...form.register('notes')} />
      </div>

      {entry ? (
        <div className="space-y-2">
          <Label>Photo</Label>
          <AttachmentGallery
            attachments={photos}
            title={`${entry.txnNo} receipt`}
            emptyText="No photo was captured with this entry."
          />
        </div>
      ) : (
        <PhotoCapture
          entity="finance_transaction"
          value={photos}
          onChange={setPhotoField}
          label="Receipt photo"
          required
          boxed
          disabled={mut.isPending}
          hint="Photograph the receipt, bill or transfer slip that backs this entry."
          error={errors.attachmentIds?.message}
        />
      )}

      {duplicateWarning && (
        <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm dark:border-amber-900 dark:bg-amber-950/40">
          <TriangleAlert className="mt-0.5 h-4 w-4 flex-shrink-0 text-amber-600 dark:text-amber-400" />
          <div className="flex-1 space-y-2">
            <p className="text-amber-900 dark:text-amber-200">
              This matches <span className="font-mono">{duplicateWarning.match.voucherNo}</span> —{' '}
              {duplicateWarning.match.ledgerHeadName}, already posted from Branch Income for{' '}
              {duplicateWarning.match.entryDate} at the same amount. If this is a genuinely separate
              transaction that happens to coincide, create it anyway.
            </p>
            <div className="flex gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setDuplicateWarning(null)}>
                Cancel
              </Button>
              <Button type="button" size="sm" disabled={mut.isPending} onClick={() => void createAnyway()}>
                {mut.isPending ? 'Creating…' : 'Create anyway'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {checkEnabled && (preflight.unverified || preflight.restriction) ? (
        <RestrictionPanel
          preflight={preflight}
          token={token ?? ''}
          request={
            approvalType && settledAmount !== null
              ? {
                  type: approvalType,
                  date: businessDate ?? businessDateStr(),
                  ledgerHeadId,
                  amount: settledAmount,
                  description: description?.trim() || undefined,
                  branchId: branchId ?? null,
                }
              : null
          }
          note={
            approvalType && settledAmount === null
              ? 'Enter the amount first — an approval covers one head, date and amount.'
              : preflight.restriction?.severity === 'approved'
                ? 'The approval covers this head, date and amount. Changing any of them needs a new one.'
                : undefined
          }
        />
      ) : (
        refused && <RestrictionNotice restriction={refused} />
      )}

      {entry?.status === 'rejected' && financeCanReview(user?.role) ? (
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button type="submit" variant="outline" size="lg" className="flex-1" disabled={mut.isPending || restricted}>
            {mut.isPending ? 'Saving…' : 'Save correction'}
          </Button>
          <Button
            type="button"
            size="lg"
            className="flex-1"
            disabled={mut.isPending || restricted}
            onClick={() => void form.handleSubmit((d) => save(d, true))()}
          >
            <Send className="h-3.5 w-3.5" />
            Save and resubmit
          </Button>
        </div>
      ) : (
        <Button type="submit" size="lg" className="w-full" disabled={mut.isPending || restricted}>
          {mut.isPending ? 'Saving…' : 'Save'}
        </Button>
      )}
    </form>
  );
}
