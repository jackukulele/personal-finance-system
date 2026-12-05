// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const saveRateTable = vi.fn();
vi.mock('../../lib/api', async (orig) => ({
  ...(await orig<typeof import('../../lib/api')>()),
  api: { saveRateTable: (a: unknown) => saveRateTable(a) },
}));
vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({ order: () => Promise.resolve({ data: [], error: null }) }),
    }),
  },
}));

import { RateTablesPage } from './RateTablesPage';

function setup() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <RateTablesPage />
    </QueryClientProvider>,
  );
}

function fillRow(i: number, from: string, to: string, rate: string) {
  fireEvent.change(screen.getByLabelText(`Dòng ${i} từ`), { target: { value: from } });
  fireEvent.change(screen.getByLabelText(`Dòng ${i} đến`), { target: { value: to } });
  fireEvent.change(screen.getByLabelText(`Dòng ${i} lãi suất %/năm`), { target: { value: rate } });
}

beforeEach(() => saveRateTable.mockReset());
afterEach(cleanup);

describe('RateTablesPage', () => {
  test('rate table editor shows overlap error and disables save', async () => {
    setup();
    fireEvent.click(await screen.findByRole('button', { name: 'Thêm bảng lãi' }));
    fireEvent.change(screen.getByLabelText('Tên bảng lãi'), { target: { value: 'CCTG ABC' } });
    fillRow(1, '0', '6', '2');
    fireEvent.click(screen.getByRole('button', { name: 'Thêm dòng' }));
    fillRow(2, '3', '12', '5,5');
    expect(screen.getByText(/Dòng 1 và dòng 2 chồng lấn/)).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Lưu' }) as HTMLButtonElement).disabled).toBe(true);
  });

  test('saves valid rows with rate as a fraction', async () => {
    saveRateTable.mockResolvedValue('t1');
    setup();
    fireEvent.click(await screen.findByRole('button', { name: 'Thêm bảng lãi' }));
    fireEvent.change(screen.getByLabelText('Tên bảng lãi'), { target: { value: 'CCTG ABC' } });
    fillRow(1, '0', '6', '5,5');
    const save = screen.getByRole('button', { name: 'Lưu' }) as HTMLButtonElement;
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    await waitFor(() => expect(saveRateTable).toHaveBeenCalled());
    expect(saveRateTable).toHaveBeenCalledWith({
      name: 'CCTG ABC',
      tableId: null,
      rows: [{ unit: 'month', from_n: 0, to_n: 6, annual_rate: 0.055 }],
    });
  });
});
