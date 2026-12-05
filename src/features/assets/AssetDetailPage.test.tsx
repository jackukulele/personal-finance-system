// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { Tables } from '../../test/fakeSupabase';

const tables = vi.hoisted(() => ({}) as Record<string, Record<string, unknown>[]>);
vi.mock('../../lib/supabase', async () => ({
  supabase: (await import('../../test/fakeSupabase')).makeFakeSupabase(tables),
}));

import { AssetDetailPage } from './AssetDetailPage';

const base = {
  owner_id: 'u',
  created_at: '2026-01-01T00:00:00Z',
  platform_id: null,
  platform_txn_ref: 'TXN-REF-5555',
  note: null,
  manager_id: null,
  purpose_id: null,
  real_owner_id: null,
};

function load(t: Tables) {
  for (const k of Object.keys(tables)) delete tables[k];
  Object.assign(tables, t);
}

function renderAt(id: string) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[`/assets/${id}`]}>
        <Routes>
          <Route path="/assets/:id" element={<AssetDetailPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const names = ['Bán/Rút', 'Bán', 'Tách', 'Sửa', 'Tái tục', 'Chuyển két'];
const buttonNames = () => screen.queryAllByRole('button').map((b) => b.textContent);

beforeEach(() => {
  load({
    catalog_items: [
      { id: 'c1', kind: 'person', name: 'Nguyễn Đức' },
      { id: 'c2', kind: 'institution', name: 'Techcombank' },
    ],
    prices: [],
    rate_table_rows: [],
    fund_sub_accounts: [],
    positions: [
      {
        ...base,
        id: 'closed1',
        code: 'TK-001',
        asset_type: 'savings',
        status: 'closed',
        parent_id: null,
        opened_on: '2026-01-01',
        closed_on: '2026-03-01',
        close_reason: 'split',
        legal_owner_id: 'c1',
        amount: 100_000_000,
        remaining: 100_000_000,
        cost: 99_000_000,
        savings_details: {
          position_id: 'closed1',
          account_no: 'ACC-0000-1111',
          bank_id: 'c2',
          term_months: 12,
          maturity_on: '2027-01-01',
          annual_rate: 0.05,
          interest_mode: 'postpaid',
          has_paper_book: false,
          prepaid_interest: null,
        },
      },
      {
        ...base,
        id: 'child1',
        code: 'TK-001-A',
        asset_type: 'savings',
        status: 'open',
        parent_id: 'closed1',
        opened_on: '2026-01-01',
        closed_on: null,
        close_reason: null,
        legal_owner_id: 'c1',
        amount: 60_000_000,
        remaining: 60_000_000,
        cost: 60_000_000,
        savings_details: {
          position_id: 'child1',
          account_no: null,
          bank_id: 'c2',
          term_months: 12,
          maturity_on: '2099-01-01',
          annual_rate: 0.05,
          interest_mode: 'postpaid',
          has_paper_book: false,
          prepaid_interest: null,
        },
      },
      {
        ...base,
        id: 'prepaid1',
        code: 'TK-002',
        asset_type: 'savings',
        status: 'open',
        parent_id: null,
        opened_on: '2026-01-01',
        closed_on: null,
        close_reason: null,
        legal_owner_id: 'c1',
        amount: 10_000_000,
        remaining: 10_000_000,
        cost: 10_000_000,
        savings_details: {
          position_id: 'prepaid1',
          account_no: null,
          bank_id: 'c2',
          term_months: 12,
          maturity_on: '2099-01-01',
          annual_rate: 0.05,
          interest_mode: 'prepaid_spent',
          has_paper_book: false,
          prepaid_interest: 500_000,
        },
      },
      {
        ...base,
        id: 'noterm1',
        code: 'TK-003',
        asset_type: 'savings',
        status: 'open',
        parent_id: null,
        opened_on: '2026-01-01',
        closed_on: null,
        close_reason: null,
        legal_owner_id: 'c1',
        amount: 10_000_000,
        remaining: 10_000_000,
        cost: 10_000_000,
        savings_details: {
          position_id: 'noterm1',
          account_no: null,
          bank_id: 'c2',
          term_months: null,
          maturity_on: '2099-01-01',
          annual_rate: 0.05,
          interest_mode: 'postpaid',
          has_paper_book: false,
          prepaid_interest: null,
        },
      },
    ],
    transactions: [
      { id: 't1', position_id: 'closed1', kind: 'split_out', occurred_on: '2026-03-01', quantity: 100_000_000, cash: 0, fee: 0, note: null },
      { id: 't0', position_id: 'closed1', kind: 'buy', occurred_on: '2026-01-01', quantity: 100_000_000, cash: -100_000_000, fee: 0, note: null },
    ],
  });
});
afterEach(cleanup);

describe('AssetDetailPage', () => {
  test('closed position: no action buttons, no value, no stale cost; shows lineage + log', async () => {
    renderAt('closed1');
    await screen.findByText('TK-001');
    expect(await screen.findByText(/Đã tách/)).toBeTruthy();
    for (const n of names) expect(screen.queryByRole('button', { name: n })).toBeNull();
    expect(screen.getByTestId('current-value').textContent).toBe('—');
    expect(screen.queryByText(/99\.000\.000/)).toBeNull();
    // children as links
    const child = await screen.findByRole('link', { name: /TK-001-A/ });
    expect(child.getAttribute('href')).toBe('/assets/child1');
    // transaction log
    expect(await screen.findByText('Tách (đóng)')).toBeTruthy();
    expect(screen.getByText('Mua')).toBeTruthy();
    // sensitive masked
    expect(screen.getByRole('button', { name: '****1111' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '****5555' })).toBeTruthy();
  });

  test('open postpaid savings: value + all actions incl. rollover; child links to parent', async () => {
    renderAt('child1');
    await screen.findByText('TK-001-A');
    expect(await screen.findByRole('link', { name: /TK-001/ })).toBeTruthy();
    const value = screen.getByTestId('current-value');
    expect(value.textContent).toMatch(/₫/);
    expect(value.textContent).not.toBe('—');
    await screen.findByRole('button', { name: 'Bán/Rút' });
    for (const n of ['Bán/Rút', 'Tách', 'Sửa', 'Tái tục']) {
      expect(screen.getByRole('button', { name: n })).toBeTruthy();
    }
    expect(screen.queryByRole('button', { name: 'Chuyển két' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Tách' }));
    expect(await screen.findByRole('dialog')).toBeTruthy();
  });

  test('postpaid savings missing term_months: no dead Tái tục button', async () => {
    renderAt('noterm1');
    await screen.findByRole('button', { name: 'Bán/Rút' });
    expect(buttonNames()).not.toContain('Tái tục');
  });

  test('open prepaid savings has no Tái tục', async () => {
    renderAt('prepaid1');
    await screen.findByRole('button', { name: 'Bán/Rút' });
    expect(buttonNames()).not.toContain('Tái tục');
    expect(buttonNames()).toContain('Sửa');
  });
});
