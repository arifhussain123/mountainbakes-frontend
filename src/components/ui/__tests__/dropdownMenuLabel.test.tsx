import { afterEach, describe, expect, test } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '../dropdown-menu';

/**
 * A menu heading used straight inside the menu, as every Export / Print menu
 * does. Base UI's GroupLabel throws outside a Menu.Group, which took the whole
 * page down ("This page couldn't load") the moment the Export menu opened.
 */
afterEach(cleanup);

describe('DropdownMenuLabel', () => {
  test('a heading outside a group opens without crashing', async () => {
    render(
      <DropdownMenu>
        <DropdownMenuTrigger>Export</DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuLabel>Export Report</DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem>Excel</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>,
    );
    fireEvent.click(screen.getByText('Export'));
    expect(await screen.findByText('Export Report')).toBeTruthy();
    expect(screen.getByText('Excel')).toBeTruthy();
  });
});
