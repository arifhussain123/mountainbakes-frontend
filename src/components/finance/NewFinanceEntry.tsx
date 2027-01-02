'use client';

import { useState } from 'react';
import { cn } from '@/lib/utils';
import { FinanceEntryForm } from './FinanceEntryForm';
import { MultipleExpenseForm } from './MultipleExpenseForm';

const MODES = [
  { value: 'single', label: 'Single Entry' },
  { value: 'multiple', label: 'Multiple Entry' },
] as const;

/**
 * The new-entry dialog's body: one income or expense (the ordinary form), or
 * several expenses keyed together. Both forms stay mounted once opened, so
 * looking at the other mode never throws away what was typed or photographed.
 */
export function NewFinanceEntry({ onSuccess }: { onSuccess?: () => void }) {
  const [mode, setMode] = useState<(typeof MODES)[number]['value']>('single');
  const [multipleOpened, setMultipleOpened] = useState(false);

  return (
    <div className="space-y-4">
      <div role="group" aria-label="Entry mode" className="grid grid-cols-2 gap-1 rounded-lg border bg-muted p-1">
        {MODES.map((m) => (
          <button
            key={m.value}
            type="button"
            aria-pressed={mode === m.value}
            onClick={() => {
              setMode(m.value);
              if (m.value === 'multiple') setMultipleOpened(true);
            }}
            className={cn(
              'rounded-md px-3 py-2 text-sm font-medium transition-colors',
              mode === m.value
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {m.label}
          </button>
        ))}
      </div>

      <div hidden={mode !== 'single'}>
        <FinanceEntryForm onSuccess={onSuccess} />
      </div>
      {multipleOpened && (
        <div hidden={mode !== 'multiple'}>
          <MultipleExpenseForm onSuccess={onSuccess} />
        </div>
      )}
    </div>
  );
}
