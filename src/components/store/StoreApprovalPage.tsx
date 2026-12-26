'use client';

import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { Check, ClipboardList, Minus, PackageCheck, Plus, Printer, Undo2 } from 'lucide-react';
import type { StoreDemand, StoreDemandLine, StoreDemandStatus, StoreIssue, StoreIssueStatus } from '@mb/shared';
import { STORE_ISSUE_STATUS_LABELS } from '@mb/shared';
import { EmptyState } from '@/components/shared/EmptyState';
import { PrintPortal } from '@/components/shared/PrintPortal';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import {
  newSubmissionKey, useDecideStoreLine, useIssueStock, useStoreDemandCounts, useStoreDemands, useStoreIssues, useStorePlan,
} from '@/lib/store';
import { useDocumentPrint } from '@/hooks/useDocumentPrint';
import { cn } from '@/lib/utils';
import type { Tone } from './parts';
import {
  Card, DemandStatusPill, ErrorBlock, Fact, Field, LINE_LABEL, LINE_TONE, Pill, Segmented, StorePage, errorMessage, fd, heroBg, inputCls, plural, qty, rate, rs,
  useStoreSession,
} from './parts';
import { allowsFraction } from './plan-model';
import { StorePrintSheet } from './StorePrintSheet';

/**
 * Approve & issue (Figma: "Approve & issue"). The demands on the left, the
 * chosen one on the right. The keeper sets an amount for each line (0 rejects
 * it), approves them together, then says who took the items. Giving less than
 * was asked needs a reason. Stock leaves FIFO by batch.
 */

const PAGE = 20;

type TabKey = 'waiting' | 'sent' | 'rejected' | 'all';
const TABS: Array<{ key: TabKey; label: string; statuses: StoreDemandStatus[] }> = [
  { key: 'waiting', label: 'Waiting', statuses: ['pending_review', 'ready_to_issue'] },
  { key: 'sent', label: 'Sent', statuses: ['issued', 'received'] },
  { key: 'rejected', label: 'Rejected', statuses: ['rejected'] },
  // Cancelled demands are Production's own business; the queue leaves them out.
  { key: 'all', label: 'All', statuses: ['pending_review', 'ready_to_issue', 'issued', 'received', 'rejected'] },
];

const QUICK_REASONS = ['Not enough stock', 'Not in today’s production plan', 'Duplicate request', 'Use a substitute item'];

const ISSUE_TONE: Record<StoreIssueStatus, Tone> = { issued: 'amber', received: 'green', received_with_difference: 'red' };

const toNum = (s: string) => (s.trim() === '' ? NaN : Number(s));

/** What this line could still be approved for (or, once approved, what it holds). */
function freeFor(l: StoreDemandLine): number {
  const own = l.status === 'approved' ? Math.max(0, (l.approvedQty ?? 0) - l.issuedQty) : 0;
  return l.availableQty - l.committedQty + own;
}
const remainingOf = (l: StoreDemandLine) => Math.max(0, (l.approvedQty ?? 0) - l.issuedQty);
const issuable = (d: StoreDemand) => d.lines.filter((l) => l.status === 'approved' && remainingOf(l) > 0);

/** See StoreQueriesPage: keeps the shown page while "Load more" fetches a bigger one. */
function useHeld<T>(data: T | undefined, scope: string): T | undefined {
  const [held, setHeld] = useState<{ scope: string; data: T } | null>(null);
  if (data !== undefined && (held?.data !== data || held.scope !== scope)) setHeld({ scope, data });
  return data ?? (held?.scope === scope ? held.data : undefined);
}

type Modal =
  | { kind: 'reject'; demand: StoreDemand }
  | { kind: 'issue'; demand: StoreDemand }
  | { kind: 'issues'; demand: StoreDemand };

const isOpen = (d: StoreDemand) => d.status === 'pending_review' || d.status === 'ready_to_issue';

