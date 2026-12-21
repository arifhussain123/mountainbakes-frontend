import { afterEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { SaleForm } from '../SaleForm';

/**
 * A phone's number keyboard has no % key, so the sale's Discount field carries
 * its own: one tap turns "10" into "10%", the next back into "10".
 */

vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ token: 't', user: { id: 'u', role: 'branch_manager' } }) }));
vi.mock('@/lib/restrictions', () => ({
  useRestrictionCheck: () => ({ restriction: null, check: null }),
  restrictionFromError: () => null,
}));
vi.mock('@/hooks/usePrintCapability', () => ({ usePrintCapability: () => ({ canPrint: false }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));

afterEach(cleanup);

describe('Sale discount % key', () => {
  test('adds and removes the % without the keyboard', () => {
    render(
      <SaleForm
        products={[]}
        settings={null}
        branchId="b1"
        stockById={{}}
        stockLoaded
        stockError={false}
        onRefreshStock={() => {}}
        onSaved={() => {}}
      />,
    );
    const field = screen.getByLabelText('Discount, item 1') as HTMLInputElement;
    const key = screen.getByRole('button', { name: 'Percent discount, item 1' });
    expect(field.getAttribute('inputmode')).toBe('decimal');

    fireEvent.change(field, { target: { value: '10' } });
    expect(key.getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(key);
    expect(field.value).toBe('10%');
    expect(key.getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(key);
    expect(field.value).toBe('10');

    // Typed by hand as well: never a double %.
    fireEvent.change(field, { target: { value: '5%' } });
    fireEvent.click(key);
    expect(field.value).toBe('5');
  });

  test('pressing it does not take the focus from the field', () => {
    render(
      <SaleForm products={[]} settings={null} branchId="b1" stockById={{}} stockLoaded stockError={false} onRefreshStock={() => {}} onSaved={() => {}} />,
    );
    const key = screen.getByRole('button', { name: 'Percent discount, item 1' });
    const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    key.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
  });
});
