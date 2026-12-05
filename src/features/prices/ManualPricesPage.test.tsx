// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const upsert = vi.fn();
let rows: unknown[] = [];
vi.mock('../../lib/api', async (orig) => ({
  ...(await orig<typeof import('../../lib/api')>()),
  api: { upsertManualPrice: (a: unknown) => upsert(a) },
}));
vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({ order: () => Promise.resolve({ data: rows, error: null }) }),
    }),
  },
}));

import { ManualPricesPage } from './ManualPricesPage';

function setup() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <ManualPricesPage />
    </QueryClientProvider>,
  );
}

function fill(unit: string, buy: string) {
  fireEvent.change(screen.getByLabelText('Mã giá'), { target: { value: 'VCBF' } });
  fireEvent.change(screen.getByLabelText('Đơn vị'), { target: { value: unit } });
  fireEvent.change(screen.getByLabelText('Giá mua'), { target: { value: buy } });
  fireEvent.click(screen.getByRole('button', { name: 'Lưu giá' }));
}

beforeEach(() => {
  upsert.mockReset();
  upsert.mockResolvedValue('id');
  rows = [];
});
afterEach(cleanup);

describe('ManualPricesPage', () => {
  test('CCQ price accepts decimals (15.234,56)', async () => {
    setup();
    fill('unit', '15.234,56');
    await waitFor(() => expect(upsert).toHaveBeenCalled());
    expect(upsert.mock.calls[0][0]).toMatchObject({ unit: 'unit', buyPrice: 15234.56, sellPrice: null });
  });

  test('CCQ price with more than 4 decimals shows error', async () => {
    setup();
    fill('unit', '1,23456');
    expect(await screen.findByText('Giá tối đa 4 chữ số thập phân')).toBeTruthy();
    expect(upsert).not.toHaveBeenCalled();
  });

  test('metal price still parsed as whole VND', async () => {
    setup();
    fill('luong', '150.000.000');
    await waitFor(() => expect(upsert).toHaveBeenCalled());
    expect(upsert.mock.calls[0][0]).toMatchObject({ unit: 'luong', buyPrice: 150000000 });
  });

  test('displays saved CCQ price with decimals', async () => {
    rows = [{ id: '1', price_key: 'VCBF', on_date: '2026-11-01', unit: 'unit', buy_price: '15234.5600', sell_price: null }];
    setup();
    expect(await screen.findByText(/mua 15,234\.56 ₫\/CCQ/)).toBeTruthy();
  });
});
