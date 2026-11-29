// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';

const createSavings = vi.fn();
vi.mock('../../../lib/api', async (orig) => ({
  ...(await orig<typeof import('../../../lib/api')>()),
  api: { createSavings: (a: unknown) => createSavings(a) },
}));
vi.mock('../../../lib/supabase', () => {
  const result = Promise.resolve({ data: [], error: null });
  const chain: Record<string, unknown> = {};
  for (const k of ['select', 'eq', 'order']) chain[k] = () => Object.assign(Promise.resolve(result), chain);
  return { supabase: { from: () => chain } };
});

import { SavingsForm } from './SavingsForm';

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => {
  createSavings.mockReset();
});
afterEach(cleanup);

describe('SavingsForm', () => {
  test('shows expected amount at maturity live and submits parsed values', async () => {
    createSavings.mockResolvedValue('new-id');
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter>
          <SavingsForm />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const submit = screen.getByRole('button', { name: 'Lưu tiết kiệm' }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    type('Ngày mở', '2026-01-01');
    type('Tiền gốc', '100.000.000');
    type('Kỳ hạn (tháng)', '12');
    type('Lãi suất (%/năm)', '5,5');
    expect(screen.getByText(/Nhận khi đáo hạn: 105\.500\.000 ₫/)).toBeTruthy();
    expect((screen.getByLabelText('Ngày đáo hạn') as HTMLInputElement).value).toBe('2027-01-01');
    expect(submit.disabled).toBe(false);
    fireEvent.click(submit);
    await waitFor(() => expect(createSavings).toHaveBeenCalledTimes(1));
    expect(createSavings.mock.calls[0][0]).toMatchObject({
      base: { principal: 100_000_000, opened_on: '2026-01-01' },
      detail: { term_months: 12, maturity_on: '2027-01-01', annual_rate: 0.055, interest_mode: 'postpaid', prepaid_interest: null },
      sources: null,
    });
  });

  test('prepaid mode asks for prepaid interest and shows principal only', () => {
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter>
          <SavingsForm />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    type('Ngày mở', '2026-01-01');
    type('Tiền gốc', '100000000');
    type('Kỳ hạn (tháng)', '6');
    type('Lãi suất (%/năm)', '5');
    fireEvent.change(screen.getByLabelText('Hình thức trả lãi'), { target: { value: 'prepaid_spent' } });
    expect((screen.getByRole('button', { name: 'Lưu tiết kiệm' }) as HTMLButtonElement).disabled).toBe(true);
    type('Lãi trả trước', '2000000');
    expect(screen.getByText(/chỉ gốc, lãi đã trả trước\): 100\.000\.000 ₫/)).toBeTruthy();
  });
});
