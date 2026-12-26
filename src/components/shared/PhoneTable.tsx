import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface PhoneTableColumn {
  label: string;
  /** Preferred width in px; spare room is shared out, and a long amount may widen its own column. */
  width: number;
  right?: boolean;
}

/**
 * One record as one small table, for a phone list: a heading row, then
 * everything about the record side by side. Wider than a narrow phone on
 * purpose: it scrolls sideways inside its own frame instead of stacking.
 */
export function PhoneTable({ label, columns, onOpen, children }: { label: string; columns: PhoneTableColumn[]; onOpen?: () => void; children: ReactNode }) {
  return (
    <div className="overflow-x-auto overscroll-x-contain rounded-2xl border bg-card">
      <table aria-label={label} className="w-full border-collapse text-[13px] leading-[17px]" style={{ minWidth: columns.reduce((sum, c) => sum + c.width, 0) }}>
        <thead>
          <tr className="border-b bg-accent">
            {columns.map((c) => (
              <th
                key={c.label}
                scope="col"
                style={{ width: c.width }}
                className={cn('border-r px-1.5 py-2 align-middle text-[11px] leading-[14px] font-semibold text-primary last:border-r-0', c.right ? 'text-right' : 'text-left')}
              >
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        {/* Pointer convenience; the page also puts a real button in the first cell. */}
        <tbody
          className={cn(onOpen && 'cursor-pointer')}
          onClick={onOpen ? (e) => { if (!(e.target as HTMLElement).closest('button, a')) onOpen(); } : undefined}
        >
          {children}
        </tbody>
      </table>
    </div>
  );
}

/** A cell of a `PhoneTable`. */
export const PHONE_CELL = 'border-r px-1.5 py-2.5 align-top [overflow-wrap:anywhere] last:border-r-0';
/** A figure: right-aligned and never broken over two lines. */
export const PHONE_FIGURE = 'text-right font-semibold whitespace-nowrap text-primary tabular-nums';
/** The small lines under a cell's main text. */
export const PHONE_SMALL = 'block text-[11px] leading-[15px] text-muted-foreground';
