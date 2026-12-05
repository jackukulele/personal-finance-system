// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const createSavings = vi.fn();
const sellPosition = vi.fn();
const parentUpdate = vi.fn();
vi.mock('../../lib/api', async (orig) => ({
  ...(await orig<typeof import('../../lib/api')>()),
  api: {
    createSavings: (a: unknown) => createSavings(a),
    sellPosition: (a: unknown) => sellPosition(a),
  },
}));

const TABLES: Record<string, unknown[]> = {
  catalog_items: [],
  rate_tables: [],
  fund_sub_accounts: [],
};
vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      const rows = TABLES[table] ?? [];
      const chain: Record<string, unknown> = {
        select: () => chain,
        eq: () => chain,
        order: () => Promise.resolve({ data: rows, error: null }),
        update: (v: unknown) => ({ eq: (_c: string, id: string) => Promise.resolve(parentUpdate(v, id)) }),
      };
      return chain;
    },
  },
}));

import { ImportPage } from './ImportPage';

const HEAD = 'import_key,opened_on,term_months,maturity_on,annual_rate_pct,principal,interest_mode,closed_on,proceeds,parent_import_key';
const GOOD = [
  HEAD,
  'a,15/03/2016,12,15/03/2017,5,1000000,postpaid,15/03/2017,1050000,',
  'b,15/03/2017,12,15/03/2018,5,1050000,postpaid,,,a',
].join('\n');

function setup() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <ImportPage />
    </QueryClientProvider>,
  );
}

async function upload(text: string) {
  const input = document.querySelector('input[type=file]') as HTMLInputElement;
  fireEvent.change(input, { target: { files: [new File([text], 'x.csv', { type: 'text/csv' })] } });
  await screen.findByText(/Xem trước:/);
}

beforeEach(() => {
  createSavings.mockReset();
  sellPosition.mockReset();
  parentUpdate.mockReset();
  parentUpdate.mockReturnValue({ error: null });
  let n = 0;
  createSavings.mockImplementation(async () => `pos-${++n}`);
  sellPosition.mockResolvedValue('txn');
});
afterEach(cleanup);

describe('ImportPage', () => {
  test('dry run with errors shows them per line and never calls the api', async () => {
    setup();
    await upload(`${HEAD}\na,31/02/2016,12,15/03/2017,5,1000000,postpaid,,,`);
    expect(await screen.findByText(/Dòng 2:/)).toBeTruthy();
    const start = screen.getByRole('button', { name: 'Bắt đầu nhập' }) as HTMLButtonElement;
    expect(start.disabled).toBe(true);
    fireEvent.click(start);
    expect(createSavings).not.toHaveBeenCalled();
    expect(sellPosition).not.toHaveBeenCalled();
    expect(parentUpdate).not.toHaveBeenCalled();
  });

  test('clean file writes in order: creates, sell, then parent link', async () => {
    setup();
    await upload(GOOD);
    expect(createSavings).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Bắt đầu nhập' }));
    await screen.findByText(/Đã nhập xong/);
    expect(createSavings).toHaveBeenCalledTimes(2);
    expect(sellPosition).toHaveBeenCalledWith({ positionId: 'pos-1', onDate: '2017-03-15', quantity: 1000000, proceeds: 1050000 });
    expect(parentUpdate).toHaveBeenCalledWith({ parent_id: 'pos-1' }, 'pos-2');
    const order = [createSavings.mock.invocationCallOrder[0], sellPosition.mock.invocationCallOrder[0], parentUpdate.mock.invocationCallOrder[0]];
    expect(order).toEqual([...order].sort((x, y) => x - y));
  });

  test('stops at the first failing op, shows the line, and resumes after it', async () => {
    setup();
    sellPosition.mockRejectedValueOnce(new Error('Không được bán vượt số còn lại'));
    await upload(GOOD);
    fireEvent.click(screen.getByRole('button', { name: 'Bắt đầu nhập' }));
    expect(await screen.findByText(/Lỗi ở dòng 2: Không được bán vượt số còn lại/)).toBeTruthy();
    expect(screen.getAllByText(/Đã nhập 2\/4 thao tác, tới hết ngày 2017-03-15/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/dòng đang dở[^;]*: 2, 3/).length).toBeGreaterThan(0);
    expect(parentUpdate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /Tiếp tục từ dòng/ }));
    await screen.findByText(/Đã nhập xong/);
    expect(createSavings).toHaveBeenCalledTimes(2);
    expect(sellPosition).toHaveBeenCalledTimes(2);
    expect(parentUpdate).toHaveBeenCalledTimes(1);
  });

  test('choosing a new file after a partial import asks for confirmation', async () => {
    setup();
    sellPosition.mockRejectedValueOnce(new Error('boom'));
    await upload(GOOD);
    fireEvent.click(screen.getByRole('button', { name: 'Bắt đầu nhập' }));
    await screen.findByText(/Lỗi ở dòng 2: boom/);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const input = document.querySelector('input[type=file]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File([GOOD], 'y.csv')] } });
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(confirm.mock.calls[0][0]).toContain('nhập trùng');
    expect(screen.getByRole('button', { name: /Tiếp tục từ dòng/ })).toBeTruthy();
    confirm.mockReturnValue(true);
    fireEvent.change(input, { target: { files: [new File([GOOD], 'y.csv')] } });
    expect(await screen.findByRole('button', { name: 'Bắt đầu nhập' })).toBeTruthy();
    confirm.mockRestore();
  });
});
