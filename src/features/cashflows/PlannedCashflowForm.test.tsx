// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const create = vi.fn();
vi.mock('../../lib/api', async (orig) => ({
  ...(await orig<typeof import('../../lib/api')>()),
  api: { createPlannedCashflow: (a: unknown) => create(a) },
}));
// Bộ chọn danh mục thay bằng ô nhập đơn giản: gõ id để chọn.
vi.mock('../../components/CatalogSelect', () => ({
  CatalogSelect: ({ label, kind, onChange }: { label?: string; kind: string; onChange: (v: string | null) => void }) => (
    <input aria-label={label ?? kind} onChange={(e) => onChange(e.target.value || null)} />
  ),
}));

import { PlannedCashflowForm } from './PlannedCashflowForm';

const set = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));

function setup() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PlannedCashflowForm />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  create.mockReset();
  create.mockResolvedValue(['id']);
});
afterEach(cleanup);

describe('PlannedCashflowForm', () => {
  test('incoming requires payer and receiver', async () => {
    setup();
    set('Chiều', 'in');
    set('Ngày đến hạn', '2026-12-05');
    set('Số tiền', '5.000.000');
    submit();
    expect(await screen.findByText('Khoản thu cần có người trả và người nhận')).toBeTruthy();
    set('Người trả', 'p1');
    submit();
    expect(await screen.findByText('Khoản thu cần có người trả và người nhận')).toBeTruthy();
    expect(create).not.toHaveBeenCalled();
    set('Người nhận', 'p2');
    submit();
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    expect(create.mock.calls[0][0]).toMatchObject({
      cashflow: { direction: 'in', due_on: '2026-12-05', amount: 5_000_000, payer_id: 'p1', receiver_id: 'p2' },
      monthlyCount: 1,
    });
  });

  test('outgoing requires executor', async () => {
    setup();
    set('Chiều', 'out');
    set('Ngày đến hạn', '2026-12-05');
    set('Số tiền', '2.000.000');
    submit();
    expect(await screen.findByText('Khoản chi cần có người thực hiện')).toBeTruthy();
    expect(create).not.toHaveBeenCalled();
    set('Người thực hiện', 'p3');
    set('Lặp hằng tháng (số tháng)', '6');
    submit();
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    expect(create.mock.calls[0][0]).toMatchObject({
      cashflow: { direction: 'out', amount: 2_000_000, executor_id: 'p3' },
      monthlyCount: 6,
    });
  });
});