export function StoreApprovalPage() {
  const session = useStoreSession();
  const { token, today } = session;

  const [tab, setTab] = useState<TabKey>('waiting');
  const [pages, setPages] = useState(1);
  const [chosen, setChosen] = useState<string | null>(null);
  const [modal, setModal] = useState<Modal | null>(null);
  const { printing, print } = useDocumentPrint();

  const statuses = TABS.find((t) => t.key === tab)!.statuses;
  const listQ = useStoreDemands(token, { status: statuses, limit: PAGE * pages });
  const data = useHeld(listQ.data, tab);
  const c = useStoreDemandCounts(token).data;
  const counts: Record<TabKey, number> | null = c
    ? { waiting: c.pending_review + c.ready_to_issue, sent: c.issued + c.received, rejected: c.rejected, all: c.all - c.cancelled }
    : null;

  // The work queue reads soonest-needed first; history reads newest first (the API's order).
  const rows = (data?.rows ?? []).slice();
  if (tab === 'waiting') rows.sort((a, b) => a.requiredDate.localeCompare(b.requiredDate) || a.demandNo.localeCompare(b.demandNo));
  const d = rows.find((x) => x.id === chosen) ?? rows[0] ?? null;

  return (
    <StorePage
      session={session}
      subtitle={counts ? (counts.waiting ? `${plural(counts.waiting, 'demand')} ${counts.waiting === 1 ? 'is' : 'are'} waiting for you` : 'No demand is waiting') : 'What Production asked for'}
      needs="demand.review"
      actions={<Button variant="outline" disabled={!d} onClick={() => print()}><Printer className="mr-1.5 h-4 w-4" />Print slip</Button>}
    >
      <Segmented<TabKey> value={tab} onChange={(t) => { setTab(t); setPages(1); setChosen(null); }}
        options={TABS.map((t) => ({ value: t.key, label: counts ? `${t.label} ${counts[t.key]}` : t.label }))} />

      {listQ.isError && !data ? (
        <ErrorBlock error={listQ.error} onRetry={() => void listQ.refetch()} />
      ) : !data ? (
        <Skeleton className="h-80 w-full rounded-2xl" />
      ) : !d ? (
        <EmptyState icon={PackageCheck} title={tab === 'waiting' ? 'No demand is waiting' : `Nothing under ${TABS.find((t) => t.key === tab)!.label}`} className="bg-card" />
      ) : (
        <div className="grid items-start gap-5 min-[1000px]:grid-cols-[320px_minmax(0,1fr)]">
          <ul className="flex min-w-0 flex-col gap-3 max-[999px]:max-h-60 max-[999px]:overflow-y-auto">
            {rows.map((x) => {
              const on = x.id === d.id;
              return (
                <li key={x.id}>
                  <button type="button" aria-pressed={on} onClick={() => setChosen(x.id)}
                    className={cn('w-full rounded-2xl border px-4 py-3.5 text-left', on ? cn('border-transparent', heroBg) : 'border-border bg-card text-foreground hover:border-primary/50')}>
                    <span className="flex items-baseline justify-between gap-2 font-bold"><span>{x.demandNo}</span><span className="text-sm">{when(x, today)}</span></span>
                    <span className={cn('block text-[15px]', on ? 'text-white/90' : 'text-muted-foreground')}>
                      {plural(x.lines.length, 'item')}, {x.status === 'pending_review' ? 'to approve' : x.status === 'ready_to_issue' ? 'ready to issue' : x.status === 'issued' ? 'sent, not confirmed' : x.status}
                    </span>
                  </button>
                </li>
              );
            })}
            {rows.length < data.total && (
              <li><Button variant="outline" className="w-full" disabled={listQ.isFetching} onClick={() => setPages((p) => p + 1)}>
                {listQ.isFetching ? 'Loading…' : `Load more (${data.total - rows.length} left)`}
              </Button></li>
            )}
          </ul>
          {/* The amounts start again when the demand, or what is already decided on it, changes. */}
          <DemandDetail key={`${d.id}:${d.lines.map((l) => l.status).join()}`} d={d} session={session} onModal={setModal} />
        </div>
      )}

      {modal?.kind === 'reject' && <RejectDialog token={token} demand={modal.demand} onClose={() => setModal(null)} />}
      {modal?.kind === 'issue' && <IssueDialog token={token} today={today} demand={modal.demand} onClose={() => setModal(null)} />}
      {modal?.kind === 'issues' && <IssuesDialog token={token} demand={modal.demand} onClose={() => setModal(null)} />}

      <PrintPortal active={printing}>
        {d && <StorePrintSheet title={`Demand ${d.demandNo}`} sub={`Needed by ${fd(d.requiredDate)}`} storeCode={session.me.data?.store.storeCode ?? ''}
          headers={['Item', 'Asked for', 'Approved', 'Issued', 'Received by']} right={[1, 2, 3]}
          rows={d.lines.map((l) => [l.itemName, qty(l.requestedQty, l.unit), l.status === 'pending' ? '' : qty(l.approvedQty ?? 0, l.unit), l.issuedQty ? qty(l.issuedQty, l.unit) : '', ''])} />}
      </PrintPortal>
    </StorePage>
  );
}

