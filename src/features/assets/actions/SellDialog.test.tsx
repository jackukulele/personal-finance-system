// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const sellPosition = vi.fn();
vi.mock('../../../lib/api', async (orig) => ({
  ...(await orig<typeof import('../../../lib/api')>()),
  api: { sellPosition: (a: unknown) => sellPosition(a) },
}));
vi.mock('../../../lib/supabase', () => ({ supabase: {} }));

import { SellDialog } from './SellDialog';

function setup() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SellDialog
        position={{ id: 'p1', assetType: 'savings', remaining: 100_000_000 }}
        onClose={() => {}}
        onDone={() => {}}
      />
    </QueryClientProvider>,
  );
}
const submit = () => screen.getByRole('button', { name: 'Bán' }) as HTMLButtonElement;

beforeEach(() => {
  sellPosition.mockReset();
});
afterEach(cleanup);

describe('SellDialog', () => {
  test('guards double submit', async () => {
    sellPosition.mockReturnValue(new Promise(() => {}));
    setup();
    fireEvent.change(screen.getByLabelText('Tiền thu về'), { target: { value: '101000000' } });
    fireEvent.click(submit());
    fireEvent.submit(submit().form!);
    await waitFor(() => expect(sellPosition).toHaveBeenCalledTimes(1));
    expect(sellPosition.mock.calls[0][0]).toMatchObject({
      positionId: 'p1',
      quantity: 100_000_000,
      proceeds: 101_000_000,
      fee: 0,
    });
  });

  test('disables submit when fee exceeds proceeds or quantity exceeds remaining', () => {
    setup();
    fireEvent.change(screen.getByLabelText('Tiền thu về'), { target: { value: '1000' } });
    fireEvent.change(screen.getByLabelText('Phí'), { target: { value: '2000' } });
    expect(submit().disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Phí'), { target: { value: '0' } });
    expect(submit().disabled).toBe(false);
    fireEvent.change(screen.getByLabelText('Số lượng bán'), { target: { value: '100000001' } });
    expect(submit().disabled).toBe(true);
  });

  test('metal quantity with more than 6 decimals is rejected', () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <SellDialog position={{ id: 'p1', assetType: 'metal', remaining: 5 }} onClose={() => {}} onDone={() => {}} />
      </QueryClientProvider>,
    );
    fireEvent.change(screen.getByLabelText('Tiền thu về'), { target: { value: '1000' } });
    fireEvent.change(screen.getByLabelText('Số lượng bán'), { target: { value: '1,1234567' } });
    expect(submit().disabled).toBe(true);
    expect(screen.getByText(/tối đa 6 chữ số thập phân/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Số lượng bán'), { target: { value: '1,123456' } });
    expect(submit().disabled).toBe(false);
  });
});
