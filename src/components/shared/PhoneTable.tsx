import type { MouseEvent, ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface PhoneTableColumn {
  label: string;
  /** Preferred width in px; spare room is shared out, and a long amount may widen its own column. */
  width: number;
  right?: boolean;
}

/**
 * One record as one small table, for a phone list: whose record it is across
 * the top, then a heading row and its figures side by side. When the columns
 * need more room than the phone has they scroll sideways; the header stays put.
 */
export function PhoneTable({ label, header, columns, onOpen, children }: { label: string; header: ReactNode; columns: PhoneTableColumn[]; onOpen?: () => void; children: ReactNode }) {
  // Pointer convenience; the page also puts a real button in the header.
  const open = onOpen ? (e: MouseEvent) => { if (!(e.target as HTMLElement).closest('button, a')) onOpen(); } : undefined;
  return (
    <div className={cn('overflow-hidden rounded-2xl border bg-card', onOpen && 'cursor-pointer')} onClick={open}>
      <div className="flex items-center justify-between gap-3 border-b bg-accent px-3 py-2">{header}</div>
      <div className="overflow-x-auto overscroll-x-contain">
      <table aria-label={label} className="w-full border-collapse text-[13px] leading-[17px]" style={{ minWidth: columns.reduce((sum, c) => sum + c.width, 0) }}>
        <thead>
          <tr className="border-b">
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
        <tbody>{children}</tbody>
      </table>
      </div>
    </div>
  );
}

/** A cell of a `PhoneTable`. */
export const PHONE_CELL = 'border-r px-1.5 py-2.5 align-top break-words last:border-r-0';
/** A figure: right-aligned and never broken over two lines. */
export const PHONE_FIGURE = 'text-right font-semibold whitespace-nowrap text-primary tabular-nums';
/** The small line under the header's main text. */
export const PHONE_SMALL = 'block text-[11px] leading-[15px] text-muted-foreground';
