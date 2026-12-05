// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const fundTransfer = vi.fn();
vi.mock('../../../lib/api', async (orig) => ({
  ...(await orig<typeof import('../../../lib/api')>()),
  api: { fundTransfer: (a: unknown) => fundTransfer(a) },
}));
vi.mock('../../../lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({
        order: () =>
          Promise.resolve({
            data: [
              { id: 's1', name: 'Tiểu khoản A' },
              { id: 's2', name: 'Tiểu khoản B' },
            ],
            error: null,
          }),
      }),
    }),
  },
}));

import { FundTransferDialog } from './FundTransferDialog';

function setup() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <FundTransferDialog fromSub="s1" fundCode="DCDS" available={100} onClose={() => {}} onDone={() => {}} />
    </QueryClientProvider>,
  );
}
const submit = () => screen.getByRole('button', { name: 'Chuyển' }) as HTMLButtonElement;
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => {
  fundTransfer.mockReset();
});
afterEach(cleanup);

describe('FundTransferDialog', () => {
  test('book mode needs no money fields and sends nulls', async () => {
    fundTransfer.mockResolvedValue(['a']);
    setup();
    await screen.findByRole('option', { name: 'Tiểu khoản B' });
    expect(screen.queryByLabelText('Tiền thu về')).toBeNull();
    type('Tiểu khoản đích', 's2');
    type('Số đơn vị chuyển', '10,5');
    expect(submit().disabled).toBe(false);
    fireEvent.click(submit());
    await waitFor(() => expect(fundTransfer).toHaveBeenCalledTimes(1));
    expect(fundTransfer.mock.calls[0][0]).toMatchObject({
      fromSub: 's1',
      toSub: 's2',
      fundCode: 'DCDS',
      units: 10.5,
      mode: 'book',
      proceeds: null,
      buyUnits: null,
      buyUnitPrice: null,
    });
  });

  test('real mode requires proceeds, buy units and buy price', async () => {
    fundTransfer.mockResolvedValue(['a']);
    setup();
    await screen.findByRole('option', { name: 'Tiểu khoản B' });
    type('Tiểu khoản đích', 's2');
    type('Số đơn vị chuyển', '10');
    fireEvent.click(screen.getByLabelText(/Chuyển thực tế/));
    expect(submit().disabled).toBe(true);
    type('Tiền thu về', '1000000');
    type('Số đơn vị mua lại', '9,9');
    expect(submit().disabled).toBe(true);
    type('Giá mua lại (NAV)', '101000,5');
    expect(submit().disabled).toBe(false);
    fireEvent.click(submit());
    await waitFor(() => expect(fundTransfer).toHaveBeenCalled());
    expect(fundTransfer.mock.calls[0][0]).toMatchObject({
      mode: 'real',
      proceeds: 1_000_000,
      fee: 0,
      buyUnits: 9.9,
      buyUnitPrice: 101000.5,
    });
  });
});
