'use client';

import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Separator } from '@/components/ui/separator';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { AttachmentGallery } from '@/components/shared/AttachmentGallery';
import { PhotoCapture } from '@/components/shared/PhotoCapture';
import { toast } from 'sonner';
import {
  AlertTriangle,
  ArchiveRestore,
  ArrowRight,
  CheckCircle2,
  Copy,
  FileEdit,
  History,
  Loader2,
  MessageSquare,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  UserCog,
  Wand2,
} from 'lucide-react';
import {
  FINANCE_AMENDABLE_FIELDS,
  FINANCE_AMENDMENT_ACTION_LABELS,
  FINANCE_RESOLUTION_TYPES,
  FINANCE_RESOLUTION_TYPE_LABELS,
  FINANCE_TICKET_REFERENCE_LABELS,
  FINANCE_TICKET_REOPENABLE_STATUSES,
  FINANCE_TICKET_STATUS_LABELS,
  FINANCE_TICKET_TRANSITIONS,
  FINANCE_TICKET_VERSION_ACTION_LABELS,
  financeAmendableValue,
  financeHelpDeskCan,
  isFinanceRecordAmendable,
  isFinanceTicketTerminal,
  type Attachment,
  type FinanceAmendableField,
  type FinanceResolutionType,
  type FinanceTicket,
  type FinanceTicketAuditEntry,
  type FinanceTicketMessage,
  type FinanceTicketStatus,
  type FinanceTicketVersion,
} from '@mb/shared';
import { cn } from '@/lib/utils';
import { useAuth } from '@/hooks/useAuth';
import { apiCall, ApiError } from '@/utils/api';
import { useBranches } from '@/lib/queries';
import {
  useFinanceMutation,
  useFinanceTicket,
  useFinanceTicketHistory,
} from '@/lib/finance';
import { useMoney } from './finance-ui';
import { QueryFeedForm, feedChangeLabels, feedDiff, feedFromTicket, feedToPayload, type FeedState } from './QueryFeedForm';
import {
  QueryPriorityBadge,
  QueryStatusBadge,
  RecordFigures,
  formatQueryDate,
  useHelpDeskAbilities,
} from './help-desk-ui';

/**
 * One query, opened.
 *
 * For an ADMIN this is the brief's feeding form (§4): the same fields the
 * raiser filled, editable in place, with Save Changes / Amend / Resolve /
 * Delete / Restore / Recreate / View History along the bottom. There is no
 * separate edit screen and no per-field popup — the form IS the record.
 *
 * For the RAISER it is the same form read-only (or editable, while it is still
 * their draft), the Admin's response, and the conversation.
 *
 * Every button here calls an endpoint that re-decides the permission from the
 * JWT. Hiding a button is courtesy; the API is the boundary.
 *
 * The body is keyed on `ticket.id:ticket.version` so that a saved change — or
 * one made by another admin, arriving through refetch — resets the form to the
 * row as it now stands rather than leaving stale edits over a newer version.
 */

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="truncate text-sm font-medium">{children}</dd>
    </div>
  );
}

const selectClass = 'h-11 w-full rounded-md border bg-background px-2 text-base md:h-9 md:text-sm';

// ---------------------------------------------------------------------------
// Audit History (§5, §7) — the chronological trail
// ---------------------------------------------------------------------------

const AUDIT_ACTION_STYLES: Record<string, string> = {
  created: 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300',
  submitted: 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300',
  resolved: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
  rejected: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300',
  deleted: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300',
  restored: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
  recreated: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300',
  amended: 'bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-300',
  reopened: 'bg-fuchsia-100 text-fuchsia-800 dark:bg-fuchsia-950 dark:text-fuchsia-300',
  reopen_requested: 'bg-fuchsia-100 text-fuchsia-800 dark:bg-fuchsia-950 dark:text-fuchsia-300',
  amend: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
  overwrite: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
  edit: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
};

function AuditHistory({ entries }: { entries: FinanceTicketAuditEntry[] }) {
  if (!entries.length) return null;
  return (
    <section className="space-y-2">
      <h4 className="flex items-center gap-2 text-sm font-semibold">
        <History className="h-4 w-4" /> Audit History
        <Badge variant="outline">{entries.length}</Badge>
      </h4>
      <ol className="ml-1 space-y-3 border-l pl-4">
        {entries.map((e) => (
          <li key={e.id} className="relative">
            <span
              className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full bg-border ring-2 ring-background"
              aria-hidden
            />
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <Badge variant="secondary" className={cn('text-[10px]', AUDIT_ACTION_STYLES[e.action] ?? '')}>
                {e.summary}
              </Badge>
              {e.source === 'record' && (
                <Badge variant="outline" className="text-[10px] uppercase tracking-wide">
                  Record
                </Badge>
              )}
              <span className="text-xs text-muted-foreground">
                {formatQueryDate(e.at)} · {e.actorName}
              </span>
            </div>
            {e.changes.length > 0 && (
              <ul className="mt-1 space-y-0.5">
                {e.changes.map((c, i) => (
                  <li key={`${e.id}-${i}`} className="text-sm">
                    <span className="text-muted-foreground">{c.field}: </span>
                    {c.from !== null && (
                      <>
                        <span className="tabular-nums text-muted-foreground line-through decoration-muted-foreground/50">
                          {c.from}
                        </span>
                        <span className="text-muted-foreground"> → </span>
                      </>
                    )}
                    <span className="font-medium tabular-nums">{c.to ?? '—'}</span>
                  </li>
                ))}
              </ul>
            )}
            {e.reason && <p className="mt-1 text-xs text-muted-foreground">Reason: {e.reason}</p>}
          </li>
        ))}
      </ol>
    </section>
  );
}

// ---------------------------------------------------------------------------
// View History (§7) — the versions, lazily loaded
// ---------------------------------------------------------------------------

