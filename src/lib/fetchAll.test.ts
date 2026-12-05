import { describe, expect, test } from 'vitest';
import { fetchAll } from './fetchAll';

function fake(total: number, calls: [number, number][]) {
  const all = Array.from({ length: total }, (_, i) => ({ id: i }));
  return (from: number, to: number) => {
    calls.push([from, to]);
    return Promise.resolve({ data: all.slice(from, to + 1), error: null });
  };
}

describe('fetchAll', () => {
  test('2.5 pages -> all rows in order', async () => {
    const calls: [number, number][] = [];
    const rows = await fetchAll<{ id: number }>(fake(2500, calls));
    expect(rows).toHaveLength(2500);
    expect(rows.map((r) => r.id)).toEqual(Array.from({ length: 2500 }, (_, i) => i));
    expect(calls).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
  });
  test('exact multiple needs one extra empty page; empty ok', async () => {
    const calls: [number, number][] = [];
    expect(await fetchAll(fake(1000, calls))).toHaveLength(1000);
    expect(calls).toHaveLength(2);
    expect(await fetchAll(fake(0, []))).toEqual([]);
  });
  test('throws translated error', async () => {
    await expect(
      fetchAll(() => Promise.resolve({ data: null, error: { message: 'position not found' } })),
    ).rejects.toThrow('Không tìm thấy khoản này');
  });
});
