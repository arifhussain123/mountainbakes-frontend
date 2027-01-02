'use client';

import { useState } from 'react';
import type { LedgerHeadType } from '@mb/shared';
import { cn } from '@/lib/utils';
import { EntryTypeToggle, FinanceEntryForm } from './FinanceEntryForm';
import { MultipleExpenseForm } from './MultipleExpenseForm';

const MODES = [
  { value: 'single', label: 'Single Entry' },
  { value: 'multiple', label: 'Multiple Entry' },
] as const;

/**
 * The new-entry dialog's body. Type comes first; an expense can then be keyed
 * on its own (the ordinary form) or several at once. Income is always single.
 *
 * Both forms stay mounted once opened, so looking at the other one never throws
 * away what was typed or photographed.
 */
export function NewFinanceEntry({ onSuccess }: { onSuccess?: () => void }) {
  const [type, setType] = useState<LedgerHeadType>('expense');
  const [mode, setMode] = useState<(typeof MODES)[number]['value']>('single');
  const [multipleOpened, setMultipleOpened] = useState(false);
  const multiple = type === 'expense' && mode === 'multiple';

  return (
    // The dialog reads data-entry-mode to widen for the item rows.
    <div className="space-y-4" data-entry-mode={multiple ? 'multiple' : 'single'}>
      <div className="space-y-2">
        <EntryTypeToggle value={type} onChange={setType} />
        {type === 'expense' && (
          <div role="radiogroup" aria-label="Expense entry" className="flex flex-wrap gap-x-5 gap-y-1">
            {MODES.map((m) => (
              <label
                key={m.value}
                className={cn(
                  'flex cursor-pointer items-center gap-1.5 py-1 text-xs font-medium',
                  mode === m.value ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <input
                  type="radio"
                  name="expense-entry-mode"
                  value={m.value}
                  checked={mode === m.value}
                  onChange={() => {
                    setMode(m.value);
                    if (m.value === 'multiple') setMultipleOpened(true);
                  }}
                  className="h-3.5 w-3.5 accent-primary"
                />
                {m.label}
              </label>
            ))}
          </div>
        )}
      </div>

      <div hidden={multiple}>
        <FinanceEntryForm type={type} onSuccess={onSuccess} />
      </div>
      {multipleOpened && (
        <div hidden={!multiple}>
          <MultipleExpenseForm onSuccess={onSuccess} />
        </div>
      )}
    </div>
  );
}
