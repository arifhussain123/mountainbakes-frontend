'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import type { AdminProductionFigure, AdminProductionStockRow } from '@mb/shared';
import { useAuth } from '@/hooks/useAuth';
import { useRequestId } from '@/hooks/useRequestId';
import { useSaveAdminProductionStock } from '@/lib/queries';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';

/** The figures an admin may set, and which way each one moves the closing stock. */
const FIELDS: { key: AdminProductionFigure; label: string; sign: 1 | -1; signed?: boolean }[] = [
  { key: 'preparedToday', label: 'Received (prepared)', sign: 1 },
  { key: 'demandFulfilled', label: 'Issued to branches', sign: -1 },
  { key: 'soldToday', label: 'Issued as sale', sign: -1 },
  { key: 'adjustment', label: 'Adjustments (+ or −)', sign: 1, signed: true },
];

const clean = (raw: string, signed?: boolean) =>
  (signed && raw.trim().startsWith('-') ? '-' : '') + raw.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
const num = (raw: string) => parseInt(raw, 10) || 0;

/**
 * Admin → Production Stock → Edit. One product's figures for one day, typed as
 * they should read. Only the figures that were changed are sent, so an edit can
 * not undo a sale or delivery that landed while the popup was open.
 */
export function EditProductionStockModal({ row, date, onClose }: {
  row: AdminProductionStockRow;
  date: string;
  onClose: () => void;
}) {
  const save = useSaveAdminProductionStock(useAuth().token ?? '');
  const request = useRequestId();
  const [draft, setDraft] = useState<Record<AdminProductionFigure, string>>({
    preparedToday: String(row.preparedToday),
    demandFulfilled: String(row.demandFulfilled),
    soldToday: String(row.soldToday),
    adjustment: String(row.adjustment),
  });
  const [reason, setReason] = useState('');
  const [confirming, setConfirming] = useState(false);

  const changes = FIELDS.filter((f) => num(draft[f.key]) !== row[f.key]);
  const closing = row.balance + changes.reduce((sum, f) => sum + f.sign * (num(draft[f.key]) - row[f.key]), 0);
  const valid = changes.length > 0 && !!reason.trim();

  async function onSave() {
    if (!valid) return;
    const body = {
      productId: row.productId,
      date,
      reason: reason.trim(),
      ...Object.fromEntries(changes.map((f) => [f.key, num(draft[f.key])])),
    };
    try {
      const res = await save.mutateAsync({ ...body, requestId: request.idFor(body) });
      request.done();
      if (res.applied) toast.success(`${row.productName}: closing ${res.before.balance} → ${res.after.balance}`);
      else toast.info('Nothing to change. Those figures already match.');
      onClose();
    } catch (err) {
      setConfirming(false);
      toast.error(err instanceof Error ? err.message : 'Failed to save stock');
    }
  }

  return (
    <Dialog open onOpenChange={(o) => { if (!o && !save.isPending) onClose(); }}>
      <DialogContent mobile="fullscreen" className="md:max-w-lg">
        <DialogHeader>
          <DialogTitle>{confirming ? 'Confirm changes' : 'Edit Stock'}: {row.productName}</DialogTitle>
          <DialogDescription>
            <span className="font-mono text-xs">{row.stockCode}</span>
            {row.categoryName ? ` · ${row.categoryName}` : ''} · {date}
          </DialogDescription>
        </DialogHeader>

        {confirming ? (
          <div className="space-y-2 text-sm">
            <ul className="space-y-1 rounded-lg border bg-muted/30 p-2.5 tabular-nums">
              {changes.map((f) => <li key={f.key}>{f.label}: {row[f.key]} → {num(draft[f.key])}</li>)}
              <li className="font-semibold">Closing: {row.balance} → {closing}</li>
            </ul>
            <p><span className="text-muted-foreground">Reason:</span> {reason.trim()}</p>
            {closing < 0 && <p className="text-amber-700 dark:text-amber-400">This leaves the stock below zero.</p>}
          </div>
        ) : (
          <div className="max-h-[65dvh] space-y-4 overflow-y-auto pr-1">
            <dl className="grid grid-cols-3 gap-2 rounded-lg border bg-muted/30 p-2.5 text-sm">
              {([['Opening', row.openingStock], ['Returned', row.returnedIn], ['Closing', closing]] as const).map(([label, value]) => (
                <div key={label}>
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className={cn('font-semibold tabular-nums', value < 0 && 'text-red-600 dark:text-red-400')}>{value}</dd>
                </div>
              ))}
            </dl>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {FIELDS.map((f) => (
                <div key={f.key} className="space-y-1">
                  <Label htmlFor={`pool-edit-${f.key}`}>{f.label}</Label>
                  <Input
                    id={`pool-edit-${f.key}`}
                    inputMode={f.signed ? 'text' : 'numeric'}
                    value={draft[f.key]}
                    onChange={(e) => setDraft((d) => ({ ...d, [f.key]: clean(e.target.value, f.signed) }))}
                    className={cn('text-base tabular-nums sm:text-sm', num(draft[f.key]) !== row[f.key] && 'border-primary')}
                  />
                </div>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              Opening is the previous day&apos;s closing, so correct it on the day it went wrong. Returned comes from Return Stock.
            </p>
            <div className="space-y-1">
              <Label htmlFor="pool-edit-reason">Reason (required)</Label>
              <Textarea id="pool-edit-reason" rows={2} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} placeholder="Why is this changing?" />
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={confirming ? () => setConfirming(false) : onClose} disabled={save.isPending}>
            {confirming ? 'Back' : 'Cancel'}
          </Button>
          <Button onClick={confirming ? () => void onSave() : () => setConfirming(true)} disabled={!valid || save.isPending}>
            {save.isPending ? 'Saving…' : confirming ? 'Confirm and save' : 'Continue'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
