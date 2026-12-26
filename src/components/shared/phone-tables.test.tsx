import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Expense, Order } from '@mb/shared';
import { SalePhoneTable } from '@/components/sales/SalePhoneTable';
import { ExpensePhoneTable } from '@/components/expenses/ExpensePhoneTable';

afterEach(cleanup);

const item = (productName: string, qty: number) => ({ productId: productName, productName, qty });
const sale = (over: object = {}) =>
  ({ orderNumber: 'MB-011162', customerName: 'Walking Customer', customerPhone: '', createdAt: '2026-12-26T18:22:00.000Z', items: [item('Chocolate Balls', 1)], grandTotal: 50, paymentMethod: 'cash', notes: '', ...over }) as unknown as Order;
const heads = () => screen.getAllByRole('columnheader').map((h) => h.textContent);
const cells = () => screen.getAllByRole('cell').map((c) => c.textContent);

describe('SalePhoneTable', () => {
  it('holds the whole sale in one table', () => {
    render(<SalePhoneTable order={sale()} currency="Rs. " showAmount onView={() => {}} />);
    expect(screen.getAllByRole('table')).toHaveLength(1);
    expect(heads()).toEqual(['Products', 'Quantity', 'Amount', 'Payment Method', 'Comment']);
    expect(cells()).toEqual(['Chocolate Balls', '1', 'Rs. 50', 'Cash', '—']);
    expect(screen.getByText('Walking Customer').nextSibling!.textContent).toBe('MB-011162 · 23:22');
  });

  it('keeps each product beside its own quantity and folds a long list', () => {
    render(<SalePhoneTable order={sale({ items: ['A', 'B', 'C', 'D', 'E', 'F'].map((n, i) => item(n, i + 1)) })} currency="Rs." showAmount onView={() => {}} />);
    expect(screen.getByText('B').closest('tr')!.textContent).toBe('B2');
    expect(screen.queryByText('F')).toBeNull();
    fireEvent.click(screen.getByText('+2 more'));
    expect(screen.getByText('E').closest('tr')!.textContent).toBe('E5');
  });

  it('opens the sale once, from the button or anywhere on the row', () => {
    const onView = vi.fn();
    render(<SalePhoneTable order={sale()} currency="Rs." showAmount onView={onView} />);
    fireEvent.click(screen.getByRole('button', { name: 'View sale MB-011162' }));
    expect(onView).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText('Cash'));
    expect(onView).toHaveBeenCalledTimes(2);
  });

  it('shows no amount for the production counter', () => {
    render(<SalePhoneTable order={sale({ paymentMethod: 'staff' })} currency="Rs." showAmount={false} onView={() => {}} />);
    expect(heads()).not.toContain('Amount');
    expect(screen.queryByText(/Rs\./)).toBeNull();
  });
});

it('ExpensePhoneTable holds the whole expense in one table', () => {
  const expense = { expenseNumber: 'EXP-000123', date: '2026-12-27', category: 'Transport', description: 'Rickshaw', paymentMethod: 'cash', amount: 1450, remarks: '' } as unknown as Expense;
  render(<ExpensePhoneTable expense={expense} currency="Rs." />);
  expect(heads()).toEqual(['Category', 'Amount', 'Payment Method', 'Remarks']);
  expect(cells()).toEqual(['Transport', 'Rs. 1,450', 'Cash', '—']);
  expect(screen.getByText('EXP-000123 · 2026-12-27').previousSibling!.textContent).toBe('Rickshaw');
});