function when(d: StoreDemand, today: string): string {
  if (!isOpen(d)) return fd(d.requiredDate);
  return d.requiredDate < today ? 'Late' : d.requiredDate === today ? 'Today' : fd(d.requiredDate);
}

function Steps({ d }: { d: StoreDemand }) {
  const at = { pending_review: 1, ready_to_issue: 2, issued: 3, received: 4, rejected: -1, cancelled: -1 }[d.status];
  if (at < 0) return null;
  return (
    <ol className="grid grid-cols-2 gap-2 text-[15px] font-bold sm:grid-cols-4">
      {['Asked', 'Approve', 'Issue', 'Production confirms'].map((s, i) => (
        <li key={s} aria-current={i === at ? 'step' : undefined}
          className={cn('rounded-xl px-3.5 py-2.5', i < at ? 'bg-[#7c0a20] text-white' : i === at ? 'bg-[#f8b92b] text-[#3d0612]' : 'bg-[#fbe7db] text-[#5a3a35] dark:bg-white/10 dark:text-foreground')}>{s}</li>
      ))}
    </ol>
  );
}

function DemandDetail({ d, session, onModal }: { d: StoreDemand; session: ReturnType<typeof useStoreSession>; onModal: (m: Modal) => void }) {
  const { token, can, today } = session;
  const canIssue = can('issue');
  const decideM = useDecideStoreLine(token);
  const planQ = useStorePlan(token);
  const pending = d.lines.filter((l) => l.status === 'pending');

  // Each line starts at what was asked, or at what the store can give.
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);

  const lines = pending.map((l) => {
    const whole = !allowsFraction(l.unit);
    const free = Math.max(0, whole ? Math.floor(freeFor(l)) : freeFor(l));
    const max = Math.min(l.requestedQty, free);
    const text = typed[l.id] ?? String(max);
    const n = toNum(text);
    const err = !(n >= 0) ? 'Type a number.' : n > max ? `At most ${qty(max, l.unit)}.` : whole && !Number.isInteger(n) ? `Whole ${l.unit.toLowerCase()} only.` : null;
    return { l, free, max, text, n, err };
  });
  const byId = new Map(lines.map((x) => [x.l.id, x]));
  const less = lines.filter((x) => !x.err && x.n < x.l.requestedQty);
  const anyErr = lines.some((x) => x.err);
  const giving = lines.some((x) => !x.err && x.n > 0);
  const toIssue = issuable(d);
  const short = lines.some((x) => x.free < x.l.requestedQty);
  const value = d.lines.reduce((a, l) => a + (l.currentUnitPrice ?? l.unitPrice ?? 0) * (byId.get(l.id)?.n || (l.status === 'pending' ? 0 : l.approvedQty ?? 0)), 0);
  const useFirst = isOpen(d) ? (planQ.data?.expiring ?? []).filter((b, i, all) => all.findIndex((x) => x.itemId === b.itemId) === i && d.lines.some((l) => l.itemId === b.itemId && l.status !== 'rejected')) : [];

  /** Line by line, as the API decides them; a refusal stops there and says why. */
  const approve = async () => {
    if (anyErr || (less.length && !reason.trim())) { setTried(true); return; }
    setBusy(true);
    try {
      let after = d;
      for (const x of lines) {
        const note = x.n < x.l.requestedQty ? reason.trim() : null;
        after = await decideM.mutateAsync({ lineId: x.l.id, input: x.n > 0 ? { decision: 'approve', qty: x.n, note } : { decision: 'reject', note: reason.trim() } });
      }
      toast.success(`${d.demandNo} approved.`);
      if (canIssue && issuable(after).length) onModal({ kind: 'issue', demand: after });
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const undo = (l: StoreDemandLine) =>
    decideM.mutate({ lineId: l.id, input: { decision: 'undo' } }, {
      onSuccess: () => toast.success(`Approval of ${l.itemName} undone.`),
      onError: (e) => toast.error(errorMessage(e)),
    });

  return (
    <Card className="flex flex-col gap-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold">{d.demandNo}</h2>
          <p className="text-[15px] text-muted-foreground">
            {d.requestedByName ?? 'Production'}{d.productionCode ? `, ${d.productionCode}` : ''}. Asked {fd(d.demandDate)}, needed by {fd(d.requiredDate)}
          </p>
          {d.remarks ? <p className="text-[15px]">“{d.remarks}”</p> : null}
        </div>
        {d.status === 'pending_review'
          ? <Pill tone={short ? 'red' : 'green'}>{short ? 'Not enough stock' : 'Everything is in stock'}</Pill>
          : isOpen(d) && d.requiredDate < today ? <Pill tone="red">Late</Pill> : <DemandStatusPill status={d.status} />}
      </div>
      <Steps d={d} />
      <ul className="divide-y divide-border border-y border-border">
        {d.lines.map((l) => {
          const x = byId.get(l.id);
          return x
            ? <PendingLine key={l.id} {...x} disabled={busy} onChange={(v) => setTyped((t) => ({ ...t, [l.id]: v }))} />
            : <DecidedLine key={l.id} l={l} busy={busy || decideM.isPending} onUndo={() => undo(l)} />;
        })}
      </ul>
      {useFirst.length > 0 && (
        <p className="rounded-xl bg-[#fcebbf] px-4 py-3 text-[15px] font-semibold text-[#4a2c00]">
          {useFirst.map((b) => `${b.itemName}: ${b.daysLeft < 0 ? `check batch ${b.batchNo}, it expired ${fd(b.expiryDate)}` : `batch ${b.batchNo} expires ${fd(b.expiryDate)}, give it first`}`).join('. ')}.
        </p>
      )}
      {less.length > 0 && (
        <Field label={`Why less for ${less.map((x) => x.l.itemName).join(', ')}? Production will see this`} required error={tried && !reason.trim() ? 'Give Production a reason.' : null}>
          <input className={inputCls(tried && !reason.trim())} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Not enough stock" list="less-reasons" />
          <datalist id="less-reasons">{QUICK_REASONS.map((q) => <option key={q} value={q} />)}</datalist>
        </Field>
      )}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[15px] text-muted-foreground">Value at today’s price</p>
          <p className="text-[26px] font-extrabold leading-tight tabular-nums">{rs(value)}</p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          {d.issues.length > 0 && (
            <Button variant="outline" onClick={() => onModal({ kind: 'issues', demand: d })}>
              <ClipboardList className="mr-1.5 h-4 w-4" />View {d.issues.length === 1 ? 'issue' : `${d.issues.length} issues`}
            </Button>
          )}
          {pending.length > 0 && <Button variant="outline" disabled={busy} onClick={() => onModal({ kind: 'reject', demand: d })}>Reject</Button>}
          {canIssue && !pending.length && toIssue.length > 0 && (
            <Button onClick={() => onModal({ kind: 'issue', demand: d })}><PackageCheck className="mr-1.5 h-4 w-4" />Issue {plural(toIssue.length, 'item')}</Button>
          )}
          {pending.length > 0 && giving && (
            <Button disabled={busy} onClick={() => void approve()}><Check className="mr-1.5 h-4 w-4" />{busy ? 'Saving…' : canIssue ? 'Approve and issue' : 'Approve'}</Button>
          )}
        </div>
      </div>
    </Card>
  );
}

function PendingLine({ l, free, max, text, n, err, disabled, onChange }: {
  l: StoreDemandLine; free: number; max: number; text: string; n: number; err: string | null; disabled: boolean; onChange: (v: string) => void;
}) {
  const now = Number.isFinite(n) ? n : 0;
  const step = (by: number) => onChange(String(Math.min(max, Math.max(0, Math.round((now + by) * 1000) / 1000))));
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 py-3.5 sm:grid-cols-[minmax(0,1fr)_auto_150px]">
      <div className="min-w-0">
        <b className="block text-base">{l.itemName}</b>
        <span className="text-sm text-muted-foreground">Asked for {qty(l.requestedQty, l.unit)}{l.remarks ? `. ${l.remarks}` : ''}</span>
      </div>
      <div className="flex items-center gap-2">
        <Button size="icon" variant="outline" className="size-11" aria-label={`Less ${l.itemName}`} disabled={disabled || now <= 0} onClick={() => step(-1)}><Minus className="size-4" /></Button>
        <input inputMode="decimal" aria-label={`Give ${l.itemName}, ${l.unit}`} value={text} disabled={disabled}
          onChange={(e) => onChange(e.target.value.replace(/[^\d.]/g, ''))}
          className={cn(inputCls(!!err), 'max-w-24 px-1 text-center text-lg font-bold tabular-nums')} />
        <Button size="icon" variant="outline" className="size-11" aria-label={`More ${l.itemName}`} disabled={disabled || now >= max} onClick={() => step(1)}><Plus className="size-4" /></Button>
      </div>
      <span className={cn('text-[15px] max-sm:col-span-2', (err || free < l.requestedQty) && 'font-semibold text-red-700 dark:text-red-400')}>
        {err ?? (free <= 0 ? 'None free to give' : now === 0 ? 'Will be rejected' : `${qty(l.availableQty - now, l.unit)} left after`)}
      </span>
    </li>
  );
}

