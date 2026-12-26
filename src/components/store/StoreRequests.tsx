'use client';

import { useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Check } from 'lucide-react';
import type { StoreCount, StoreReorder, StoreRequestDecisionInput } from '@mb/shared';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { Card, Field, RequestPill, errorMessage, fd, fdt, num, packs, qty, rs } from './parts';

/**
 * Orders and stock counts already sent: what was asked, and Admin's answer.
 * Admin approves or rejects here; the sender can only take a waiting one back.
 */

type Request = StoreReorder | StoreCount;
type Decision = StoreRequestDecisionInput['decision'];

const refOf = (r: Request) => ('orderNo' in r ? r.orderNo : r.countNo);
const DONE: Record<Decision, string> = { approved: 'approved', rejected: 'rejected', cancelled: 'cancelled' };

export function RequestList({ title, empty, rows, isAdmin, pending, onDecide, after }: {
  title: string;
  empty: string;
  rows: Request[];
  isAdmin: boolean;
  pending: boolean;
  /** What can be done with one that was decided. */
  after?: (r: Request) => ReactNode;
  onDecide: (id: string, input: StoreRequestDecisionInput, done: { onSuccess: () => void; onError: (e: unknown) => void }) => void;
}) {
  const [ask, setAsk] = useState<{ r: Request; decision: Decision } | null>(null);
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);
  const isCount = !!ask && 'countNo' in ask.r;
  const changes = ask && 'countNo' in ask.r ? ask.r.lines.filter((l) => l.countedQty !== l.systemQty).length : 0;
  const noReason = ask?.decision === 'rejected' && !note.trim();

  const open = (r: Request, decision: Decision) => { setAsk({ r, decision }); setNote(''); setTried(false); };
  const confirm = () => {
    if (!ask) return;
    if (noReason) { setTried(true); return; }
    const { r, decision } = ask;
    onDecide(r.id, { decision, note: note.trim() || null }, {
      onSuccess: () => { toast.success(`${refOf(r)} ${DONE[decision]}.`); setAsk(null); },
      onError: (e) => toast.error(errorMessage(e)),
    });
  };

  return (
    <section className="flex min-w-0 flex-col gap-3">
      <h2 className="text-xl font-bold">{title}</h2>
      {rows.length === 0 ? <p className="text-[15px] text-muted-foreground">{empty}</p> : rows.map((r) => (
        <Card key={r.id} className="p-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <b className="text-lg">{refOf(r)}</b>
              <p className="text-sm text-muted-foreground">{r.createdByName ?? '—'}, {fdt(r.createdAt)}</p>
            </div>
            <RequestPill status={r.status} />
          </div>
          <ul className="mt-3 divide-y divide-border border-t border-border">
            {'orderNo' in r ? r.lines.map((l) => (
              <li key={l.id} className="flex flex-wrap justify-between gap-x-4 py-2 text-[15px]">
                <span><b>{l.itemName}</b>, {packs(l.packages, l.packageName, l.packageQty, l.unit)}{l.supplierName ? <span className="text-muted-foreground"> from {l.supplierName}</span> : null}</span>
                <span className="tabular-nums">{l.price === null ? 'No price yet' : rs(l.amount)}</span>
              </li>
            )) : <CountLines c={r} />}
          </ul>
          {'orderNo' in r && <p className="flex justify-between border-t border-border pt-2 font-bold"><span>Total</span><span className="tabular-nums">{rs(r.totalAmount)}</span></p>}
          {('orderNo' in r ? r.note : r.reason) && <p className="mt-2 text-sm text-muted-foreground">{'orderNo' in r ? `Note: ${r.note}` : `Reason: ${r.reason}`}</p>}
          {r.decidedAt && r.status !== 'pending' && (
            <p className="mt-2 text-sm text-muted-foreground">{r.decidedByName ?? 'Admin'}, {fd(r.decidedAt)}{r.decisionNote ? `: ${r.decisionNote}` : ''}</p>
          )}
          {after?.(r)}
          {r.status === 'pending' && (
            <div className="mt-4 flex flex-wrap gap-2.5">
              {isAdmin ? (
                <>
                  <Button size="sm" disabled={pending} onClick={() => open(r, 'approved')}><Check className="mr-1.5 h-4 w-4" />Approve</Button>
                  <Button size="sm" variant="outline" disabled={pending} onClick={() => open(r, 'rejected')}>Reject</Button>
                </>
              ) : (
                <Button size="sm" variant="outline" disabled={pending} onClick={() => open(r, 'cancelled')}>Take it back</Button>
              )}
            </div>
          )}
        </Card>
      ))}

      {ask && (
        <Dialog open onOpenChange={(o) => !o && !pending && setAsk(null)}>
          <DialogContent className="md:max-w-[520px]">
            <DialogHeader>
              <DialogTitle>{ask.decision === 'approved' ? 'Approve' : ask.decision === 'rejected' ? 'Reject' : 'Take back'} {refOf(ask.r)}?</DialogTitle>
              <DialogDescription>
                {ask.decision !== 'approved' ? 'Stock does not change.'
                  : !isCount ? 'The Store can place this order. Stock goes up when the delivery is received.'
                    : changes ? `The stock of ${changes === 1 ? '1 item' : `${changes} items`} changes by the difference that was counted.`
                      : 'Everything matched, so stock does not change.'}
              </DialogDescription>
            </DialogHeader>
            <Field label={ask.decision === 'rejected' ? 'Reason the Store will see' : 'Note'} required={ask.decision === 'rejected'} optional={ask.decision !== 'rejected'}
              error={tried && noReason ? 'Give the Store a reason.' : null}>
              <Textarea rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
            <DialogFooter>
              <Button variant="outline" disabled={pending} onClick={() => setAsk(null)}>Go back</Button>
              <Button disabled={pending} onClick={confirm}>{pending ? 'Saving…' : ask.decision === 'approved' ? 'Approve' : ask.decision === 'rejected' ? 'Reject' : 'Take it back'}</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}

/** The differences; the lines that matched are only counted. */
function CountLines({ c }: { c: StoreCount }) {
  const off = c.lines.filter((l) => l.countedQty !== l.systemQty);
  const same = c.lines.length - off.length;
  return (
    <>
      {off.map((l) => {
        const d = Math.round((l.countedQty - l.systemQty) * 1000) / 1000;
        return (
          <li key={l.id} className="flex flex-wrap justify-between gap-x-4 py-2 text-[15px]">
            <span><b>{l.itemName}</b>, counted {qty(l.countedQty, l.unit)}, system said {num(l.systemQty)}{l.adjNo ? <span className="text-muted-foreground"> ({l.adjNo})</span> : null}</span>
            <span className={d < 0 ? 'font-semibold text-red-700 dark:text-red-400' : 'font-semibold text-emerald-700 dark:text-emerald-400'}>
              {qty(Math.abs(d), l.unit)} {d < 0 ? 'missing' : 'extra'}, {rs(Math.abs(l.diffValue))}
            </span>
          </li>
        );
      })}
      {same > 0 && <li className="py-2 text-[15px] text-muted-foreground">{same === 1 ? '1 item matches' : `${same} items match`}</li>}
    </>
  );
}
