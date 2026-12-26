'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Check, Printer } from 'lucide-react';
import type { StorePlanItem } from '@mb/shared';
import { EmptyState } from '@/components/shared/EmptyState';
import { PrintPortal } from '@/components/shared/PrintPortal';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useDocumentPrint } from '@/hooks/useDocumentPrint';
import { newSubmissionKey, useDecideStoreCount, useInvalidateStore, useSendStoreCount, useStoreCounts, useStorePlan, useStoreStock } from '@/lib/store';
import { cn } from '@/lib/utils';
import {
  Card, ErrorBlock, Field, Meter, Pill, Segmented, StorePage, errorMessage, fd, inputCls, plural, qty, rs, titleCase, useStoreSession,
} from './parts';
import { allowsFraction, countResult } from './plan-model';
import { StorePrintSheet } from './StorePrintSheet';
import { RequestList } from './StoreRequests';

/**
 * Stock count (Figma: "Stock count"). The keeper types what is on the shelf next
 * to what the system says. Sending it asks Admin; only an approved count
 * changes stock. What is typed is kept on this device until it is sent, so a
 * closed tab does not lose half a count.
 */

const REASONS = ['Weighing difference', 'Damaged or spilled', 'Expired', 'Not written down', 'Other'];
const DRAFT = 'mb.store.count';

function readDraft(day: string): Record<string, string> {
  try {
    const d = JSON.parse(window.localStorage.getItem(DRAFT) ?? 'null') as { day?: string; typed?: Record<string, string> } | null;
    return d?.day === day && d.typed ? d.typed : {};
  } catch {
    return {}; // Storage blocked or damaged: start with an empty count.
  }
}

