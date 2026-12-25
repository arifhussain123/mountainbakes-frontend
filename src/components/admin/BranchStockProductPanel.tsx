'use client';

import { RotateCcw, Save, Trash2 } from 'lucide-react';
import type { StockRow } from '@mb/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { COLUMNS, num, type Draft, type FigureKey } from './AdminBranchStockPage';

/**
 * One product's figures, opened from the Branch Stock Control table. It edits
 * the row's own draft, so closing it keeps the edit waiting in the table.
 */
export function BranchStockProductPanel({
  row, draft, dirty, error, branchName, date, reason, busy, saving,
  onReason, onField, onSave, onUndo, onDelete, onClose,
}: {
  row: StockRow | null;
  draft: Draft | null;
  dirty: boolean;
  error: string | null;
  branchName: string;
  date: string;
  reason: string;
  busy: boolean;
  saving: boolean;
  onReason: (v: string) => void;
  onField: (row: StockRow, key: FigureKey, raw: string) => void;
  onSave: (row: StockRow) => void;
  onUndo: (row: StockRow) => void;
  onDelete: (row: StockRow) => void;
  onClose: () => void;
}) {
  return (
    <Sheet open={!!row} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="gap-0 overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-[430px]">
        {row && draft && (
          <>
            <SheetHeader className="gap-3 p-5 pr-14">
              <SheetTitle className="text-2xl font-bold leading-tight">{row.productName}</SheetTitle>
              <SheetDescription>
                <span className="font-mono text-xs">{row.stockCode}</span> · {branchName} · {date}
              </SheetDescription>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={() => onSave(row)} disabled={!dirty || busy}>
                  <Save className="mr-1.5 h-3.5 w-3.5" />{saving ? 'Saving…' : 'Save'}
                </Button>
                <Button size="sm" variant="outline" onClick={() => onUndo(row)} disabled={!dirty || busy}>
                  <RotateCcw className="mr-1.5 h-3.5 w-3.5" />Undo
                </Button>
                <Button size="sm" variant="outline" onClick={() => onDelete(row)} disabled={busy}>
                  <Trash2 className="mr-1.5 h-3.5 w-3.5 text-destructive" />Delete
                </Button>
              </div>
            </SheetHeader>

            <section className="space-y-3 border-t px-5 py-4">
              <h3 className="text-[15px] font-bold">Stock figures</h3>
              <div className="grid grid-cols-2 gap-3">
                {COLUMNS.map((c) => (
                  <div key={c.key} className="space-y-1">
                    <Label htmlFor={`panel-${c.key}`}>{c.label}</Label>
                    <Input
                      id={`panel-${c.key}`}
                      type="text"
                      inputMode={c.signed ? 'text' : 'numeric'}
                      value={draft[c.key]}
                      onChange={(e) => onField(row, c.key, e.target.value)}
                      disabled={busy}
                      className={cn('text-base tabular-nums md:text-sm', c.key === 'balance' && 'font-semibold', num(draft[c.key]) !== row[c.key] && 'border-primary')}
                    />
                  </div>
                ))}
              </div>
              {error ? (
                <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-[13px] font-medium text-destructive">{error}</p>
              ) : dirty ? (
                <p className="rounded-lg bg-amber-50 px-3 py-2 text-[13px] font-medium text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
                  {num(draft.balance) === row.balance ? `Balance stays ${row.balance}` : `Balance changes from ${row.balance} to ${num(draft.balance)}`}
                </p>
              ) : null}
              <p className="text-xs text-muted-foreground">Balance = Opening + New − Sold − Returned + Adjustment</p>
            </section>

            <section className="space-y-1 border-t px-5 py-4">
              <Label htmlFor="panel-reason">Reason (optional)</Label>
              <Textarea id="panel-reason" value={reason} maxLength={300} onChange={(e) => onReason(e.target.value)} placeholder="Why is this changing?" />
              <p className="text-xs text-muted-foreground">The branch sees this in its notification.</p>
            </section>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
