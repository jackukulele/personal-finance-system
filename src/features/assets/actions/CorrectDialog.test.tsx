// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const correctPosition = vi.fn();
vi.mock('../../../lib/api', async (orig) => ({
  ...(await orig<typeof import('../../../lib/api')>()),
  api: { correctPosition: (a: unknown) => correctPosition(a) },
}));
vi.mock('../../../lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({ eq: () => ({ order: () => Promise.resolve({ data: [], error: null }) }) }),
    }),
  },
}));

import { CorrectDialog } from './CorrectDialog';

const base = {
  id: 'p1',
  amount: 100,
  remaining: 100,
  cost: 1_000_000,
  openedOn: '2026-01-01',
  legalOwnerId: null,
  realOwnerId: null,
  managerId: null,
  purposeId: null,
  platformId: null,
  platformTxnRef: null,
  note: null,
};

function setup(position: Parameters<typeof CorrectDialog>[0]['position']) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <CorrectDialog position={position} onClose={() => {}} onDone={() => {}} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  correctPosition.mockReset();
});
afterEach(cleanup);

describe('CorrectDialog', () => {
  test('fund lot hides owner / platform fields and shows NAV + issuer', () => {
    setup({ ...base, assetType: 'fund_lot', detail: { unit_price: 12000.5, issuer_id: null } });
    expect(screen.queryByLabelText('Chủ sở hữu pháp lý')).toBeNull();
    expect(screen.queryByLabelText('Chủ sở hữu thực')).toBeNull();
    expect(screen.queryByLabelText('Người quản lý')).toBeNull();
    expect(screen.queryByLabelText('Mục đích')).toBeNull();
    expect(screen.queryByLabelText('Nền tảng')).toBeNull();
    expect(screen.getByLabelText('Giá CCQ (NAV)')).toBeTruthy();
    expect(screen.getByLabelText('Tổ chức')).toBeTruthy();
  });

  test('non-fund shows owner fields; sends only changed keys with reason', async () => {
    correctPosition.mockResolvedValue('p2');
    setup({
      ...base,
      assetType: 'savings',
      detail: { account_no: '123', maturity_on: '2027-01-01', annual_rate: 0.05 },
    });
    expect(screen.getByLabelText('Chủ sở hữu pháp lý')).toBeTruthy();
    const submit = screen.getByRole('button', { name: 'Sửa' }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Ghi chú'), { target: { value: 'sửa ghi chú' } });
    fireEvent.change(screen.getByLabelText('Lý do sửa'), { target: { value: 'nhập nhầm' } });
    expect(submit.disabled).toBe(false);
    fireEvent.click(submit);
    fireEvent.submit(submit.form!);
    await waitFor(() => expect(correctPosition).toHaveBeenCalledTimes(1));
    expect(correctPosition).toHaveBeenCalledWith({
      positionId: 'p1',
      basePatch: { note: 'sửa ghi chú' },
      detailPatch: {},
      reason: 'nhập nhầm',
    });
  });

  test('amount editable only before any sale', () => {
    setup({ ...base, remaining: 40, assetType: 'metal', detail: {} });
    expect(screen.queryByLabelText('Số tiền / số lượng gốc')).toBeNull();
  });

  test('correcting only the note does not touch annual_rate (0.0475)', async () => {
    correctPosition.mockResolvedValue('p2');
    setup({
      ...base,
      assetType: 'savings',
      detail: { account_no: null, maturity_on: '2027-01-01', annual_rate: 0.0475 },
    });
    expect((screen.getByLabelText('Lãi suất (%/năm)') as HTMLInputElement).value).toBe('4,75');
    fireEvent.change(screen.getByLabelText('Ghi chú'), { target: { value: 'x' } });
    fireEvent.change(screen.getByLabelText('Lý do sửa'), { target: { value: 'r' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sửa' }));
    await waitFor(() => expect(correctPosition).toHaveBeenCalledTimes(1));
    expect(correctPosition.mock.calls[0][0].detailPatch).toEqual({});
  });

  test('metal amount with more than 6 decimals is rejected', () => {
    setup({ ...base, assetType: 'metal', amount: 1, remaining: 1, detail: {} });
    fireEvent.change(screen.getByLabelText('Số tiền / số lượng gốc'), { target: { value: '1,1234567' } });
    fireEvent.change(screen.getByLabelText('Lý do sửa'), { target: { value: 'r' } });
    expect((screen.getByRole('button', { name: 'Sửa' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/tối đa 6 chữ số thập phân/)).toBeTruthy();
  });

  test('savings / cd hide Giá vốn and never send cost (DB sets cost = principal)', async () => {
    correctPosition.mockResolvedValue('p2');
    setup({ ...base, amount: 100_000_000, remaining: 100_000_000, cost: 100_000_000, assetType: 'cd', detail: { contract_no: 'C', maturity_on: '2027-01-01' } });
    expect(screen.queryByLabelText('Giá vốn')).toBeNull();
    fireEvent.change(screen.getByLabelText('Số tiền / số lượng gốc'), { target: { value: '110.000.000' } });
    fireEvent.change(screen.getByLabelText('Lý do sửa'), { target: { value: 'r' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sửa' }));
    await waitFor(() => expect(correctPosition).toHaveBeenCalledTimes(1));
    expect(correctPosition.mock.calls[0][0].basePatch).toEqual({ amount: 110_000_000 });
    cleanup();
    setup({ ...base, assetType: 'savings', detail: { maturity_on: '2027-01-01', annual_rate: 0.05 } });
    expect(screen.queryByLabelText('Giá vốn')).toBeNull();
    cleanup();
    setup({ ...base, assetType: 'metal', detail: {} });
    expect(screen.getByLabelText('Giá vốn')).toBeTruthy();
  });
});
