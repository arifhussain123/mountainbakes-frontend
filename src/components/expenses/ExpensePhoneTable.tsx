import type { Expense } from '@mb/shared';
import { ExpandableText } from '@/components/shared/ExpandableText';
import { PHONE_CELL, PHONE_FIGURE, PHONE_SMALL, PhoneTable } from '@/components/shared/PhoneTable';
import { cn } from '@/lib/utils';
import { PAYMENT_METHOD_LABELS } from '@/utils/constants';

const COLUMNS = [
  { label: 'Description / Expense ID', width: 120 },
  { label: 'Category', width: 92 },
  { label: 'Amount', width: 76, right: true },
  { label: 'Payment Method', width: 84 },
  { label: 'Remarks', width: 130 },
];

/** One shop expense as a single table: the phone view of the Shop Expenses list. */
export function ExpensePhoneTable({ expense, currency }: { expense: Expense; currency: string }) {
  return (
    <PhoneTable label={`Expense ${expense.expenseNumber}`} columns={COLUMNS}>
      <tr>
        <td className={PHONE_CELL}>
          <ExpandableText text={expense.description} lines={3} className="font-semibold" />
          <span className={PHONE_SMALL}>{expense.expenseNumber}</span>
          <span className={PHONE_SMALL}>{expense.date}</span>
        </td>
        <td className={PHONE_CELL}>{expense.category || '—'}</td>
        <td className={cn(PHONE_CELL, PHONE_FIGURE)}>{currency.trim()} {(expense.amount ?? 0).toLocaleString()}</td>
        <td className={PHONE_CELL}>{PAYMENT_METHOD_LABELS[expense.paymentMethod] ?? expense.paymentMethod}</td>
        <td className={PHONE_CELL}><ExpandableText text={expense.remarks} lines={2} /></td>
      </tr>
    </PhoneTable>
  );
}
