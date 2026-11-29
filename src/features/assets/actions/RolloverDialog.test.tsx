// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

vi.mock('../../../lib/api', async (orig) => ({
  ...(await orig<typeof import('../../../lib/api')>()),
  api: { rolloverSavings: vi.fn() },
}));
vi.mock('../../../lib/supabase', () => ({ supabase: {} }));

import { RolloverDialog, type RolloverPosition } from './RolloverDialog';

const pos: RolloverPosition = {
  id: 'p1',
  remaining: 100_000_000,
  maturityOn: '2020-01-01',
  annualRate: 0.0475,
  termMonths: 12,
  interestMode: 'postpaid',
};
function setup(over: Partial<RolloverPosition> = {}) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RolloverDialog position={{ ...pos, ...over }} onClose={() => {}} onDone={() => {}} />
    </QueryClientProvider>,
  );
}
const submit = () => screen.getByRole('button', { name: 'Tái tục' }) as HTMLButtonElement;

afterEach(cleanup);

describe('RolloverDialog', () => {
  test('prefills the rate exactly (4,75) and is submittable for a matured postpaid savings', () => {
    setup();
    expect((screen.getByLabelText('Lãi suất mới (%/năm)') as HTMLInputElement).value).toBe('4,75');
    expect(submit().disabled).toBe(false);
  });
  test('refuses non-postpaid savings', () => {
    setup({ interestMode: 'prepaid_spent' });
    expect(screen.getByText('Chỉ tái tục được sổ trả lãi cuối kỳ')).toBeTruthy();
    expect(submit().disabled).toBe(true);
  });
  test('refuses a savings that has not matured yet', () => {
    setup({ maturityOn: '2099-01-01' });
    expect(screen.getByText('Sổ chưa đến hạn')).toBeTruthy();
    expect(submit().disabled).toBe(true);
  });
});