export function StoreCountPage() {
  const session = useStoreSession();
  const { token, can, today } = session;
  const planQ = useStorePlan(token);
  const stockQ = useStoreStock(token, today, today);
  const sentQ = useStoreCounts(token);
  const sendM = useSendStoreCount(token);
  const decideM = useDecideStoreCount(token);
  const refresh = useInvalidateStore();
  const { printing, print } = useDocumentPrint();

  const [typed, setTyped] = useState<Record<string, string>>({});
  const [show, setShow] = useState<'all' | 'left'>('all');
  const [q, setQ] = useState('');
  const [reason, setReason] = useState('');
  const [other, setOther] = useState('');
  const [tried, setTried] = useState(false);
  const keyRef = useRef<{ key: string; sig: string } | null>(null);

  useEffect(() => {
    const restore = () => { if (today) setTyped(readDraft(today)); };
    restore();
  }, [today]);
  const save = (next: Record<string, string>) => {
    setTyped(next);
    try { window.localStorage.setItem(DRAFT, JSON.stringify({ day: today, typed: next })); } catch { /* storage blocked: kept on this page only */ }
  };

  const items = useMemo(() => [...(planQ.data?.items ?? [])].sort((a, b) => a.name.localeCompare(b.name)), [planQ.data]);
  const unitCost = useMemo(() => new Map((stockQ.data?.rows ?? []).map((r) => [r.id, r.availableQty > 0 ? r.stockValue / r.availableQty : r.unitPrice ?? 0])), [stockQ.data]);
  const result = (p: StorePlanItem) => countResult(typed[p.itemId] ?? '', p.availableQty, !allowsFraction(p.baseUnit));
  const rows = items.map((p) => ({ p, r: result(p) }));
  const counted = rows.filter((x) => x.r.state !== 'none');
  const bad = counted.filter((x) => x.r.state === 'bad');
  const off = counted.filter((x) => x.r.state === 'missing' || x.r.state === 'extra');
  const valueOf = (state: 'missing' | 'extra') => off.filter((x) => x.r.state === state).reduce((a, x) => a + Math.abs(x.r.diff) * (unitCost.get(x.p.itemId) ?? 0), 0);
  const why = reason === 'Other' ? other.trim() : reason;
  const term = q.trim().toLowerCase();
  const shown = rows.filter((x) => (show === 'all' || x.r.state === 'none') && (!term || `${x.p.name} ${x.p.itemCode} ${x.p.itemNo}`.toLowerCase().includes(term)));

  const send = () => {
    if (bad.length || (off.length && !why)) { setTried(true); return; }
    const input = {
      reason: off.length ? why : null,
      lines: counted.map(({ p }) => ({ itemId: p.itemId, countedQty: Number(typed[p.itemId]), systemQty: p.availableQty })),
    };
    const sig = JSON.stringify(input);
    if (!keyRef.current || keyRef.current.sig !== sig) keyRef.current = { key: newSubmissionKey(), sig };
    sendM.mutate({ input, key: keyRef.current.key }, {
      onSuccess: (c) => {
        keyRef.current = null;
        save({}); setReason(''); setOther(''); setTried(false);
        toast.success(can('plan.approve') ? `${c.countNo} saved. Approve it below.` : `${c.countNo} sent to Admin.`);
      },
      // The usual refusal is stock that moved meanwhile: show the new figures.
      onError: (e) => { toast.error(errorMessage(e)); void refresh(); },
    });
  };

  const pill = (p: StorePlanItem) => {
    const r = result(p);
    if (r.state === 'none') return <Pill tone="muted">Not counted</Pill>;
    if (r.state === 'bad') return <Pill tone="red">{allowsFraction(p.baseUnit) ? 'Check the number' : 'Whole number only'}</Pill>;
    if (r.state === 'match') return <Pill tone="green">Matches</Pill>;
    return <Pill tone={r.state === 'missing' ? 'red' : 'amber'}>{qty(Math.abs(r.diff), p.baseUnit)} {r.state}</Pill>;
  };

  return (
    <StorePage
      session={session}
      subtitle="Count the shelf and type what you find"
      needs="plan"
      actions={<Button variant="outline" disabled={!items.length} onClick={() => print()}><Printer className="mr-1.5 h-4 w-4" />Print count sheet</Button>}
    >
      {planQ.isError ? (
        <ErrorBlock error={planQ.error} onRetry={() => void planQ.refetch()} />
      ) : !planQ.data ? (
        <Skeleton className="h-80 rounded-2xl" />
      ) : items.length === 0 ? (
        <EmptyState title="No dry items yet" description="Add items first, then count them." className="bg-card" />
      ) : (
        <div className="grid items-start gap-5 min-[1100px]:grid-cols-[minmax(0,1fr)_340px]">
          <div className="flex min-w-0 flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or code" aria-label="Find an item" className={cn(inputCls(), 'sm:max-w-xs')} />
              <Segmented<'all' | 'left'> value={show} onChange={setShow}
                options={[{ value: 'all', label: `All ${items.length}` }, { value: 'left', label: `Still to count ${items.length - counted.length}` }]} />
            </div>
            <Card className="overflow-hidden">
              <table className="w-full border-collapse text-[15px] max-md:block">
                <thead className="max-md:hidden">
                  <tr>{['Item', 'System says', 'You counted', 'Result'].map((h) => <th key={h} className="px-4 py-3 text-left">{h}</th>)}</tr>
                </thead>
                <tbody className="max-md:block">
                  {shown.map(({ p, r }) => (
                    <tr key={p.itemId} className="border-t border-border max-md:grid max-md:grid-cols-[minmax(0,1fr)_120px] max-md:gap-x-3 max-md:gap-y-1.5 max-md:p-4">
                      <td className="font-bold md:px-4 md:py-3">{titleCase(p.name)}</td>
                      <td className="whitespace-nowrap max-md:order-3 max-md:text-sm md:px-4 md:py-3"><span className="md:hidden">System says </span>{qty(p.availableQty, p.baseUnit)}</td>
                      <td className="max-md:row-span-2 md:px-4 md:py-3">
                        <input inputMode="decimal" aria-label={`${p.name}, counted ${p.baseUnit}`} placeholder="Type count" value={typed[p.itemId] ?? ''}
                          className={cn(inputCls(r.state === 'bad'), 'tabular-nums md:max-w-44')}
                          onChange={(e) => save({ ...typed, [p.itemId]: e.target.value.replace(/[^\d.]/g, '').slice(0, 12) })} />
                      </td>
                      <td className="max-md:order-4 max-md:col-span-2 md:px-4 md:py-3">{pill(p)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {shown.length === 0 && <p className="px-4 py-8 text-center text-muted-foreground">{term ? 'No item matches this search.' : 'Every item is counted.'}</p>}
            </Card>
          </div>

          <Card className="p-5 min-[1100px]:sticky min-[1100px]:top-4">
            <h2 className="text-xl font-bold">Progress</h2>
            <p className="mt-1 text-[34px] font-extrabold leading-tight tabular-nums">{counted.length} of {items.length}</p>
            <Meter share={counted.length / items.length} bar="bg-[#f8b92b]" className="mt-2 h-3.5" />
            <p className="mt-2 text-[15px] text-muted-foreground">{items.length - counted.length ? `${items.length - counted.length} still to count` : 'Everything is counted'}</p>
            {off.length > 0 && (
              <div className="mt-4 flex flex-col gap-3 border-t border-border pt-4">
                <div className="flex gap-6">
                  <div><p className="text-[15px] text-muted-foreground">Missing stock value</p><p className="text-2xl font-extrabold tabular-nums text-[#a00d25] dark:text-red-300">{rs(valueOf('missing'))}</p></div>
                  {valueOf('extra') > 0 && <div><p className="text-[15px] text-muted-foreground">Extra</p><p className="text-2xl font-extrabold tabular-nums">{rs(valueOf('extra'))}</p></div>}
                </div>
                <Field label="Reason for the difference" required error={tried && !why ? 'Give a reason for the difference.' : null}>
                  <select className={inputCls(tried && !why)} value={reason} onChange={(e) => setReason(e.target.value)}>
                    <option value="">Select a reason</option>
                    {REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
                  </select>
                  {reason === 'Other' && <input className={cn(inputCls(tried && !why), 'mt-1.5')} aria-label="Type the reason" placeholder="Type the reason" maxLength={200} value={other} onChange={(e) => setOther(e.target.value)} />}
                </Field>
              </div>
            )}
            {tried && bad.length > 0 && <p role="alert" className="mt-3 text-sm font-semibold text-red-700 dark:text-red-400">Check the number for {bad.map((x) => titleCase(x.p.name)).join(', ')}.</p>}
            <Button size="lg" className="mt-4 w-full" disabled={!counted.length || sendM.isPending} onClick={send}>
              <Check className="mr-1.5 h-4 w-4" />{sendM.isPending ? 'Sending…' : can('plan.approve') ? 'Save count' : 'Send for approval'}
            </Button>
            <p className="mt-3 text-sm text-muted-foreground">
              {counted.length > 0 && counted.length < items.length ? `Only the ${plural(counted.length, 'item')} you counted will be sent. ` : ''}Stock changes only after Admin approves.
            </p>
            {counted.length > 0 && <Button variant="ghost" className="mt-1 w-full" onClick={() => save({})}>Clear the count</Button>}
          </Card>
        </div>
      )}

      {sentQ.isError ? <ErrorBlock error={sentQ.error} onRetry={() => void sentQ.refetch()} /> : (
        <RequestList title="Counts sent" empty={sentQ.isLoading ? 'Loading…' : 'No count has been sent yet.'} rows={sentQ.data?.rows ?? []}
          isAdmin={can('plan.approve')} pending={decideM.isPending} onDecide={(id, input, done) => decideM.mutate({ id, input }, done)} />
      )}

      <PrintPortal active={printing}>
        <StorePrintSheet title="Count sheet" sub={fd(today)} storeCode={session.me.data?.store.storeCode ?? ''}
          headers={['Code', 'Item', 'Unit', 'System says', 'You counted']} right={[3]}
          rows={items.map((p) => [p.itemCode, titleCase(p.name), p.baseUnit, qty(p.availableQty, ''), ''])} />
      </PrintPortal>
    </StorePage>
  );
}
