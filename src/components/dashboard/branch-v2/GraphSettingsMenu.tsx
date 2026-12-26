'use client';

import { useState } from 'react';
import { Popover } from '@base-ui/react/popover';
import { SlidersHorizontal, X } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';

import { Segmented } from './parts';
import { DEFAULT_GRAPH, KIND_OPTIONS, SPAN_OPTIONS, compareOptions, withSpan, type GraphSettings } from './graph-model';

const SWITCHES = [
  { key: 'markTop', label: 'Mark the highest' },
  { key: 'grid', label: 'Show grid lines' },
  { key: 'values', label: 'Show every value' },
] as const;

/** The white "Graph settings" button and its menu. Nothing changes until Apply. */
export function GraphSettingsMenu({ value, onApply }: { value: GraphSettings; onApply: (next: GraphSettings) => void }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  const set = (part: Partial<GraphSettings>) => setDraft((d) => ({ ...d, ...part }));

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        if (next) setDraft(value);
        setOpen(next);
      }}
    >
      <Popover.Trigger className="flex h-9 items-center justify-center gap-2 rounded-lg bg-white px-3 text-[13px] font-semibold text-[#11211f] transition-colors hover:bg-[#e4f1ef] focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b5d5a] focus-visible:outline-none max-md:h-11">
        <SlidersHorizontal className="size-4" aria-hidden />
        Graph settings
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner align="end" sideOffset={8} collisionPadding={12} className="z-50">
          <Popover.Popup className="max-h-(--available-height) w-[340px] max-w-[calc(100vw-24px)] overflow-y-auto rounded-xl border bg-popover p-4 text-popover-foreground shadow-lg outline-none">
            <div className="flex items-center justify-between">
              <Popover.Title className="text-base font-semibold">Graph settings</Popover.Title>
              <Popover.Close aria-label="Close" className="grid size-9 place-items-center rounded-lg hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
                <X className="size-4" aria-hidden />
              </Popover.Close>
            </div>
            <div className="mt-3 space-y-4">
              <Choice label="Graph type">
                <Segmented label="Graph type" options={KIND_OPTIONS} value={draft.kind} onChange={(kind) => set({ kind })} className="[&>button]:flex-1" />
              </Choice>
              <Choice label="Show">
                <Segmented label="Show" options={SPAN_OPTIONS} value={draft.span} onChange={(span) => setDraft((d) => withSpan(d, span))} className="[&>button]:flex-1" />
              </Choice>
              <Choice label="Compare with">
                <Segmented label="Compare with" options={compareOptions(draft.span)} value={draft.compare} onChange={(compare) => set({ compare })} className="[&>button]:flex-1" />
              </Choice>
              <div className="divide-y border-y">
                {SWITCHES.map((s) => (
                  <label key={s.key} className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-sm">
                    {s.label}
                    <Switch checked={draft[s.key]} onCheckedChange={(on: boolean) => set({ [s.key]: on })} />
                  </label>
                ))}
              </div>
              <div className="flex gap-2">
                <Button type="button" variant="outline" className="h-10 flex-1" onClick={() => setDraft(DEFAULT_GRAPH)}>
                  Reset
                </Button>
                <Button
                  type="button"
                  className="h-10 flex-1"
                  onClick={() => {
                    onApply(draft);
                    setOpen(false);
                  }}
                >
                  Apply
                </Button>
              </div>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

function Choice({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-1.5 text-[13px] font-medium text-muted-foreground">{label}</p>
      {children}
    </div>
  );
}
