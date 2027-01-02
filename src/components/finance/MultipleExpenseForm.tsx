'use client';

import { useRef, useState } from 'react';
import { useFieldArray, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import { Plus, Trash2 } from 'lucide-react';
import {
  businessDateStr,
  CreateExpenseBatchSchema,
  EXPENSE_BATCH_MAX_ITEMS,
  FINANCE_ACCOUNT_LABELS,
  FINANCE_PAYMENT_METHOD_LABELS,
  FINANCE_PAYMENT_METHODS,
  financeCanReview,
  type Attachment,
  type CreateExpenseBatchInput,
  type FinanceTransaction,
  type Restriction,
} from '@mb/shared';
import { useAuth } from '@/hooks/useAuth';
import { useBranches } from '@/lib/queries';
import { useFinanceMutation, useLedgerHeads } from '@/lib/finance';
import { restrictionFromError, useRestrictionCheck } from '@/lib/restrictions';
import { ApiError } from '@/utils/api';
import { RestrictionNotice, RestrictionPanel } from '@/components/shared/RestrictionNotice';
import { PhotoCapture } from '@/components/shared/PhotoCapture';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { expenseBranches } from './FinanceEntryForm';
import { Money } from './finance-ui';

const METHOD_ITEMS = FINANCE_PAYMENT_METHODS.map((m) => ({ value: m, label: FINANCE_PAYMENT_METHOD_LABELS[m] ?? m }));

const blankItem = () => ({ ledgerHeadId: '', description: '', amount: undefined as unknown as number });

function newKey(): string {
  const random =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  return `expense-batch-${random}`;
}

/** The receipt was already attached to a saved entry, so this batch (or part of it) is in the list. */
function isReceiptUsed(err: unknown): boolean {
  return (
    err instanceof ApiError &&
    err.status === 409 &&
    (err.details as { code?: unknown } | undefined)?.code === 'attachment_unavailable'
  );
}

/**
 * Multiple Entry — several expenses that share a date, account, method, branch,
 * notes and receipt, keyed as rows of ledger head, description and amount.
 *
 * One request saves them all or none (`/entries/batch`), each as its own draft
 * with its own number; from there they are viewed, submitted and approved one
 * by one like any other entry.
 */
export function MultipleExpenseForm({ onSuccess }: { onSuccess?: () => void }) {
  const { token, user } = useAuth();
  const branchesQ = useBranches(token ?? '');
  const headsQ = useLedgerHeads();
  const mut = useFinanceMutation<{ entries: FinanceTransaction[] }>();
  const [photos, setPhotos] = useState<Attachment[]>([]);
  const [refused, setRefused] = useState<Restriction | null>(null);
  /** The key belongs to one exact batch: a retry reuses it, an edited batch gets a new one. */
  const attempt = useRef<{ body: string; key: string } | null>(null);

  const form = useForm<CreateExpenseBatchInput>({
    resolver: zodResolver(CreateExpenseBatchSchema),
    defaultValues: {
      businessDate: businessDateStr(),
      items: [blankItem()],
      account: 'cash',
      paymentMethod: 'cash',
      branchId: null,
      notes: '',
      attachmentIds: [],
    },
  });
  const { control, register, setValue } = form;
  const errors = form.formState.errors;
  const items = useFieldArray({ control, name: 'items' });
  const [businessDate, account, paymentMethod, branchId, rows] = useWatch({
    control,
    name: ['businessDate', 'account', 'paymentMethod', 'branchId', 'items'],
  });

  const headItems = (headsQ.data ?? [])
    .filter((h) => h.type === 'expense')
    .map((h) => ({ value: h.id, label: h.groupName ? `${h.name} · ${h.groupName}` : h.name }));
  const branchItems = expenseBranches(branchesQ.data ?? []).map((b) => ({ value: b.id, label: b.name }));
  // Added in paisa, so many decimal amounts cannot drift.
  const total = rows.reduce((sum, r) => sum + (r.amount > 0 ? Math.round(r.amount * 100) : 0), 0) / 100;

  // An Admin approval covers one head, date and amount, so it cannot be asked
  // for here. What can refuse an expense is its date, which every row shares, so
  // one head stands for them all; the server still checks each row on save.
  const ledgerHeadId = rows.find((r) => r.ledgerHeadId)?.ledgerHeadId ?? '';
  const checkEnabled = !!ledgerHeadId && !!businessDate;
  const preflight = useRestrictionCheck(token ?? '', 'finance-entry', { ledgerHeadId, businessDate }, checkEnabled);
  const restricted = checkEnabled && !preflight.allowed;

  async function save(data: CreateExpenseBatchInput) {
    if (restricted || mut.isPending) return;
    setRefused(null);
    const body = JSON.stringify(data);
    if (attempt.current?.body !== body) attempt.current = { body, key: newKey() };
    try {
      const { entries } = await mut.mutateAsync({
        path: '/api/finance/income/entries/batch',
        body: data,
        headers: { 'Idempotency-Key': attempt.current.key },
      });
      const n = entries.length;
      toast.success(
        `${n} ${n === 1 ? 'expense' : 'separate expenses'} saved — ${
          financeCanReview(user?.role)
            ? 'open each with View to submit it for approval'
            : 'the Accountant will check and submit them for approval'
        }`,
      );
      onSuccess?.();
    } catch (err) {
      const restriction = restrictionFromError(err);
      if (restriction) {
        setRefused(restriction);
        preflight.refetch();
        return;
      }
      toast.error(
        isReceiptUsed(err)
          ? 'This receipt photo is already on a saved entry. Check the list — these expenses may already be saved.'
          : err instanceof Error
            ? err.message
            : 'Could not save these expenses',
      );
    }
  }

  return (
    <form onSubmit={(e) => void form.handleSubmit(save)(e)} className="space-y-4" noValidate>
      <div className="space-y-1">
        <Label htmlFor="multi-date">Business date</Label>
        <Input id="multi-date" type="date" {...register('businessDate')} />
        {errors.businessDate && <p className="text-xs text-destructive">{errors.businessDate.message}</p>}
      </div>

      <div className="space-y-2">
        <Label>Expense items</Label>
        <div className="overflow-hidden rounded-lg border">
          <div className="hidden grid-cols-[minmax(0,1fr)_minmax(0,1fr)_8.5rem_2.25rem] gap-2 border-b bg-muted px-3 py-2 text-xs font-medium text-muted-foreground md:grid">
            <span>Ledger head</span>
            <span>Description</span>
            <span>Amount</span>
            <span className="sr-only">Action</span>
          </div>
          <ul className="divide-y">
            {items.fields.map((field, i) => {
              const rowErrors = errors.items?.[i];
              return (
                <li
                  key={field.id}
                  className="grid grid-cols-[minmax(0,1fr)_2.25rem] gap-2 p-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_8.5rem_2.25rem]"
                >
                  <div className="col-span-2 min-w-0 space-y-1 md:col-span-1">
                    <Select
                      items={headItems}
                      value={rows[i]?.ledgerHeadId ?? ''}
                      onValueChange={(v) =>
                        setValue(`items.${i}.ledgerHeadId`, (v as string) ?? '', { shouldValidate: true })
                      }
                    >
                      <SelectTrigger
                        className="w-full"
                        aria-label={`Ledger head, item ${i + 1}`}
                        aria-invalid={!!rowErrors?.ledgerHeadId}
                      >
                        <SelectValue placeholder={headsQ.isLoading ? 'Loading…' : 'Select a ledger head'} />
                      </SelectTrigger>
                      <SelectContent>
                        {headItems.map((h) => (
                          <SelectItem key={h.value} value={h.value}>
                            {h.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {rowErrors?.ledgerHeadId && (
                      <p className="text-xs text-destructive">{rowErrors.ledgerHeadId.message}</p>
                    )}
                  </div>
                  <div className="col-span-2 space-y-1 md:col-span-1">
                    <Input
                      aria-label={`Description, item ${i + 1}`}
                      aria-invalid={!!rowErrors?.description}
                      placeholder="e.g. Office rent"
                      {...register(`items.${i}.description`)}
                    />
                    {rowErrors?.description && (
                      <p className="text-xs text-destructive">{rowErrors.description.message}</p>
                    )}
                  </div>
                  <div className="space-y-1">
                    <Input
                      type="number"
                      min={0}
                      step="0.01"
                      inputMode="decimal"
                      aria-label={`Amount, item ${i + 1}`}
                      aria-invalid={!!rowErrors?.amount}
                      placeholder="0.00"
                      {...register(`items.${i}.amount`, { valueAsNumber: true })}
                    />
                    {rowErrors?.amount && <p className="text-xs text-destructive">{rowErrors.amount.message}</p>}
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Delete item ${i + 1}`}
                    title={items.fields.length === 1 ? 'At least one expense is needed' : 'Delete'}
                    disabled={items.fields.length === 1 || mut.isPending}
                    onClick={() => items.remove(i)}
                    className="text-muted-foreground hover:text-destructive"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </li>
              );
            })}
          </ul>
          <div className="flex items-center justify-between gap-2 border-t bg-muted px-3 py-2 text-sm font-semibold">
            <span>
              Total · {items.fields.length} {items.fields.length === 1 ? 'item' : 'items'}
            </span>
            <span data-testid="multi-total">
              <Money value={total} />
            </span>
          </div>
        </div>
        <Button
          type="button"
          variant="outline"
          disabled={items.fields.length >= EXPENSE_BATCH_MAX_ITEMS || mut.isPending}
          onClick={() => items.append(blankItem())}
        >
          <Plus className="mr-1.5 h-4 w-4" />
          Add Items
        </Button>
        {items.fields.length >= EXPENSE_BATCH_MAX_ITEMS && (
          <p className="text-xs text-muted-foreground">
            At most {EXPENSE_BATCH_MAX_ITEMS} expenses can be saved at once. Save these, then start another.
          </p>
        )}
      </div>

      <div className="space-y-2">
        <Label>Account</Label>
        <div className="grid grid-cols-2 gap-2">
          {(['cash', 'bank'] as const).map((a) => (
            <button
              key={a}
              type="button"
              aria-pressed={account === a}
              onClick={() => setValue('account', a)}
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
          items={METHOD_ITEMS}
          value={paymentMethod}
          onValueChange={(v) => setValue('paymentMethod', (v as CreateExpenseBatchInput['paymentMethod']) ?? 'cash')}
        >
          <SelectTrigger className="w-full" aria-label="Payment method">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {METHOD_ITEMS.map((m) => (
              <SelectItem key={m.value} value={m.value}>
                {m.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-1">
        <Label>Branch (optional)</Label>
        <Select items={branchItems} value={branchId ?? ''} onValueChange={(v) => setValue('branchId', (v as string) || null)}>
          <SelectTrigger className="w-full" aria-label="Branch">
            <SelectValue placeholder="Select a branch" />
          </SelectTrigger>
          <SelectContent>
            {branchItems.map((b) => (
              <SelectItem key={b.value} value={b.value}>
                {b.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-1">
        <Label htmlFor="multi-notes">Notes (optional)</Label>
        <Textarea id="multi-notes" rows={2} placeholder="Anything an approver should know" {...register('notes')} />
        {errors.notes && <p className="text-xs text-destructive">{errors.notes.message}</p>}
      </div>

      <PhotoCapture
        entity="finance_transaction"
        value={photos}
        onChange={(next) => {
          setPhotos(next);
          setValue('attachmentIds', next.map((a) => a.id), { shouldValidate: true });
        }}
        label="Receipt photo"
        required
        boxed
        disabled={mut.isPending}
        hint="The same receipt is attached to every expense above."
        error={errors.attachmentIds?.message}
      />

      {checkEnabled && (preflight.unverified || preflight.restriction) ? (
        <RestrictionPanel
          preflight={preflight}
          token={token ?? ''}
          note={
            preflight.restriction?.requiresAdminApproval
              ? 'An approval covers one expense. Use Single Entry to ask for it and save each expense.'
              : undefined
          }
        />
      ) : (
        refused && <RestrictionNotice restriction={refused} />
      )}

      <Button type="submit" size="lg" className="w-full" disabled={mut.isPending || restricted}>
        {mut.isPending ? 'Saving…' : 'Save All Expenses'}
      </Button>
    </form>
  );
}