function DecidedLine({ l, busy, onUndo }: { l: StoreDemandLine; busy: boolean; onUndo: () => void }) {
  const approved = l.approvedQty ?? 0;
  const less = l.status !== 'rejected' && approved < l.requestedQty;
  const notes = [
    l.status === 'rejected' || less ? l.decisionNote : null,
    l.issueNos.length ? `Issued on ${l.issueNos.join(', ')}` : null,
    l.status === 'approved' && l.issuedQty > 0 ? `${qty(remainingOf(l), l.unit)} still to issue` : null,
    l.decidedByName ? `Decided by ${l.decidedByName}` : null,
  ].filter(Boolean);
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-3.5">
      <div className="min-w-0">
        <b className="block text-base">{l.itemName}</b>
        <span className="text-sm text-muted-foreground">Asked for {qty(l.requestedQty, l.unit)}{notes.length ? `. ${notes.join('. ')}` : ''}</span>
      </div>
      <div className="flex items-center gap-2">
        {l.status !== 'rejected' && <b className="tabular-nums">{qty(l.status === 'issued' ? l.issuedQty : approved, l.unit)}</b>}
        <Pill tone={LINE_TONE[l.status] ?? 'muted'}>{LINE_LABEL[l.status] ?? l.status}</Pill>
        {l.status === 'approved' && l.issuedQty === 0 && (
          <Button variant="ghost" size="sm" disabled={busy} onClick={onUndo}><Undo2 className="mr-1 h-3.5 w-3.5" />Undo</Button>
        )}
      </div>
    </li>
  );
}

