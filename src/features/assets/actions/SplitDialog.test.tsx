// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const splitPosition = vi.fn();
vi.mock('../../../lib/api', async (orig) => ({
  ...(await orig<typeof import('../../../lib/api')>()),
  api: { splitPosition: (a: unknown) => splitPosition(a) },
}));
vi.mock('../../../lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({ eq: () => ({ order: () => Promise.resolve({ data: [], error: null }) }) }),
    }),
  },
}));

import { SplitDialog } from './SplitDialog';

const position = { id: 'p1', assetType: 'savings' as const, remaining: 100_000_000 };

function setup(onDone = vi.fn()) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <SplitDialog position={position} onClose={() => {}} onDone={onDone} />
    </QueryClientProvider>,
  );
  return onDone;
}
const submit = () => screen.getByRole('button', { name: 'Tách' }) as HTMLButtonElement;
const qty = (i: number) => screen.getByLabelText(`Phần ${i} số lượng`);

beforeEach(() => {
  splitPosition.mockReset();
});
afterEach(cleanup);

describe('SplitDialog', () => {
  test('shows remaining difference and disables submit until sums match', () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Thêm phần' }));
    fireEvent.change(qty(1), { target: { value: '60000000' } });
    fireEvent.change(qty(2), { target: { value: '30000000' } });
    expect(screen.getByText(/Còn lệch 10\.000\.000 ₫/)).toBeTruthy();
    expect(submit().disabled).toBe(true);
    fireEvent.change(qty(2), { target: { value: '40000000' } });
    expect(screen.getByText(/Khớp số còn lại/)).toBeTruthy();
    expect(submit().disabled).toBe(false);
  });

  test('submits parts once even on double click', async () => {
    splitPosition.mockReturnValue(new Promise(() => {}));
    setup();
    fireEvent.change(qty(1), { target: { value: '100000000' } });
    fireEvent.click(submit());
    fireEvent.submit(submit().form!);
    await waitFor(() => expect(splitPosition).toHaveBeenCalledTimes(1));
    expect(splitPosition.mock.calls[0][0]).toMatchObject({
      positionId: 'p1',
      parts: [{ quantity: 100_000_000 }],
    });
  });

  test('metal parts with more than 6 decimals are rejected', () => {
    const qc = new QueryClient();
    cleanup();
    render(
      <QueryClientProvider client={qc}>
        <SplitDialog position={{ id: 'p1', assetType: 'metal', remaining: 1 }} onClose={() => {}} onDone={() => {}} />
      </QueryClientProvider>,
    );
    fireEvent.change(qty(1), { target: { value: '1,0000001' } });
    expect(submit().disabled).toBe(true);
    expect(screen.getByText(/tối đa 6 chữ số thập phân/)).toBeTruthy();
  });
});