export function HistoryDialog({ ticket, onClose }: { ticket: FinanceTicket; onClose: () => void }) {
  const { data: versions, isLoading, error } = useFinanceTicketHistory(ticket.id, true);

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="overflow-y-auto md:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            <History className="h-4 w-4" /> Version History
            <span className="font-mono text-sm font-normal">{ticket.queryNo}</span>
          </DialogTitle>
          <DialogDescription>
            Every version this query has been through, newest first. Nothing here can be edited or
            removed.
          </DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading history…
          </div>
        ) : error ? (
          <p className="text-sm text-destructive">{error instanceof Error ? error.message : 'Could not load the history'}</p>
        ) : !versions?.length ? (
          <p className="text-sm text-muted-foreground">No versions recorded.</p>
        ) : (
          <ol className="space-y-3">
            {versions.map((v: FinanceTicketVersion) => (
              <li key={v.id} className="rounded-lg border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex flex-wrap items-center gap-2">
                    <Badge variant="secondary" className="font-mono">
                      v{v.version}
                    </Badge>
                    <Badge variant="secondary" className={cn('text-[10px]', AUDIT_ACTION_STYLES[v.action] ?? '')}>
                      {FINANCE_TICKET_VERSION_ACTION_LABELS[v.action] ?? v.action}
                    </Badge>
                    {v.version === ticket.version && (
                      <Badge variant="outline" className="text-[10px] uppercase tracking-wide">
                        Current
                      </Badge>
                    )}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {v.changedByName}
                    {v.changedByRole ? ` · ${v.changedByRole.replace(/_/g, ' ')}` : ''} ·{' '}
                    {formatQueryDate(v.changedAt)}
                  </span>
                </div>

                {v.changes.length > 0 ? (
                  <table className="mt-2 w-full text-sm">
                    <tbody>
                      {v.changes.map((c, i) => (
                        <tr key={`${v.id}-${i}`} className="align-top">
                          <td className="w-1/3 py-0.5 pr-2 text-muted-foreground">{c.label}</td>
                          <td className="py-0.5 tabular-nums">
                            {c.old !== null && (
                              <>
                                <span className="text-muted-foreground line-through decoration-muted-foreground/50">
                                  {c.old}
                                </span>
                                <span className="text-muted-foreground"> → </span>
                              </>
                            )}
                            <span className="font-medium">{c.new ?? '—'}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <p className="mt-2 text-xs text-muted-foreground">
                    {v.version === 1 ? 'The query as it was created.' : 'No field changed in this version.'}
                  </p>
                )}
                {v.reason && <p className="mt-2 text-xs text-muted-foreground">Reason: {v.reason}</p>}
              </li>
            ))}
          </ol>
        )}

        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Conversation
// ---------------------------------------------------------------------------

function Conversation({ ticket, onPosted }: { ticket: FinanceTicket; onPosted: () => void }) {
  const abilities = useHelpDeskAbilities();
  const mutation = useFinanceMutation();
  const [body, setBody] = useState('');
  const [photos, setPhotos] = useState<Attachment[]>([]);

  const messages = ticket.messages ?? [];
  const closed = ticket.status === 'closed' || ticket.status === 'draft' || Boolean(ticket.deletedAt);

  async function post() {
    const text = body.trim();
    if (!text) return;
    try {
      await mutation.mutateAsync({
        path: `/api/finance/tickets/${ticket.id}/messages`,
        body: { body: text, attachmentIds: photos.map((p) => p.id) },
      });
      setBody('');
      setPhotos([]);
      onPosted();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not post the message');
    }
  }

  return (
    <section className="space-y-3">
      <h4 className="flex items-center gap-2 text-sm font-semibold">
        <MessageSquare className="h-4 w-4" /> Conversation
        {messages.length > 0 && <span className="text-muted-foreground">({messages.length})</span>}
      </h4>

      {messages.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Nothing yet. {abilities.admin ? 'Ask the raiser for anything you need.' : 'Add anything that would help the Admin.'}
        </p>
      ) : (
        <ol className="space-y-3">
          {messages.map((m: FinanceTicketMessage) => (
            <li
              key={m.id}
              className={m.authorSide === 'admin' ? 'rounded-lg border border-primary/30 bg-primary/5 p-3' : 'rounded-lg border p-3'}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-medium">
                  {m.authorName}{' '}
                  <Badge variant="outline" className="ml-1 capitalize">
                    {m.authorSide === 'admin' ? 'Admin' : (m.authorRole ?? 'finance').replace(/_/g, ' ')}
                  </Badge>
                </p>
                <p className="text-xs text-muted-foreground">{formatQueryDate(m.createdAt)}</p>
              </div>
              <p className="mt-1 whitespace-pre-wrap text-sm">{m.body}</p>
              <AttachmentGallery attachments={m.attachments} size="xs" className="mt-2" />
            </li>
          ))}
        </ol>
      )}

      {closed ? (
        <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
          {ticket.deletedAt
            ? 'This query has been deleted. The conversation is kept on record.'
            : ticket.status === 'draft'
              ? 'The conversation starts once the query is submitted.'
              : 'This query is closed. Raise a new query for anything further.'}
        </p>
      ) : (
        <div className="space-y-2 rounded-lg border p-3">
          <Label htmlFor="hd-reply">{abilities.admin ? 'Reply to the raiser' : 'Add information'}</Label>
          <Textarea
            id="hd-reply"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={3}
            placeholder={abilities.admin ? 'What you found, or what you need from them' : 'Anything that helps the Admin investigate'}
          />
          <PhotoCapture
            entity="finance_ticket_message"
            value={photos}
            onChange={setPhotos}
            label="Supporting document"
            hint="Optional"
          />
          <div className="flex justify-end">
            <Button size="sm" disabled={mutation.isPending || !body.trim()} onClick={() => void post()}>
              {mutation.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Send className="mr-1 h-4 w-4" />}
              Send
            </Button>
          </div>
          {ticket.status === 'waiting_for_finance' && !abilities.admin && (
            <p className="text-xs text-muted-foreground">
              The Admin is waiting on you. Sending this marks the information as received and puts the
              query back under review.
            </p>
          )}
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Reason dialog — Save Changes, Amend, Recreate, Restore all confirm through it
// ---------------------------------------------------------------------------

export function ReasonDialog({
  title,
  description,
  confirmLabel,
  variant = 'default',
  changes,
  warning,
  placeholder,
  pending,
  onConfirm,
  onClose,
}: {
  title: string;
  description: string;
  confirmLabel: string;
  variant?: 'default' | 'destructive' | 'secondary';
  /** Field labels being changed — printed so the admin confirms what, not just why. */
  changes?: string[];
  warning?: string;
  placeholder?: string;
  pending: boolean;
  onConfirm: (reason: string) => void;
  onClose: () => void;
}) {
  const [reason, setReason] = useState('');
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="md:max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {warning && (
            <div className="flex gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-900 dark:bg-amber-950/40">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <p>{warning}</p>
            </div>
          )}
          {changes && changes.length > 0 && (
            <div className="rounded-md bg-muted/60 px-3 py-2 text-sm">
              <p className="text-xs text-muted-foreground">Changing</p>
              <p>{changes.join(', ')}</p>
            </div>
          )}
          <div className="space-y-1">
            <Label htmlFor="rd-reason">Reason</Label>
            <Textarea
              id="rd-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              placeholder={placeholder ?? 'Kept with the previous values in the version history'}
              autoFocus
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button variant={variant} disabled={pending || reason.trim().length < 3} onClick={() => onConfirm(reason.trim())}>
            {pending ? 'Saving…' : confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Correct record — the RECORD behind the query, edited in place (migration 129)
//
// The Support Center's "Change figures" shape: every correctable field of the
// linked record, prefilled from the live row → see what changes → note →
// Apply & Resolve. All fields, the amendment rows, the resolve and the version
// are written by one database function in one transaction, so a correction is
// never half-applied. Which fields appear is FINANCE_AMENDABLE_FIELDS — the
// mirror of amend_finance_record's whitelist — so nothing is offered that the
// database would refuse (a posted voucher, for one, is corrected by amount only).
// ---------------------------------------------------------------------------

const MONEY_INPUT = /^\d{1,12}(\.\d{1,2})?$/;
const paisa = (v: string) => Math.round(Number(v || 0) * 100);
/** Stable, so the prefilled values are not recomputed (and the form re-seeded) every render. */
const NO_FIELDS: FinanceAmendableField[] = [];

type CorrectionResult = {
  applied: {
    field: string;
    label: string;
    originalValue: string | null;
    newValue: string | null;
    difference: number | null;
    ledger?: { ledgerAmended?: boolean; reversalVoucherNo?: string; correctedVoucherNo?: string };
  }[];
  summary: string;
  ticket: FinanceTicket;
};

type RecordChange = { spec: FinanceAmendableField; from: string; to: string; difference: number | null };

function CorrectRecordDialog({
  ticket,
  live,
  onClose,
  onReload,
  onDeleteRecord,
}: {
  ticket: FinanceTicket;
  live: Record<string, unknown> | null | undefined;
  onClose: () => void;
  /** Refetch the query and its live record — after a conflict. */
  onReload: () => void;
  onDeleteRecord: () => void;
}) {
  const mutation = useFinanceMutation<CorrectionResult>();
  const { format } = useMoney();
  const referenceType = ticket.referenceType!;
  const fields = FINANCE_AMENDABLE_FIELDS[referenceType] ?? NO_FIELDS;
  const typeLabel = FINANCE_TICKET_REFERENCE_LABELS[referenceType];
  const recordDeleted = !live || Boolean(live['deletedAt']);

  const current = useMemo(
    () => Object.fromEntries(fields.map((f) => [f.key, financeAmendableValue(referenceType, live, f.key)])) as Record<string, string>,
    [fields, referenceType, live],
  );

  const [values, setValues] = useState<Record<string, string>>(current);
  const [note, setNote] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [phase, setPhase] = useState<'edit' | 'confirm' | 'done'>('edit');
  const [resolveIntent, setResolveIntent] = useState(true);
  const [conflict, setConflict] = useState<string | null>(null);
  const [result, setResult] = useState<CorrectionResult | null>(null);

  // A reload that brings a newer record re-seeds the form from it — adjusted
  // during render, not in an effect (react-hooks/set-state-in-effect). Not once
  // the correction is done: the refetch it triggers must not wipe the summary.
  const [seededFrom, setSeededFrom] = useState(current);
  if (phase !== 'done' && seededFrom !== current) {
    setSeededFrom(current);
    setValues(current);
    setConflict(null);
    setPhase('edit');
  }

  const recordStatus = String(live?.['status'] ?? '');
  const isApproved = ['approved', 'posted', 'locked'].includes(recordStatus);
  const canResolve = FINANCE_TICKET_TRANSITIONS[ticket.status].includes('resolved') && !ticket.deletedAt;

  const invalid = fields.filter((f) => f.kind === 'money' && !MONEY_INPUT.test((values[f.key] ?? '').trim())).map((f) => f.key);

  const changes: RecordChange[] = fields.flatMap((spec): RecordChange[] => {
    const from = current[spec.key] ?? '';
    const to = (values[spec.key] ?? '').trim();
    if (spec.kind === 'money') {
      if (!MONEY_INPUT.test(to) || paisa(to) === paisa(from)) return [];
      return [{ spec, from, to, difference: (paisa(to) - paisa(from)) / 100 }];
    }
    if (to === from.trim()) return [];
    return [{ spec, from, to, difference: null }];
  });

  const shown = (spec: FinanceAmendableField, v: string) => {
    if (spec.kind === 'money') return format(Number(v || 0));
    if (spec.kind === 'select') return spec.options?.find((o) => o.value === v)?.label ?? (v || '—');
    return v ? `“${v}”` : '—';
  };
  const signed = (d: number) => `${d > 0 ? '+' : '−'}${format(Math.abs(d))}`;
  const repostsLedger = changes.some((c) => c.spec.movesLedger) && ['approved', 'posted', 'locked'].includes(recordStatus);

  const blocked =
    mutation.isPending || recordDeleted || changes.length === 0 || invalid.length > 0 || (isApproved && !confirmed);

  function review(resolve: boolean) {
    setResolveIntent(resolve && canResolve);
    setPhase('confirm');
  }

  async function apply() {
    try {
      const res = await mutation.mutateAsync({
        path: `/api/finance/tickets/${ticket.id}/correct-record`,
        body: {
          edits: changes.map((c) => ({ field: c.spec.key, value: c.to, expected: c.from })),
          ...(note.trim() ? { note: note.trim() } : {}),
          resolve: resolveIntent,
          expectedVersion: ticket.version,
          ...(isApproved ? { confirmOverwrite: confirmed } : {}),
        },
      });
      setResult(res);
      setPhase('done');
      toast.success(
        resolveIntent ? `${ticket.referenceNo} corrected · ${ticket.queryNo} resolved` : `${ticket.referenceNo} corrected`,
      );
    } catch (err) {
      setPhase('edit');
      if (err instanceof ApiError && err.status === 409 && (err.details as { code?: string } | undefined)?.code === 'conflict') {
        setConflict(err.message);
        return;
      }
      toast.error(err instanceof Error ? err.message : 'The correction could not be applied');
    }
  }

  // ---- Done ----
  if (phase === 'done' && result) {
    const resolved = result.ticket.status === 'resolved';
    return (
      <Dialog open onOpenChange={(v) => !v && onClose()}>
        <DialogContent className="overflow-y-auto md:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="h-5 w-5" /> Finance record corrected
            </DialogTitle>
            <DialogDescription>The record itself was changed, and every change is in the query&apos;s history.</DialogDescription>
          </DialogHeader>
          <dl className="space-y-3 text-sm">
            <div>
              <dt className="text-xs text-muted-foreground">Record</dt>
              <dd className="font-mono font-medium">{ticket.referenceNo}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Changes</dt>
              <dd>
                <ul className="space-y-1">
                  {result.applied.map((a) => {
                    const spec = fields.find((f) => f.key === a.field);
                    return (
                      <li key={a.field} className="tabular-nums">
                        <span className="text-muted-foreground">{a.label}: </span>
                        {spec ? shown(spec, a.originalValue ?? '') : a.originalValue} →{' '}
                        <span className="font-medium">{spec ? shown(spec, a.newValue ?? '') : a.newValue}</span>
                        {a.ledger?.ledgerAmended && (
                          <span className="block text-xs text-muted-foreground">
                            {a.ledger.reversalVoucherNo} reversal · {a.ledger.correctedVoucherNo} corrected entry
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </dd>
            </div>
            <div className="flex flex-wrap gap-x-8 gap-y-3">
              <div>
                <dt className="text-xs text-muted-foreground">Query</dt>
                <dd className="font-mono font-medium">{ticket.queryNo}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Status</dt>
                <dd>
                  <QueryStatusBadge status={result.ticket.status} />
                  {!resolved && <span className="ml-2 text-xs text-muted-foreground">(unchanged)</span>}
                </dd>
              </div>
            </div>
          </dl>
          <DialogFooter>
            <Button onClick={onClose}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  // ---- Confirm ----
  if (phase === 'confirm') {
    return (
      <Dialog open onOpenChange={(v) => !v && !mutation.isPending && setPhase('edit')}>
        <DialogContent className="overflow-y-auto md:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{resolveIntent ? 'Apply changes and resolve query?' : `Apply these changes to ${ticket.referenceNo}?`}</DialogTitle>
            <DialogDescription>
              {resolveIntent
                ? `${ticket.referenceNo} is corrected and ${ticket.queryNo} is marked Resolved (Fixed), together — if either fails, neither happens.`
                : `${ticket.referenceNo} is corrected. ${ticket.queryNo} keeps its current status.`}
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-1 items-stretch gap-3 sm:grid-cols-[1fr_auto_1fr]">
            <RecordSide title="Current record" tone="muted">
              {fields.map((spec) => (
                <SideRow key={spec.key} label={spec.label} value={shown(spec, current[spec.key] ?? '')} />
              ))}
            </RecordSide>
            <div className="flex items-center justify-center text-muted-foreground" aria-hidden>
              <ArrowRight className="h-5 w-5 rotate-90 sm:rotate-0" />
            </div>
            <RecordSide title="Changed record" tone="changed">
              {fields.map((spec) => {
                const change = changes.find((c) => c.spec.key === spec.key);
                return (
                  <SideRow
                    key={spec.key}
                    label={spec.label}
                    value={shown(spec, change ? change.to : (current[spec.key] ?? ''))}
                    changed={Boolean(change)}
                    extra={change?.difference ? signed(change.difference) : undefined}
                    negative={(change?.difference ?? 0) < 0}
                  />
                );
              })}
            </RecordSide>
          </div>

          {repostsLedger && (
            <p className="text-xs text-muted-foreground">
              Posted figures are corrected with a reversal of the original voucher and a corrected entry dated today.
              The original stays visible in the ledger.
            </p>
          )}
          <p className="rounded-md bg-muted/60 px-3 py-2 text-sm">
            <span className="text-xs text-muted-foreground">Note: </span>
            {note.trim() || <span className="text-muted-foreground">none — the Query ID is recorded as the reason</span>}
          </p>

          <DialogFooter className="gap-2">
            <Button variant="ghost" disabled={mutation.isPending} onClick={() => setPhase('edit')}>
              Cancel
            </Button>
            <Button variant={isApproved ? 'destructive' : 'default'} disabled={mutation.isPending} onClick={() => void apply()}>
              {mutation.isPending ? (
                <>
                  <Loader2 className="mr-1 h-4 w-4 animate-spin" /> Applying…
                </>
              ) : resolveIntent ? (
                'Apply & Resolve'
              ) : (
                'Apply changes'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  // ---- Edit ----
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="overflow-y-auto md:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            Correct record — <span className="font-mono">{ticket.referenceNo}</span>
          </DialogTitle>
          <DialogDescription>
            {typeLabel} {ticket.referenceNo}
            {live?.['branchName'] ? ` — ${String(live['branchName'])}` : ''}
            {recordStatus ? ` · ${recordStatus.replace(/_/g, ' ')}` : ''}. Changes are written to the record itself, not to
            the query.
          </DialogDescription>
        </DialogHeader>

        {recordDeleted ? (
          <p className="text-sm text-muted-foreground">
            {ticket.referenceNo} has been deleted, so there is nothing left to correct.
          </p>
        ) : fields.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing on this record can be changed directly.</p>
        ) : (
          <div className="space-y-4">
            {conflict && (
              <div className="flex flex-col gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm sm:flex-row sm:items-center sm:justify-between dark:border-amber-900 dark:bg-amber-950/40">
                <p className="flex gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  {conflict}
                </p>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setConflict(null);
                    onReload();
                  }}
                >
                  <RotateCcw className="mr-1 h-4 w-4" /> Reload latest
                </Button>
              </div>
            )}

            {referenceType === 'ledger_entry' && (
              <p className="rounded-md bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
                A posted voucher is corrected by its amount only — its description, date and ledger head are part of the
                entry. Applying posts a reversal of {ticket.referenceNo} and a corrected entry dated today.
              </p>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {fields.map((spec) => {
                const id = `cr-${spec.key}`;
                const change = changes.find((c) => c.spec.key === spec.key);
                const bad = invalid.includes(spec.key);
                return (
                  <div key={spec.key} className={cn('space-y-1', spec.kind === 'text' && 'sm:col-span-2')}>
                    <Label htmlFor={id}>{spec.label}</Label>
                    {spec.kind === 'select' ? (
                      <select
                        id={id}
                        value={values[spec.key] ?? ''}
                        onChange={(e) => setValues((prev) => ({ ...prev, [spec.key]: e.target.value }))}
                        className={selectClass}
                      >
                        {!(spec.options ?? []).some((o) => o.value === current[spec.key]) && (
                          <option value={current[spec.key] ?? ''}>{current[spec.key] || '—'}</option>
                        )}
                        {(spec.options ?? []).map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <Input
                        id={id}
                        value={values[spec.key] ?? ''}
                        onChange={(e) =>
                          setValues((prev) => ({
                            ...prev,
                            [spec.key]: spec.kind === 'money' ? e.target.value.replace(/[^\d.]/g, '') : e.target.value,
                          }))
                        }
                        inputMode={spec.kind === 'money' ? 'decimal' : 'text'}
                        maxLength={spec.kind === 'money' ? 16 : 500}
                        aria-invalid={bad || undefined}
                        className={cn(spec.kind === 'money' && 'tabular-nums', bad && 'border-destructive')}
                      />
                    )}
                    {bad ? (
                      <p className="text-xs text-destructive">Enter an amount of 0 or more, with at most 2 decimals.</p>
                    ) : change ? (
                      <p className="text-xs text-muted-foreground">
                        Was {shown(spec, change.from)}
                        {change.difference !== null && (
                          <span className={cn('ml-1 font-medium', change.difference < 0 ? 'text-destructive' : 'text-emerald-600 dark:text-emerald-400')}>
                            ({signed(change.difference)})
                          </span>
                        )}
                      </p>
                    ) : null}
                  </div>
                );
              })}
            </div>

            <Separator />

            <section className="space-y-2">
              <h4 className="text-sm font-semibold">Changes</h4>
              {changes.length === 0 ? (
                <p className="text-sm text-muted-foreground">No changes detected.</p>
              ) : (
                <ul className="space-y-1.5">
                  {changes.map((c) => (
                    <li key={c.spec.key} className="flex flex-wrap items-baseline gap-x-2 text-sm tabular-nums">
                      <span className="w-full text-muted-foreground sm:w-32 sm:shrink-0">{c.spec.label}</span>
                      <span className="text-muted-foreground line-through decoration-muted-foreground/50">{shown(c.spec, c.from)}</span>
                      <span className="text-muted-foreground">→</span>
                      <span className="font-medium">{shown(c.spec, c.to)}</span>
                      {c.difference !== null && (
                        <span className={c.difference < 0 ? 'text-destructive' : 'text-emerald-600 dark:text-emerald-400'}>
                          {signed(c.difference)}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {isApproved && changes.length > 0 && (
              <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm">
                <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="mt-0.5 h-4 w-4" />
                <span>
                  {ticket.referenceNo} is an approved financial record. I understand this overwrites it, and that the change is
                  recorded in the audit trail against {ticket.queryNo}.
                </span>
              </label>
            )}

            <div className="space-y-1">
              <Label htmlFor="cr-note">Note (optional)</Label>
              <Textarea id="cr-note" value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={2000} placeholder="Reason for the change" />
            </div>

            {!canResolve && (
              <p className="text-xs text-muted-foreground">
                {ticket.queryNo} is {FINANCE_TICKET_STATUS_LABELS[ticket.status]}, so the correction is applied without changing its status.
              </p>
            )}
          </div>
        )}

        <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-between">
          <Button
            variant="ghost"
            className="text-destructive"
            disabled={mutation.isPending || recordDeleted}
            onClick={onDeleteRecord}
          >
            <Trash2 className="mr-1 h-4 w-4" /> Delete record
          </Button>
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            {canResolve && (
              <Button variant="secondary" disabled={blocked} onClick={() => review(false)} title="Correct the record and leave the query open">
                Apply only
              </Button>
            )}
            <Button disabled={blocked} onClick={() => review(canResolve)}>
              {canResolve ? 'Apply & Resolve' : 'Apply correction'}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RecordSide({ title, tone, children }: { title: string; tone: 'muted' | 'changed'; children: React.ReactNode }) {
  return (
    <div className={cn('min-w-0 rounded-lg border p-3', tone === 'muted' ? 'bg-muted/40' : 'border-primary/40 bg-primary/5')}>
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</p>
      <dl className="space-y-1.5">{children}</dl>
    </div>
  );
}

function SideRow({
  label,
  value,
  changed,
  extra,
  negative,
}: {
  label: string;
  value: string;
  changed?: boolean;
  extra?: string;
  negative?: boolean;
}) {
  return (
    <div className="flex min-w-0 justify-between gap-3 text-sm">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className={cn('min-w-0 break-words text-right tabular-nums', changed && 'font-semibold')}>
        {value}
        {extra && (
          <span className={cn('block text-xs font-medium', negative ? 'text-destructive' : 'text-emerald-600 dark:text-emerald-400')}>
            {extra}
          </span>
        )}
      </dd>
    </div>
  );
}

function DeleteRecordDialog({ ticket, onClose, onDone }: { ticket: FinanceTicket; onClose: () => void; onDone: () => void }) {
  const mutation = useFinanceMutation();
  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);

  async function submit() {
    try {
      await mutation.mutateAsync({
        path: `/api/finance/tickets/${ticket.id}/record`,
        method: 'DELETE',
        body: { reason: reason.trim(), confirmDelete: true },
      });
      toast.success(
        ticket.referenceType === 'cash_transfer'
          ? 'Cash deposit deleted successfully.'
          : `${ticket.referenceNo} deleted`,
      );
      onDone();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'The record could not be deleted');
    }
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="md:max-w-lg">
        <DialogHeader>
          <DialogTitle>Delete {ticket.referenceNo}?</DialogTitle>
          <DialogDescription>
            The record is removed from the books but kept on file — it stays readable to an Admin, stamped
            with your name, your reason and {ticket.queryNo}.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <p>
              <span className="font-semibold">Warning:</span> you are about to modify an approved financial record.
              This action will be recorded in the audit trail.
              {ticket.referenceType === 'ledger_entry' && (
                <>
                  {' '}
                  This is a posted voucher: deleting it recomputes the running balance on every later entry. To
                  correct a wrong figure without that, cancel and use Correct record instead.
                </>
              )}
              {ticket.referenceType === 'loan_entry' && (
                <>
                  {' '}
                  It disappears from the Loan Ledger, the client&apos;s details and the exports, and leaves the
                  client&apos;s balance. If it is an approved payment, its PV or RV leaves the Daily Ledger with it.
                  Only this query and the audit trail still show it.
                </>
              )}
              {ticket.referenceType === 'cash_transfer' && (
                <>
                  {' '}
                  If this deposit was approved, its RV- entries are removed from the Daily Ledger with it and the
                  running balance is recomputed. No reversal or other entry is posted in their place. The deposit
                  drops out of the branch&apos;s lists and the production slip.
                </>
              )}
            </p>
          </div>
          <div className="space-y-1">
            <Label htmlFor="del-reason">Reason</Label>
            <Textarea id="del-reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={3} autoFocus />
          </div>
          <label className="flex cursor-pointer items-start gap-2 rounded-lg border p-3 text-sm">
            <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="mt-0.5" />
            <span>I confirm this financial record should be deleted.</span>
          </label>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="destructive" disabled={mutation.isPending || reason.trim().length < 3 || !confirmed} onClick={() => void submit()}>
            {mutation.isPending ? 'Deleting…' : 'Delete record'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Status (§10) — resolve / reject / review / wait / close
// ---------------------------------------------------------------------------

export function StatusDialog({
  ticket,
  target,
  onClose,
  onDone,
}: {
  ticket: FinanceTicket;
  target: FinanceTicketStatus;
  onClose: () => void;
  onDone: () => void;
}) {
  const mutation = useFinanceMutation();
  const [response, setResponse] = useState(ticket.adminResponse ?? '');
  const [note, setNote] = useState(ticket.resolutionNote ?? '');
  const [amount, setAmount] = useState(ticket.resolutionAmount === null ? '' : String(ticket.resolutionAmount));
  const [resolutionType, setResolutionType] = useState<FinanceResolutionType>(target === 'rejected' ? 'rejected' : 'fixed');

  const terminal = target === 'resolved' || target === 'rejected';
  const label = FINANCE_TICKET_STATUS_LABELS[target];

  async function submit() {
    try {
      await mutation.mutateAsync({
        path: `/api/finance/tickets/${ticket.id}/status`,
        method: 'PATCH',
        body: {
          status: target,
          ...(terminal ? { resolutionType } : {}),
          ...(response.trim() && response.trim() !== (ticket.adminResponse ?? '') ? { adminResponse: response.trim() } : {}),
          ...(note.trim() && note.trim() !== (ticket.resolutionNote ?? '') ? { resolutionNote: note.trim() } : {}),
          ...(terminal ? { resolutionAmount: amount.trim() === '' ? null : Number(amount) } : {}),
        },
      });
      toast.success(`${ticket.queryNo} — ${label}`);
      onDone();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'The query could not be updated');
    }
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="md:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {label} — {ticket.queryNo}
          </DialogTitle>
          <DialogDescription>
            {target === 'under_review'
              ? 'Marks the query as being investigated. The raiser sees the change.'
              : target === 'waiting_for_finance'
                ? 'Asks the raiser for more. Their next message puts it back under review automatically.'
                : target === 'closed'
                  ? 'Files the query. Nothing further can be added to it.'
                  : 'Your response goes back to whoever raised it. It can be reopened later, and the answer you give here is kept if it is.'}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {terminal && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="st-resolution-type">Resolution type</Label>
                <select
                  id="st-resolution-type"
                  value={resolutionType}
                  onChange={(e) => setResolutionType(e.target.value as FinanceResolutionType)}
                  className={selectClass}
                >
                  {FINANCE_RESOLUTION_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {FINANCE_RESOLUTION_TYPE_LABELS[t]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="st-amount">Resolution amount</Label>
                <Input
                  id="st-amount"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))}
                  inputMode="decimal"
                  placeholder="Optional — the correct figure"
                  className="tabular-nums"
                />
              </div>
            </div>
          )}

          <div className="space-y-1">
            <Label htmlFor="st-response">Admin response{terminal ? '' : ' (optional)'}</Label>
            <Textarea
              id="st-response"
              value={response}
              onChange={(e) => setResponse(e.target.value)}
              rows={3}
              placeholder={target === 'waiting_for_finance' ? 'What do you need from them?' : 'What you found, or what was done'}
              autoFocus
            />
          </div>

          {terminal && (
            <div className="space-y-1">
              <Label htmlFor="st-note">Resolution details (optional)</Label>
              <Textarea id="st-note" value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="Any further detail for the record" />
            </div>
          )}
          {terminal && (
            <p className="text-xs text-muted-foreground">
              A resolution amount is a statement on the query. It does not change any expense, income, sale,
              payment or ledger entry — use Correct record for that.
            </p>
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant={target === 'rejected' ? 'destructive' : 'default'}
            disabled={mutation.isPending || (terminal && !response.trim() && !note.trim())}
            onClick={() => void submit()}
          >
            {mutation.isPending ? 'Saving…' : label}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Assign
// ---------------------------------------------------------------------------

export function AssignDialog({ ticket, onClose, onDone }: { ticket: FinanceTicket; onClose: () => void; onDone: () => void }) {
  const { token } = useAuth();
  const mutation = useFinanceMutation();
  const [admins, setAdmins] = useState<{ id: string; label: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [assignedTo, setAssignedTo] = useState<string>(ticket.assignedTo ?? '');

  useEffect(() => {
    let cancelled = false;
    apiCall<{ users: { id: string; displayName?: string | null; email: string; role: string }[] }>('/api/users?status=active', {}, token)
      .then((res) => {
        if (cancelled) return;
        setAdmins(
          (res.users ?? [])
            .filter((u) => financeHelpDeskCan(u.role, 'respond'))
            .map((u) => ({ id: u.id, label: u.displayName || u.email })),
        );
      })
      .catch(() => {
        if (!cancelled) setAdmins([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  async function submit() {
    try {
      await mutation.mutateAsync({
        path: `/api/finance/tickets/${ticket.id}/assign`,
        method: 'PATCH',
        body: { assignedTo: assignedTo || null },
      });
      toast.success(assignedTo ? `${ticket.queryNo} assigned` : `${ticket.queryNo} unassigned`);
      onDone();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'The query could not be assigned');
    }
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="md:max-w-md">
        <DialogHeader>
          <DialogTitle>Assign {ticket.queryNo}</DialogTitle>
          <DialogDescription>Only an Admin can action a Help Desk query, so only Admins appear here.</DialogDescription>
        </DialogHeader>
        <div className="space-y-1">
          <Label htmlFor="as-admin">Assigned admin</Label>
          <select id="as-admin" value={assignedTo} onChange={(e) => setAssignedTo(e.target.value)} disabled={loading} className={selectClass}>
            <option value="">Unassigned</option>
            {/* Still named while it is theirs, but not a choice any more. */}
            {!loading && ticket.assignedTo && !admins.some((a) => a.id === ticket.assignedTo) && (
              <option value={ticket.assignedTo} disabled>
                {ticket.assignedToName ?? 'Former admin'} (deactivated)
              </option>
            )}
            {admins.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label}
              </option>
            ))}
          </select>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={mutation.isPending || loading || assignedTo === (ticket.assignedTo ?? '')} onClick={() => void submit()}>
            {mutation.isPending ? 'Saving…' : 'Save'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Delete the QUERY (§8) — soft, with reason
// ---------------------------------------------------------------------------

export function DeleteQueryDialog({ ticket, onClose, onDone }: { ticket: FinanceTicket; onClose: () => void; onDone: () => void }) {
  const mutation = useFinanceMutation();
  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [raisingNew, setRaisingNew] = useState(false);
  // A query can be recreated once; a draft never reaches this dialog.
  const canRaiseNew = !ticket.recreatedAsId && ticket.status !== 'draft';

  if (raisingNew) {
    return (
      <QuickFeedDialog
        ticket={ticket}
        mode="recreate"
        deleteOriginalReason={reason.trim()}
        onClose={() => setRaisingNew(false)}
        onDone={() => onDone()}
      />
    );
  }

  async function submit() {
    try {
      await mutation.mutateAsync({
        path: `/api/finance/tickets/${ticket.id}`,
        method: 'DELETE',
        body: { reason: reason.trim(), confirmDelete: true },
      });
      toast.success(`${ticket.queryNo} deleted`);
      onDone();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'The query could not be deleted');
    }
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="md:max-w-lg">
        <DialogHeader>
          <DialogTitle>Delete query?</DialogTitle>
          <DialogDescription>
            <span className="font-mono">{ticket.queryNo}</span> — {ticket.subject}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="flex gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-900 dark:bg-amber-950/40">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <div className="space-y-1">
              <p>
                The query is marked deleted and leaves the desk. It is not erased: it stays under Deleted
                Queries, keeps its history, and can be restored.
              </p>
              <p className="text-muted-foreground">
                The financial record this query is about is <strong>not</strong> touched.
              </p>
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="dq-reason">Reason</Label>
            <Textarea id="dq-reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={3} placeholder="Why is this query being removed from the desk?" autoFocus />
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="mt-1 h-4 w-4" />
            <span>I want to delete this query.</span>
          </label>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="outline"
            disabled={mutation.isPending || reason.trim().length < 3 || !confirmed || !canRaiseNew}
            title={
              canRaiseNew
                ? 'Open a new query filled in from this one; this one is deleted once the new one is saved'
                : `Already recreated as ${ticket.recreatedAsQueryNo}`
            }
            onClick={() => setRaisingNew(true)}
          >
            <Copy className="mr-1.5 h-4 w-4" /> Delete &amp; raise new
          </Button>
          <Button variant="destructive" disabled={mutation.isPending || reason.trim().length < 3 || !confirmed} onClick={() => void submit()}>
            {mutation.isPending ? 'Deleting…' : 'Delete query'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Reopen (§10)
// ---------------------------------------------------------------------------

export function ReopenDialog({ ticket, isAdmin, onClose, onDone }: { ticket: FinanceTicket; isAdmin: boolean; onClose: () => void; onDone: () => void }) {
  const mutation = useFinanceMutation();
  const [reason, setReason] = useState('');

  async function submit() {
    try {
      await mutation.mutateAsync({
        path: `/api/finance/tickets/${ticket.id}/reopen`,
        method: 'POST',
        body: { reason: reason.trim() },
      });
      toast.success(isAdmin ? `${ticket.queryNo} reopened` : 'Reopen requested — the Admin has been notified');
      onDone();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'The query could not be reopened');
    }
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="md:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {isAdmin ? 'Reopen' : 'Request reopen'} — {ticket.queryNo}
          </DialogTitle>
          <DialogDescription>
            {isAdmin
              ? 'The query goes back to Reopened and can be answered again. The current resolution is kept in full and stays readable in the history.'
              : 'Asks the Admin to look at this again. The query stays as it is until they do.'}
          </DialogDescription>
        </DialogHeader>
        {(ticket.adminResponse || ticket.resolutionNote) && (
          <div className="rounded-lg border bg-muted/40 p-3 text-sm">
            <p className="text-xs text-muted-foreground">
              The resolution being disputed
              {ticket.resolutionType ? ` · ${FINANCE_RESOLUTION_TYPE_LABELS[ticket.resolutionType]}` : ''}
            </p>
            <p className="mt-1 whitespace-pre-wrap">{ticket.adminResponse ?? ticket.resolutionNote}</p>
          </div>
        )}
        <div className="space-y-1">
          <Label htmlFor="ro-reason">Reason</Label>
          <Textarea id="ro-reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={3} placeholder="What is still wrong with this?" autoFocus />
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={mutation.isPending || reason.trim().length < 3} onClick={() => void submit()}>
            {mutation.isPending ? 'Sending…' : isAdmin ? 'Reopen query' : 'Request reopen'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Admin Response (§11) — editable for an Admin, read-only for the raiser
// ---------------------------------------------------------------------------

function ResponsePanel({ ticket, isAdmin, onSaved }: { ticket: FinanceTicket; isAdmin: boolean; onSaved: () => void }) {
  const mutation = useFinanceMutation();
  const { format: money } = useMoney();
  const [response, setResponse] = useState(ticket.adminResponse ?? '');
  const [resolution, setResolution] = useState(ticket.resolutionNote ?? '');
  const [amount, setAmount] = useState(ticket.resolutionAmount === null ? '' : String(ticket.resolutionAmount));
  const [internal, setInternal] = useState(ticket.internalNote ?? '');

  const editable = isAdmin && !ticket.deletedAt && ticket.status !== 'draft';

  const changed =
    response.trim() !== (ticket.adminResponse ?? '') ||
    resolution.trim() !== (ticket.resolutionNote ?? '') ||
    (amount.trim() === '' ? null : Number(amount)) !== ticket.resolutionAmount ||
    internal.trim() !== (ticket.internalNote ?? '');

  async function save() {
    try {
      await mutation.mutateAsync({
        path: `/api/finance/tickets/${ticket.id}/response`,
        body: {
          ...(response.trim() !== (ticket.adminResponse ?? '') ? { adminResponse: response.trim() } : {}),
          ...(resolution.trim() !== (ticket.resolutionNote ?? '') ? { resolutionNote: resolution.trim() } : {}),
          ...((amount.trim() === '' ? null : Number(amount)) !== ticket.resolutionAmount
            ? { resolutionAmount: amount.trim() === '' ? null : Number(amount) }
            : {}),
          ...(internal.trim() !== (ticket.internalNote ?? '') ? { internalNote: internal.trim() } : {}),
        },
      });
      toast.success(`${ticket.queryNo} — response saved`);
      onSaved();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'The response could not be saved');
    }
  }

  const hasAnything = ticket.adminResponse || ticket.resolutionNote || ticket.resolutionAmount !== null || ticket.resolvedAt;
  if (!editable && !hasAnything) return null;

  return (
    <section className="space-y-3">
      <h4 className="flex items-center gap-2 text-sm font-semibold">
        <ShieldCheck className="h-4 w-4" /> Admin Response
      </h4>

      {editable ? (
        <div className="space-y-3 rounded-lg border p-3">
          <div className="space-y-1">
            <Label htmlFor="rp-response">Admin response</Label>
            <Textarea id="rp-response" value={response} onChange={(e) => setResponse(e.target.value)} rows={3} placeholder="What you found, or what was done. The raiser reads this." />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="rp-resolution">Resolution</Label>
              <Textarea id="rp-resolution" value={resolution} onChange={(e) => setResolution(e.target.value)} rows={2} placeholder="Optional — the closing detail" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="rp-amount">Resolution amount</Label>
              <Input
                id="rp-amount"
                value={amount}
                onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))}
                inputMode="decimal"
                placeholder="Optional — the correct figure"
                className="tabular-nums"
              />
              <p className="text-xs text-muted-foreground">A statement on the query. It changes no financial record.</p>
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="rp-internal">Internal notes</Label>
            <Textarea id="rp-internal" value={internal} onChange={(e) => setInternal(e.target.value)} rows={2} placeholder="Admin-only. The raiser never receives this field." className="border-dashed" />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              {ticket.respondedByName && (
                <span>
                  Responded by {ticket.respondedByName} · {formatQueryDate(ticket.respondedAt)}
                </span>
              )}
              {ticket.resolvedByName && (
                <span>
                  Resolved by {ticket.resolvedByName} · {formatQueryDate(ticket.resolvedAt)}
                  {ticket.resolutionType ? ` · ${FINANCE_RESOLUTION_TYPE_LABELS[ticket.resolutionType]}` : ''}
                </span>
              )}
            </dl>
            <Button size="sm" variant="secondary" disabled={mutation.isPending || !changed} onClick={() => void save()}>
              {mutation.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Save className="mr-1 h-4 w-4" />}
              Save response
            </Button>
          </div>
        </div>
      ) : (
        <>
          {ticket.adminResponse && (
            <p className="whitespace-pre-wrap rounded-md bg-muted/60 px-3 py-2 text-sm">{ticket.adminResponse}</p>
          )}
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Field label="Admin">{ticket.respondedByName || ticket.resolvedByName || '—'}</Field>
            <Field label="Responded">{formatQueryDate(ticket.respondedAt ?? ticket.resolvedAt)}</Field>
            <Field label="Status">{FINANCE_TICKET_STATUS_LABELS[ticket.status]}</Field>
            {ticket.resolutionType && <Field label="Resolution type">{FINANCE_RESOLUTION_TYPE_LABELS[ticket.resolutionType]}</Field>}
            {ticket.resolutionAmount !== null && <Field label="Resolution amount">{money(ticket.resolutionAmount)}</Field>}
            {ticket.resolvedAt && <Field label="Resolved">{formatQueryDate(ticket.resolvedAt)}</Field>}
          </dl>
          {ticket.resolutionNote && (
            <div>
              <p className="text-xs text-muted-foreground">Resolution details</p>
              <p className="whitespace-pre-wrap text-sm">{ticket.resolutionNote}</p>
            </div>
          )}
        </>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Quick Edit / Amend / Recreate — the feeding form in its own dialog, opened
// straight from a row in the queue (the branch queue's Edit-from-the-row shape)
// ---------------------------------------------------------------------------

export type QuickFeedMode = 'edit' | 'amend' | 'recreate';

export function QuickFeedDialog({
  ticket,
  mode,
  onClose,
  onDone,
  deleteOriginalReason,
}: {
  ticket: FinanceTicket;
  mode: QuickFeedMode;
  onClose: () => void;
  /** Called with the ticket the change produced — the NEW one on recreate. */
  onDone: (result: FinanceTicket | null) => void;
  /**
   * Recreate only: once the new query is saved, delete the original with this
   * reason ("Delete & raise new"). The new query is created first, so backing
   * out of the form leaves the original untouched.
   */
  deleteOriginalReason?: string;
}) {
  const { token } = useAuth();
  const mutation = useFinanceMutation<{ ticket: FinanceTicket }>();
  const { data: branches = [] } = useBranches(token ?? '', { enabled: Boolean(token) });
  const base = useMemo(() => feedFromTicket(ticket), [ticket]);
  const [feed, setFeed] = useState<FeedState>(base);
  const [reason, setReason] = useState(deleteOriginalReason ?? '');
  const replacing = mode === 'recreate' && deleteOriginalReason !== undefined;
  const diff = useMemo(() => feedDiff(base, feed), [base, feed]);
  const dirty = Object.keys(diff).length > 0;
  const incomplete = feed.subject.trim().length < 3 || feed.description.trim().length < 3;

  const title = mode === 'edit' ? 'Edit' : mode === 'amend' ? 'Amend' : replacing ? 'Raise new query in place of' : 'Recreate';
  const description =
    mode === 'edit'
      ? 'Changes the query, not the financial record behind it. The previous values are kept as a version and the raiser is told why.'
      : mode === 'amend'
        ? 'Saves the form as a new version, marks the query AMENDED and keeps every previous version. Nothing on the books changes.'
        : replacing
          ? `Creates a NEW query under a new Query ID with the form as it stands, then deletes ${ticket.queryNo}. Both point at each other, and ${ticket.queryNo} can still be restored from Deleted.`
          : 'Creates a NEW query under a new Query ID with the form as it stands. This query is left as it is and both point at each other.';

  async function submit() {
    const path =
      mode === 'edit'
        ? `/api/finance/tickets/${ticket.id}`
        : mode === 'amend'
          ? `/api/finance/tickets/${ticket.id}/amend-query`
          : `/api/finance/tickets/${ticket.id}/recreate`;
    try {
      const result = await mutation.mutateAsync({
        path,
        method: mode === 'edit' ? 'PATCH' : 'POST',
        body: { ...diff, reason: reason.trim() },
      });
      if (replacing) {
        const newNo = result.ticket.queryNo;
        try {
          await mutation.mutateAsync({
            path: `/api/finance/tickets/${ticket.id}`,
            method: 'DELETE',
            body: { reason: deleteOriginalReason!.trim(), confirmDelete: true },
          });
          toast.success(`${newNo} raised · ${ticket.queryNo} deleted`);
        } catch (err) {
          const why = err instanceof Error ? err.message : 'unknown error';
          toast.error(`${newNo} was raised, but ${ticket.queryNo} could not be deleted (${why}). Delete it from the queue.`);
        }
        onDone(result.ticket ?? null);
        return;
      }
      toast.success(
        mode === 'edit'
          ? `${ticket.queryNo} updated`
          : mode === 'amend'
            ? `${ticket.queryNo} amended`
            : `${result.ticket.queryNo} created from ${ticket.queryNo}`,
      );
      onDone(result.ticket ?? null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'The change could not be saved');
    }
  }

  const blocked =
    mutation.isPending || incomplete || reason.trim().length < 3 || (mode === 'edit' && !dirty);

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="overflow-y-auto md:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            {title} <span className="font-mono">{ticket.queryNo}</span>
            <QueryStatusBadge status={ticket.status} />
            <Badge variant="outline" className="font-mono text-[10px]">v{ticket.version}</Badge>
          </DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        <QueryFeedForm value={feed} onChange={setFeed} branches={branches} idPrefix={`qk-${mode}`} />

        <div className="space-y-1">
          <Label htmlFor="qk-reason">Reason</Label>
          <Textarea
            id="qk-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={2}
            placeholder={
              mode === 'recreate' ? 'Why the original needs to be submitted again' : 'e.g. Corrected transaction amount'
            }
          />
          {dirty && (
            <p className="text-xs text-muted-foreground">Changing: {feedChangeLabels(diff).join(', ')}</p>
          )}
          {mode === 'edit' && !dirty && (
            <p className="text-xs text-muted-foreground">Change a field above to enable Save.</p>
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button variant={mode === 'edit' ? 'default' : 'secondary'} disabled={blocked} onClick={() => void submit()}>
            {mutation.isPending
              ? 'Saving…'
              : mode === 'edit'
                ? 'Save changes'
                : mode === 'amend'
                  ? 'Amend query'
                  : replacing
                    ? `Raise new & delete ${ticket.queryNo}`
                    : 'Recreate query'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// The body — mounted once the query is loaded, keyed on its version
// ---------------------------------------------------------------------------

type Pending =
  | { kind: 'save' }
  | { kind: 'amend' }
  | { kind: 'recreate' }
  | { kind: 'restore' }
  | { kind: 'assign' }
  | { kind: 'deleteQuery' }
  | { kind: 'deleteRecord' }
  | { kind: 'reopen' }
  | { kind: 'history' }
  | { kind: 'status'; target: FinanceTicketStatus };

function QueryDetailBody({
  ticket,
  live,
  onClose,
  onRefetch,
  onOpenOther,
  onCorrectRecord,
}: {
  ticket: FinanceTicket;
  live: Record<string, unknown> | null | undefined;
  onClose: () => void;
  onRefetch: () => void;
  onOpenOther?: (id: string) => void;
  /** Opens Correct record — hosted by the outer dialog so it outlives this body's remount. */
  onCorrectRecord: () => void;
}) {
  const abilities = useHelpDeskAbilities();
  const { user, token } = useAuth();
  const mutation = useFinanceMutation();
  const { data: branches = [] } = useBranches(token ?? '', { enabled: Boolean(token) });

  const base = useMemo(() => feedFromTicket(ticket), [ticket]);
  const [feed, setFeed] = useState<FeedState>(base);
  const [draftPhotos, setDraftPhotos] = useState<Attachment[]>([]);
  const [pending, setPending] = useState<Pending | null>(null);

  const diff = useMemo(() => feedDiff(base, feed), [base, feed]);
  const dirty = Object.keys(diff).length > 0;

  const queryDeleted = Boolean(ticket.deletedAt);
  const isDraft = ticket.status === 'draft';
  const ownDraft = isDraft && ticket.raisedBy === user?.uid;
  const terminal = isFinanceTicketTerminal(ticket.status);

  // Who may FEED the form right now. An Admin on a live (or terminal) query;
  // the raiser on their own draft. A deleted query is read-only until restored.
  const adminFeeds = abilities.admin && !queryDeleted && !isDraft;
  const canFeed = adminFeeds || ownDraft;

  const canTouchRecord =
    abilities.admin && Boolean(ticket.referenceType) && Boolean(ticket.referenceId) && isFinanceRecordAmendable(ticket.referenceType) && !queryDeleted;
  const referenceIsInformational = Boolean(ticket.referenceType) && !isFinanceRecordAmendable(ticket.referenceType);
  const recordDeleted = Boolean(live?.['deletedAt']);

  const reopenable = (FINANCE_TICKET_REOPENABLE_STATUSES as readonly FinanceTicketStatus[]).includes(ticket.status);
  const canReopen = abilities.admin && reopenable && !queryDeleted;
  const canRequestReopen = !abilities.admin && reopenable && !queryDeleted && ticket.raisedBy === user?.uid;

  const nextStatuses = queryDeleted || isDraft ? [] : FINANCE_TICKET_TRANSITIONS[ticket.status];

  function done() {
    setPending(null);
    onRefetch();
  }

  async function run<T = unknown>(path: string, method: string, body: unknown, success: string): Promise<T | null> {
    try {
      const result = (await mutation.mutateAsync({ path, method, body })) as T;
      toast.success(success);
      return result;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'The change could not be saved');
      return null;
    }
  }

  async function saveChanges(reason: string) {
    const ok = await run(`/api/finance/tickets/${ticket.id}`, 'PATCH', { ...diff, reason }, `${ticket.queryNo} updated`);
    if (ok) done();
  }

  async function amend(reason: string) {
    const ok = await run(`/api/finance/tickets/${ticket.id}/amend-query`, 'POST', { ...diff, reason }, `${ticket.queryNo} amended`);
    if (ok) done();
  }

  async function recreate(reason: string) {
    const result = await run<{ ticket: FinanceTicket }>(
      `/api/finance/tickets/${ticket.id}/recreate`,
      'POST',
      { ...diff, reason },
      'Query recreated',
    );
    if (result) {
      setPending(null);
      toast.success(`${result.ticket.queryNo} created from ${ticket.queryNo}`);
      if (onOpenOther) onOpenOther(result.ticket.id);
      else onRefetch();
    }
  }

  async function restore(reason: string) {
    const ok = await run(`/api/finance/tickets/${ticket.id}/restore`, 'POST', { reason }, `${ticket.queryNo} restored`);
    if (ok) done();
  }

  async function saveDraft() {
    const ok = await run(
      `/api/finance/tickets/${ticket.id}/draft`,
      'PATCH',
      { ...feedToPayload(feed), attachmentIds: draftPhotos.map((p) => p.id) },
      'Draft saved',
    );
    if (ok) {
      setDraftPhotos([]);
      onRefetch();
    }
  }

  async function submitDraft() {
    if (dirty || draftPhotos.length) {
      const saved = await run(
        `/api/finance/tickets/${ticket.id}/draft`,
        'PATCH',
        { ...feedToPayload(feed), attachmentIds: draftPhotos.map((p) => p.id) },
        'Draft saved',
      );
      if (!saved) return;
    }
    const ok = await run(`/api/finance/tickets/${ticket.id}/submit`, 'POST', undefined, `${ticket.queryNo} sent to the Admin`);
    if (ok) {
      setDraftPhotos([]);
      onRefetch();
    }
  }

  const feedIncomplete = feed.subject.trim().length < 3 || feed.description.trim().length < 3;

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex flex-wrap items-center gap-2">
          <span className="font-mono">{ticket.queryNo}</span>
          {queryDeleted ? <Badge variant="destructive">Deleted</Badge> : <QueryStatusBadge status={ticket.status} />}
          <QueryPriorityBadge priority={ticket.priority} />
          <Badge variant="outline" className="font-mono text-[10px]">
            v{ticket.version}
          </Badge>
        </DialogTitle>
        <DialogDescription className="flex flex-wrap gap-x-3 gap-y-0.5">
          <span>
            {ticket.raisedByName || '—'} · {formatQueryDate(ticket.createdAt)}
          </span>
          {ticket.branchName && <span>· {ticket.branchName}</span>}
          {ticket.assignedToName && <span>· Assigned to {ticket.assignedToName}</span>}
          {ticket.recreatedFromQueryNo && <span>· Recreated from {ticket.recreatedFromQueryNo}</span>}
          {ticket.recreatedAsQueryNo && <span>· Recreated as {ticket.recreatedAsQueryNo}</span>}
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-6">
        {queryDeleted && (
          <div className="flex gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm">
            <Trash2 className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
            <div>
              <p className="font-medium text-destructive">
                Deleted by {ticket.deletedByName ?? '—'} on {formatQueryDate(ticket.deletedAt)}
              </p>
              <p className="text-muted-foreground">Reason: {ticket.deleteReason ?? '—'}</p>
              {abilities.admin && <p className="mt-1 text-xs text-muted-foreground">Restore it to edit or answer it again.</p>}
            </div>
          </div>
        )}
        {ticket.restoredAt && !queryDeleted && (
          <p className="rounded-md bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
            Restored by {ticket.restoredByName ?? '—'} on {formatQueryDate(ticket.restoredAt)} — {ticket.restoreReason}
          </p>
        )}
        {ticket.amendedAt && (
          <p className="rounded-md bg-teal-50 px-3 py-2 text-xs text-teal-800 dark:bg-teal-950/40 dark:text-teal-300">
            Amended {ticket.amendCount}× — last by {ticket.amendedByName ?? '—'} on {formatQueryDate(ticket.amendedAt)}. Every
            version is in View History.
          </p>
        )}

        {/* ---- The feeding form (§4) ---- */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-semibold">Query</h4>
            {canFeed && dirty && (
              <span className="text-xs text-amber-700 dark:text-amber-400">
                Unsaved: {feedChangeLabels(diff).join(', ')}
              </span>
            )}
          </div>
          <QueryFeedForm value={feed} onChange={setFeed} branches={branches} readOnly={!canFeed} idPrefix={`qd-${ticket.id.slice(0, 8)}`} />

          {ownDraft ? (
            <PhotoCapture entity="finance_ticket" value={draftPhotos} onChange={setDraftPhotos} label="Add attachments" hint="Optional" />
          ) : null}
          <AttachmentGallery attachments={ticket.attachments} title="Attachments" emptyText="No attachments" />
          {!canFeed && !abilities.admin && !isDraft && (
            <p className="text-xs text-muted-foreground">Submitted queries are changed only by an Admin. Add anything further in the conversation below.</p>
          )}
        </section>

        {/* ---- The record it is about ---- */}
        {ticket.referenceNo && (
          <>
            <Separator />
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-semibold">Referenced record</h4>
                {canTouchRecord && !recordDeleted && (
                  <Button size="sm" onClick={onCorrectRecord}>
                    <SlidersHorizontal className="mr-1 h-4 w-4" /> Correct {ticket.referenceNo}
                  </Button>
                )}
              </div>
              <RecordFigures record={ticket.referenceSnapshot} heading={`As raised · ${ticket.referenceNo}`} />
              {abilities.admin && live && <RecordFigures record={live} heading={`Now · ${ticket.referenceNo}`} />}
              {!abilities.admin && (
                <p className="text-xs text-muted-foreground">
                  These are the figures as they stood when the query was raised. Only an Admin can change them.
                </p>
              )}
              {abilities.admin && referenceIsInformational && (
                <p className="flex items-start gap-2 rounded-md border border-dashed px-3 py-2 text-xs text-muted-foreground">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>
                    Shown for reference. A {FINANCE_TICKET_REFERENCE_LABELS[ticket.referenceType!].toLowerCase()} is corrected in the
                    Support Center, where its line items, totals and branch stock are reconciled together.
                  </span>
                </p>
              )}
              {abilities.admin && (
                <p className="text-xs text-muted-foreground">
                  Changing the Amount on the query above never changes this record. Use Correct record for that.
                </p>
              )}
            </section>
          </>
        )}

        {/* ---- Admin Response (§11) ---- */}
        {!isDraft && (
          <>
            <Separator />
            <ResponsePanel key={`${ticket.id}:${ticket.version}`} ticket={ticket} isAdmin={abilities.admin} onSaved={onRefetch} />
          </>
        )}

        {/* ---- Previous resolutions ---- */}
        {ticket.resolutionHistory.length > 0 && (
          <>
            <Separator />
            <section className="space-y-2">
              <h4 className="flex items-center gap-2 text-sm font-semibold">
                <RotateCcw className="h-4 w-4" /> Previous resolutions
                <Badge variant="outline">{ticket.reopenCount} reopened</Badge>
              </h4>
              <ul className="space-y-2">
                {ticket.resolutionHistory.map((r, i) => (
                  <li key={`${r.reopenedAt}-${i}`} className="rounded-lg border p-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="flex items-center gap-2">
                        <QueryStatusBadge status={r.status} />
                        {r.resolutionType && <Badge variant="outline">{FINANCE_RESOLUTION_TYPE_LABELS[r.resolutionType]}</Badge>}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {r.resolvedByName ?? '—'} · {formatQueryDate(r.resolvedAt)}
                      </span>
                    </div>
                    {(r.adminResponse || r.resolutionNote) && <p className="mt-2 whitespace-pre-wrap">{r.adminResponse ?? r.resolutionNote}</p>}
                    <p className="mt-2 text-xs text-muted-foreground">
                      Reopened by {r.reopenedByName} on {formatQueryDate(r.reopenedAt)} — {r.reopenReason}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}

        {/* ---- Corrections made to the BOOKS under this query ---- */}
        {(ticket.amendments?.length ?? 0) > 0 && (
          <>
            <Separator />
            <section className="space-y-2">
              <h4 className="text-sm font-semibold">Corrections made to the record under this query</h4>
              <ul className="space-y-2">
                {ticket.amendments!.map((a) => (
                  <li key={a.id} className="rounded-lg border p-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium">
                        <Badge variant="outline" className="mr-2">
                          {FINANCE_AMENDMENT_ACTION_LABELS[a.action]}
                        </Badge>
                        {a.referenceNo} · {a.field}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {a.adminName} · {formatQueryDate(a.createdAt)}
                      </span>
                    </div>
                    <p className="mt-1 tabular-nums">
                      <span className="text-muted-foreground">{a.originalValue ?? '—'}</span>
                      {' → '}
                      <span className="font-medium">{a.newValue ?? '—'}</span>
                      {a.difference !== null && a.difference !== 0 && (
                        <span className={a.difference < 0 ? 'ml-2 text-destructive' : 'ml-2 text-emerald-600 dark:text-emerald-400'}>
                          ({a.difference > 0 ? '+' : '−'}
                          {Math.abs(a.difference).toLocaleString('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})
                        </span>
                      )}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">Reason: {a.reason}</p>
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}

        {(ticket.auditTrail?.length ?? 0) > 0 && (
          <>
            <Separator />
            <AuditHistory entries={ticket.auditTrail!} />
          </>
        )}

        <Separator />
        <Conversation ticket={ticket} onPosted={onRefetch} />
      </div>

      {/* ---- Actions ---- */}
      <DialogFooter className="sticky bottom-0 -mx-6 -mb-6 mt-2 flex-col items-stretch gap-2 border-t bg-background px-6 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        {ownDraft ? (
          <>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" disabled={mutation.isPending || (!dirty && !draftPhotos.length) || feedIncomplete} onClick={() => void saveDraft()}>
                <FileEdit className="mr-1 h-4 w-4" /> Save Draft
              </Button>
              <Button size="sm" disabled={mutation.isPending || feedIncomplete} onClick={() => void submitDraft()}>
                <Send className="mr-1 h-4 w-4" /> Submit Query
              </Button>
            </div>
            <Button variant="ghost" onClick={onClose}>
              Close
            </Button>
          </>
        ) : abilities.admin ? (
          <>
            <div className="flex flex-wrap gap-2">
              {queryDeleted ? (
                <Button size="sm" onClick={() => setPending({ kind: 'restore' })}>
                  <ArchiveRestore className="mr-1 h-4 w-4" /> Restore
                </Button>
              ) : (
                <>
                  <Button
                    size="sm"
                    disabled={!adminFeeds || !dirty || feedIncomplete || mutation.isPending}
                    onClick={() => setPending({ kind: 'save' })}
                    title={!dirty ? 'Change a field above first' : undefined}
                  >
                    <Save className="mr-1 h-4 w-4" /> Save Changes
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={!adminFeeds || terminal || feedIncomplete || mutation.isPending}
                    onClick={() => setPending({ kind: 'amend' })}
                    title={
                      terminal
                        ? 'Reopen the query to amend it'
                        : 'Save the QUERY form as a new AMENDED version, with a reason. The financial record is not changed — use Correct record for that.'
                    }
                  >
                    <Wand2 className="mr-1 h-4 w-4" /> Amend
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={Boolean(ticket.recreatedAsId) || feedIncomplete || mutation.isPending}
                    onClick={() => setPending({ kind: 'recreate' })}
                    title={ticket.recreatedAsId ? `Already recreated as ${ticket.recreatedAsQueryNo}` : 'Copy this query into a new Query ID'}
                  >
                    <Copy className="mr-1 h-4 w-4" /> Recreate
                  </Button>
                  <Button size="sm" variant="secondary" disabled={!adminFeeds} onClick={() => setPending({ kind: 'assign' })}>
                    <UserCog className="mr-1 h-4 w-4" /> Assign
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={!canTouchRecord || recordDeleted}
                    title={
                      referenceIsInformational
                        ? `A ${FINANCE_TICKET_REFERENCE_LABELS[ticket.referenceType!].toLowerCase()} is corrected in the Support Center, not here`
                        : !canTouchRecord
                          ? 'This query names no finance record'
                          : recordDeleted
                            ? 'That record has already been deleted'
                            : 'Change the financial record behind this query'
                    }
                    onClick={onCorrectRecord}
                  >
                    <SlidersHorizontal className="mr-1 h-4 w-4" /> Correct record
                  </Button>
                  <Button size="sm" variant="ghost" className="text-destructive" disabled={!canTouchRecord || recordDeleted} onClick={() => setPending({ kind: 'deleteRecord' })}>
                    <Trash2 className="mr-1 h-4 w-4" /> Delete record
                  </Button>
                  <Button size="sm" variant="ghost" className="text-destructive" disabled={isDraft} onClick={() => setPending({ kind: 'deleteQuery' })}>
                    <Trash2 className="mr-1 h-4 w-4" /> Delete
                  </Button>
                </>
              )}
              <Button size="sm" variant="outline" onClick={() => setPending({ kind: 'history' })}>
                <History className="mr-1 h-4 w-4" /> View History
              </Button>
            </div>
            <div className="flex flex-wrap gap-2">
              {canReopen && (
                <Button size="sm" variant="secondary" onClick={() => setPending({ kind: 'reopen' })}>
                  <RotateCcw className="mr-1 h-4 w-4" /> Reopen
                </Button>
              )}
              {nextStatuses.map((s) => (
                <Button
                  key={s}
                  size="sm"
                  variant={s === 'rejected' ? 'destructive' : s === 'resolved' ? 'default' : 'secondary'}
                  onClick={() => setPending({ kind: 'status', target: s })}
                >
                  {s === 'resolved' ? 'Resolve' : s === 'rejected' ? 'Reject' : s === 'closed' ? 'Close query' : FINANCE_TICKET_STATUS_LABELS[s]}
                </Button>
              ))}
              <Button variant="ghost" onClick={onClose}>
                Close
              </Button>
            </div>
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="outline" onClick={() => setPending({ kind: 'history' })}>
                <History className="mr-1 h-4 w-4" /> View History
              </Button>
              {canRequestReopen && (
                <Button size="sm" variant="secondary" onClick={() => setPending({ kind: 'reopen' })}>
                  <RotateCcw className="mr-1 h-4 w-4" /> Request reopen
                </Button>
              )}
            </div>
            <Button variant="ghost" onClick={onClose}>
              Close
            </Button>
          </>
        )}
      </DialogFooter>

      {pending?.kind === 'save' && (
        <ReasonDialog
          title={`Save changes — ${ticket.queryNo}`}
          description="Changes the query, not the financial record behind it. The previous values are kept as a version and the raiser is told why."
          confirmLabel="Save changes"
          changes={feedChangeLabels(diff)}
          pending={mutation.isPending}
          onConfirm={(r) => void saveChanges(r)}
          onClose={() => setPending(null)}
        />
      )}
      {pending?.kind === 'amend' && (
        <ReasonDialog
          title={`Amend — ${ticket.queryNo}`}
          description="Saves the form as a new version, marks the query AMENDED and keeps every previous version. Nothing on the books changes."
          confirmLabel="Amend query"
          variant="secondary"
          changes={dirty ? feedChangeLabels(diff) : undefined}
          warning={dirty ? undefined : 'No field on the form has changed. The amendment will still be recorded as a version with your reason.'}
          placeholder="e.g. Corrected transaction amount"
          pending={mutation.isPending}
          onConfirm={(r) => void amend(r)}
          onClose={() => setPending(null)}
        />
      )}
      {pending?.kind === 'recreate' && (
        <ReasonDialog
          title={`Recreate — ${ticket.queryNo}`}
          description="Creates a NEW query under a new Query ID with the form as it stands now. This query is left as it is and both point at each other. The old Query ID is never reused."
          confirmLabel="Recreate query"
          variant="secondary"
          changes={dirty ? feedChangeLabels(diff) : undefined}
          placeholder="Why the original needs to be submitted again"
          pending={mutation.isPending}
          onConfirm={(r) => void recreate(r)}
          onClose={() => setPending(null)}
        />
      )}
      {pending?.kind === 'restore' && (
        <ReasonDialog
          title={`Restore — ${ticket.queryNo}`}
          description="Brings the query back to the desk exactly as it was when it was deleted, with its status and history."
          confirmLabel="Restore query"
          pending={mutation.isPending}
          onConfirm={(r) => void restore(r)}
          onClose={() => setPending(null)}
        />
      )}
      {pending?.kind === 'history' && <HistoryDialog ticket={ticket} onClose={() => setPending(null)} />}
      {pending?.kind === 'deleteRecord' && <DeleteRecordDialog ticket={ticket} onClose={() => setPending(null)} onDone={done} />}
      {pending?.kind === 'assign' && <AssignDialog ticket={ticket} onClose={() => setPending(null)} onDone={done} />}
      {pending?.kind === 'deleteQuery' && <DeleteQueryDialog ticket={ticket} onClose={() => setPending(null)} onDone={done} />}
      {pending?.kind === 'reopen' && <ReopenDialog ticket={ticket} isAdmin={abilities.admin} onClose={() => setPending(null)} onDone={done} />}
      {pending?.kind === 'status' && <StatusDialog ticket={ticket} target={pending.target} onClose={() => setPending(null)} onDone={done} />}
    </>
  );
}

// ---------------------------------------------------------------------------
// The dialog
// ---------------------------------------------------------------------------

export function FinanceQueryDetailDialog({
  ticketId,
  onClose,
  onOpenOther,
}: {
  ticketId: string;
  onClose: () => void;
  /** Recreate opens the NEW query in place of this one. */
  onOpenOther?: (id: string) => void;
}) {
  const { data: ticket, isLoading, error, refetch } = useFinanceTicket(ticketId);
  const live = (ticket as (FinanceTicket & { liveRecord?: Record<string, unknown> | null }) | undefined)?.liveRecord;
  // Correct record lives here, outside the body: applying it bumps the query's
  // version, which remounts the body (it is keyed on the version) — and would
  // take the correction's success summary with it.
  const [recordAction, setRecordAction] = useState<'correct' | 'delete' | null>(null);

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="overflow-y-auto md:max-w-4xl">
        {isLoading || (!ticket && !error) ? (
          <div className="flex items-center gap-2 py-10 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading query…
          </div>
        ) : !ticket ? (
          <div className="space-y-3 py-6">
            <p className="text-sm text-destructive">{error instanceof Error ? error.message : 'Could not load the query'}</p>
            <Button variant="ghost" onClick={onClose}>
              Close
            </Button>
          </div>
        ) : (
          <QueryDetailBody
            key={`${ticket.id}:${ticket.version}:${ticket.updatedAt}`}
            ticket={ticket}
            live={live}
            onClose={onClose}
            onRefetch={() => void refetch()}
            onOpenOther={onOpenOther}
            onCorrectRecord={() => setRecordAction('correct')}
          />
        )}
        {ticket && recordAction === 'correct' && (
          <CorrectRecordDialog
            ticket={ticket}
            live={live}
            onClose={() => setRecordAction(null)}
            onReload={() => void refetch()}
            onDeleteRecord={() => setRecordAction('delete')}
          />
        )}
        {ticket && recordAction === 'delete' && (
          <DeleteRecordDialog
            ticket={ticket}
            onClose={() => setRecordAction('correct')}
            onDone={() => {
              setRecordAction(null);
              void refetch();
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