// ── Reject ──────────────────────────────────────────────────────────────────

/** Rejects every line that is still waiting. One line alone is rejected by giving 0 of it. */
function RejectDialog({ token, demand, onClose }: { token: string; demand: StoreDemand; onClose: () => void }) {
  const decideM = useDecideStoreLine(token);
  const lines = demand.lines.filter((l) => l.status === 'pending');
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const err = tried && !reason.trim() ? 'Give Production a reason.' : null;

  const confirm = async () => {
    if (!reason.trim()) { setTried(true); return; }
    setBusy(true);
    try {
      for (const l of lines) await decideM.mutateAsync({ lineId: l.id, input: { decision: 'reject', note: reason.trim() } });
      toast.success(`${plural(lines.length, 'item')} rejected. Production can see the reason.`);
      onClose();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="md:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>Reject {demand.demandNo}?</DialogTitle>
          <DialogDescription>{lines.map((l) => `${l.itemName} ${qty(l.requestedQty, l.unit)}`).join(', ')}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] font-semibold">Quick reasons</span>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_REASONS.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setReason(r)}
                className={cn('h-[34px] rounded-full border px-3 text-[13px] transition-colors', reason === r ? 'border-primary bg-primary/10 font-semibold' : 'border-border bg-card hover:border-primary/50')}
              >
                {r}
              </button>
            ))}
          </div>
        </div>
        <Field label="Reason Production will see" required error={err}>
          <Textarea rows={2} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} className={cn(err && 'border-red-600')} />
        </Field>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button onClick={() => void confirm()} disabled={busy} className="bg-red-700 text-white hover:bg-red-800">
            {busy ? 'Saving…' : 'Reject'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Issue ───────────────────────────────────────────────────────────────────

function IssueDialog({ token, today, demand, onClose }: { token: string; today: string; demand: StoreDemand; onClose: () => void }) {
  const issueM = useIssueStock(token);
  const lines = issuable(demand);
  const [qtys, setQtys] = useState<Record<string, string>>(() => Object.fromEntries(lines.map((l) => [l.id, String(remainingOf(l))])));
  const [receiver, setReceiver] = useState(demand.requestedByName ?? '');
  const [remarks, setRemarks] = useState('');
  const [tried, setTried] = useState(false);
  const last = useRef<{ sig: string; key: string } | null>(null);

  const rows = lines.map((l) => {
    const rem = remainingOf(l);
    const n = toNum(qtys[l.id] ?? '');
    let err: string | null = null;
    if (Number.isNaN(n) || n < 0) err = 'Enter 0 or more.';
    else if (n > rem) err = `At most ${qty(rem, l.unit)} (approved, not yet issued).`;
    else if (!allowsFraction(l.unit) && !Number.isInteger(n)) err = `Whole ${l.unit.toLowerCase()} only.`;
    else if (n > l.availableQty) err = `Only ${qty(l.availableQty, l.unit)} in store.`;
    return { l, rem, n, err };
  });
  const going = rows.filter((r) => !r.err && r.n > 0);
  const anyErr = rows.some((r) => r.err);
  const receiverErr = !receiver.trim() ? 'Enter who in Production received the items.' : null;
  const noneErr = !anyErr && going.length === 0 ? 'Issue at least one line.' : null;

  const confirm = () => {
    if (anyErr || receiverErr || noneErr) { setTried(true); return; }
    const changed = rows.some((r) => r.n !== r.rem);
    const input = {
      demandId: demand.id,
      receivedBy: receiver.trim(),
      remarks: remarks.trim() || null,
      ...(changed ? { lines: going.map((r) => ({ lineId: r.l.id, qty: r.n })) } : {}),
    };
    const sig = JSON.stringify(input);
    if (!last.current || last.current.sig !== sig) last.current = { sig, key: newSubmissionKey() };
    issueM.mutate({ input, key: last.current.key }, {
      onSuccess: (s) => {
        last.current = null;
        toast.success(`${s.issueNo} issued to Production. Store stock reduced by ${rs(s.totalCost)}.`);
        onClose();
      },
      onError: (e) => toast.error(errorMessage(e)),
    });
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !issueM.isPending && onClose()}>
      <DialogContent mobile="fullscreen" className="flex flex-col md:max-w-[600px]">
        <DialogHeader>
          <DialogTitle>Issue {demand.demandNo} to Production</DialogTitle>
          <DialogDescription>{plural(lines.length, 'line')} · {demand.productionCode ?? '—'} · {demand.requestedByName ?? '—'}</DialogDescription>
        </DialogHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-3 md:max-h-[60vh] md:overflow-y-auto">
          <div className="overflow-hidden rounded-xl border border-border">
            {rows.map(({ l, rem, n, err }) => (
              <div key={l.id} className="flex flex-col gap-1 border-t border-border/60 px-3 py-2.5 first:border-t-0">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[13.5px] font-bold">{l.itemName}</div>
                    <div className="text-xs text-muted-foreground">
                      {rem < (l.approvedQty ?? 0) ? `${qty(rem, l.unit)} of ${qty(l.approvedQty, l.unit)} left to issue` : `${qty(rem, l.unit)} approved`}
                      {' · '}In store after issue: <span className="tabular-nums">{qty(l.availableQty - (Number.isNaN(n) ? 0 : n), l.unit)}</span>
                    </div>
                  </div>
                  <div className={cn('flex w-32 shrink-0 items-center overflow-hidden rounded-lg border bg-card', tried && err ? 'border-red-600' : 'border-border')}>
                    <input
                      inputMode="decimal"
                      value={qtys[l.id] ?? ''}
                      onChange={(e) => setQtys((x) => ({ ...x, [l.id]: e.target.value.replace(/[^\d.]/g, '') }))}
                      aria-label={`Issue quantity for ${l.itemName}`}
                      className="h-10 min-w-0 flex-1 bg-transparent px-2.5 text-right text-[15px] font-semibold tabular-nums outline-none md:h-9"
                    />
                    <span className="pr-2.5 pl-1 text-xs text-muted-foreground">{l.unit}</span>
                  </div>
                </div>
                {err && (tried || n > rem || n > l.availableQty) ? <span className="text-xs font-semibold text-red-700 dark:text-red-400">{err}</span> : null}
                {!err && n === 0 ? <span className="text-xs text-muted-foreground">Skipped — stays approved for a later issue.</span> : null}
              </div>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-lg bg-muted/60 px-3 py-2"><Fact k="Issue Date" v={fd(today)} /></div>
            <Field label="Received by (Production)" required error={tried ? receiverErr : null}>
              <input className={inputCls(tried && !!receiverErr)} value={receiver} maxLength={80} onChange={(e) => setReceiver(e.target.value)} placeholder="Name of who took the items" />
            </Field>
            <Field label="Remarks" optional className="sm:col-span-2">
              <input className={inputCls()} value={remarks} maxLength={300} onChange={(e) => setRemarks(e.target.value)} />
            </Field>
          </div>
          {tried && noneErr ? <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] font-semibold text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">{noneErr}</div> : null}
          <span className="text-xs text-muted-foreground">Rejected and pending lines are not issued. Issue ID is assigned on save.</span>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={issueM.isPending}>Cancel</Button>
          <Button onClick={confirm} disabled={issueM.isPending}>{issueM.isPending ? 'Issuing…' : 'Confirm Issue'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Issuance record (batches) ───────────────────────────────────────────────

function IssuesDialog({ token, demand, onClose }: { token: string; demand: StoreDemand; onClose: () => void }) {
  const q = useStoreIssues(token, { demandId: demand.id });
  const issues = q.data?.rows ?? [];
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent mobile="fullscreen" className="flex flex-col md:max-w-[720px]">
        <DialogHeader>
          <DialogTitle>Issues for {demand.demandNo}</DialogTitle>
          <DialogDescription>What left the store, from which batches, and what Production confirmed.</DialogDescription>
        </DialogHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-3 md:max-h-[65vh] md:overflow-y-auto">
          {q.isLoading ? (
            <Skeleton className="h-48 w-full" />
          ) : q.isError ? (
            <ErrorBlock error={q.error} onRetry={() => void q.refetch()} />
          ) : issues.length === 0 ? (
            <EmptyState title="No issue recorded yet" />
          ) : issues.map((s) => <IssueRecord key={s.id} s={s} />)}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function IssueRecord({ s }: { s: StoreIssue }) {
  return (
    <section className="overflow-hidden rounded-xl border border-border">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/40 px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-sm font-medium">{s.issueNo}</span>
          <Pill tone={ISSUE_TONE[s.status]}>{STORE_ISSUE_STATUS_LABELS[s.status]}</Pill>
        </div>
        <span className="text-[13px] font-semibold tabular-nums">{rs(s.totalCost)}</span>
      </div>
      <div className="px-3 py-2 text-[12.5px] text-muted-foreground">
        {fd(s.issueDate)} · issued by {s.issuedByName ?? '—'} · received by {s.receivedByName}
        {s.remarks ? <> · “{s.remarks}”</> : null}
      </div>
      <ul className="flex flex-col">
        {s.lines.map((l) => {
          const diff = l.receivedQty === null ? null : l.receivedQty - l.issuedQty;
          return (
            <li key={l.id} className="flex flex-col gap-1 border-t border-border/60 px-3 py-2">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <span className="text-[13.5px] font-semibold">{l.itemName}</span>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] tabular-nums">
                  <span>Issued <b>{qty(l.issuedQty, l.unit)}</b></span>
                  <span>Received <b>{l.receivedQty === null ? '—' : qty(l.receivedQty, l.unit)}</b></span>
                  {diff !== null && diff !== 0 ? <span className="font-semibold text-red-700 dark:text-red-400">Difference {diff > 0 ? '+' : '−'}{qty(Math.abs(diff), l.unit)}</span> : null}
                  <span className="text-muted-foreground">Cost {rs(l.costAmount)}</span>
                </div>
              </div>
              {l.batches.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {l.batches.map((b, i) => (
                    <span key={`${b.batchNo}-${i}`} className="rounded-md bg-muted px-1.5 py-0.5 text-xs tabular-nums text-muted-foreground">
                      <span className="font-mono">{b.batchNo}</span>: {qty(b.qty, l.unit)} @ {rate(b.unitCost)}
                    </span>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {s.confirmedByName || s.confirmNote ? (
        <div className={cn('border-t border-border px-3 py-2 text-[12.5px]', s.status === 'received_with_difference' ? 'text-red-800 dark:text-red-300' : 'text-muted-foreground')}>
          Confirmed by {s.confirmedByName ?? '—'}{s.confirmNote ? `: ${s.confirmNote}` : ''}
        </div>
      ) : null}
    </section>
  );
}
