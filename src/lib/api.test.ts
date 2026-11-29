import { beforeEach, describe, expect, test, vi } from 'vitest';

const rpc = vi.fn();
vi.mock('./supabase', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));

import { api, translateError } from './api';

describe('translateError', () => {
  test('exact messages', () => {
    expect(translateError('cannot sell more than remaining')).toBe('Không được bán vượt số còn lại');
    expect(translateError('transactions are append-only')).toBe(
      'Giao dịch chỉ được thêm, không được sửa hoặc xoá',
    );
  });
  test('prefix messages', () => {
    expect(translateError('unknown field foo')).toContain('foo');
    expect(translateError('unknown field foo')).not.toBe('unknown field foo');
    expect(translateError('no detail copier for asset type xyz')).toContain('xyz');
    expect(translateError('unknown asset type: abc')).toContain('abc');
  });
  test('unknown passes through', () => {
    expect(translateError('something else entirely')).toBe('something else entirely');
  });
});

describe('api wrappers', () => {
  beforeEach(() => rpc.mockReset());

  test('sellPosition maps args to SQL parameter names and returns id', async () => {
    rpc.mockResolvedValue({ data: 'txn-1', error: null });
    const id = await api.sellPosition({
      positionId: 'p1',
      onDate: '2026-01-02',
      quantity: 2,
      proceeds: 100,
      fee: 5,
    });
    expect(id).toBe('txn-1');
    expect(rpc).toHaveBeenCalledWith('sell_position', {
      position_id: 'p1',
      on_date: '2026-01-02',
      quantity: 2,
      proceeds: 100,
      fee: 5,
    });
  });

  test('errors are thrown as translated Error', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'cannot sell more than remaining' } });
    await expect(
      api.sellPosition({ positionId: 'p1', onDate: '2026-01-02', quantity: 9, proceeds: 1 }),
    ).rejects.toThrow('Không được bán vượt số còn lại');
  });

  test('completePlannedCashflow uses p_ parameter names', async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    await api.completePlannedCashflow({ id: 'c1', actualOn: '2026-02-01', actualAmount: 10 });
    expect(rpc).toHaveBeenCalledWith('complete_planned_cashflow', {
      p_id: 'c1',
      p_actual_on: '2026-02-01',
      p_actual_amount: 10,
    });
  });
});
