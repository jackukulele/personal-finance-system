// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';

const tables = vi.hoisted(() => ({}) as Record<string, Record<string, unknown>[]>);
vi.mock('../../lib/supabase', async () => ({
  supabase: (await import('../../test/fakeSupabase')).makeFakeSupabase(tables),
}));

import { AssetsPage } from './AssetsPage';

const common = {
  owner_id: 'u',
  platform_id: null,
  platform_txn_ref: null,
  note: null,
  manager_id: null,
  purpose_id: null,
  real_owner_id: null,
  parent_id: null,
  closed_on: null,
  close_reason: null,
};

function setup() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <AssetsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  for (const k of Object.keys(tables)) delete tables[k];
  Object.assign(tables, {
    catalog_items: [
      { id: 'p1', kind: 'person', name: 'Nguyễn Đức' },
      { id: 'p2', kind: 'person', name: 'Lan' },
      { id: 'b1', kind: 'institution', name: 'Techcombank' },
    ],
    prices: [],
    latest_prices: [{ price_key: 'SJC', on_date: '2026-11-28', unit: 'luong', buy_price: 37_500_000 }],
    rate_table_rows: [],
    fund_sub_accounts: [],
    positions: [
      {
        ...common,
        id: 'a',
        code: 'TK-001',
        asset_type: 'savings',
        status: 'open',
        opened_on: '2026-01-01',
        legal_owner_id: 'p1',
        amount: 100_000_000,
        remaining: 100_000_000,
        cost: 100_000_000,
        savings_details: { account_no: '9876543210', bank_id: 'b1', term_months: 12, maturity_on: '2099-01-01', annual_rate: 0.05, interest_mode: 'postpaid' },
      },
      {
        ...common,
        id: 'b',
        code: 'TK-002',
        asset_type: 'savings',
        status: 'open',
        opened_on: '2026-02-01',
        legal_owner_id: 'p2',
        amount: 50_000_000,
        remaining: 50_000_000,
        cost: 50_000_000,
        savings_details: { account_no: null, bank_id: 'b1', term_months: 6, maturity_on: '2099-01-01', annual_rate: 0.04, interest_mode: 'postpaid' },
      },
      {
        ...common,
        id: 'd',
        code: 'V-002',
        asset_type: 'metal',
        status: 'open',
        opened_on: '2026-01-06',
        legal_owner_id: 'p2',
        amount: 1,
        remaining: 1,
        cost: 1,
        metal_details: { metal: 'gold', product: 'SJC', unit: 'chi', price_key: 'SJC', unit_price: null },
      },
      {
        ...common,
        id: 'c',
        code: 'V-001',
        asset_type: 'metal',
        status: 'closed',
        closed_on: '2026-04-01',
        close_reason: 'sold',
        opened_on: '2026-01-05',
        legal_owner_id: 'p1',
        amount: 2,
        remaining: 0,
        cost: 77_000_000,
        metal_details: { metal: 'gold', product: 'SJC', unit: 'chi', price_key: 'SJC', unit_price: null },
      },
    ],
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const cards = () => screen.queryAllByRole('listitem');

describe('AssetsPage', () => {
  test('lists open positions with masked sensitive fields; closed not loaded by default', async () => {
    setup();
    await screen.findByText('TK-001');
    expect(screen.getByText('TK-002')).toBeTruthy();
    expect(screen.queryByText('V-001')).toBeNull();
    expect(screen.getByRole('button', { name: '****3210' })).toBeTruthy();
    expect(screen.queryByText('9876543210')).toBeNull();
  });

  test('valuation reads latest_prices (not the raw prices table)', async () => {
    setup();
    const row = (await screen.findByText('V-002')).closest('li')!;
    await waitFor(() => expect(within(row).getByTestId('row-value').textContent).toContain('3.750.000 ₫'));
  });

  test('search is diacritics-insensitive and matches catalog names', async () => {
    setup();
    await screen.findByText('TK-001');
    fireEvent.change(screen.getByLabelText('Tìm kiếm'), { target: { value: 'duc techcom' } });
    await waitFor(() => expect(cards()).toHaveLength(1));
    expect(screen.getByText('TK-001')).toBeTruthy();
    expect(screen.queryByText('TK-002')).toBeNull();
  });

  test('status filter closed loads closed rows: value dash, reason and closed date', async () => {
    setup();
    await screen.findByText('TK-001');
    fireEvent.change(screen.getByLabelText('Trạng thái'), { target: { value: 'closed' } });
    const row = (await screen.findByText('V-001')).closest('li')!;
    expect(within(row).getByText(/Đã bán/)).toBeTruthy();
    expect(within(row).getByText(/2026-04-01/)).toBeTruthy();
    expect(within(row).getByTestId('row-value').textContent).toBe('—');
    expect(within(row).queryByText(/77\.000\.000/)).toBeNull();
  });

  test('CSV export: nothing without confirm; unmasked, filtered rows after confirm', async () => {
    const created: Blob[] = [];
    URL.createObjectURL = vi.fn((b: Blob) => (created.push(b), 'blob:x'));
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    setup();
    await screen.findByText('TK-001');
    fireEvent.change(screen.getByLabelText('Tìm kiếm'), { target: { value: 'duc' } });
    await waitFor(() => expect(cards()).toHaveLength(1));

    fireEvent.click(screen.getByRole('button', { name: 'Xuất CSV' }));
    expect(confirm.mock.calls[0][0]).toContain('File này nằm ngoài vùng bảo vệ của app');
    expect(created).toHaveLength(0);

    confirm.mockReturnValue(true);
    fireEvent.click(screen.getByRole('button', { name: 'Xuất CSV' }));
    expect(created).toHaveLength(1);
    const buf = await new Promise<ArrayBuffer>((res) => {
      const fr = new FileReader();
      fr.onload = () => res(fr.result as ArrayBuffer);
      fr.readAsArrayBuffer(created[0]);
    });
    const bytes = new Uint8Array(buf);
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]); // BOM
    const text = new TextDecoder().decode(bytes);
    expect(text).toContain('Mã');
    expect(text).toContain('TK-001');
    expect(text).toContain('9876543210');
    expect(text).toContain('Nguyễn Đức');
    expect(text).not.toContain('TK-002');
    expect(text).toContain('\r\n');
  });
});
