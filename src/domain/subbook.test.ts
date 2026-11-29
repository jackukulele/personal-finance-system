import { describe, expect, test } from 'vitest';
import { allocateSubbook } from './subbook';

describe('allocateSubbook', () => {
  test('brief example', () => {
    expect(
      allocateSubbook(
        110_000_000,
        [10, 20, 30, 20, 20].map((m, i) => ({ sourceId: 's' + i, amount: m * 1e6 })),
      ).map((x) => x.value),
    ).toEqual([11e6, 22e6, 33e6, 22e6, 22e6]);
  });
  test('remainder distributed, sum preserved, ties to earlier index', () => {
    const r = allocateSubbook(100, [
      { sourceId: 'a', amount: 1 },
      { sourceId: 'b', amount: 1 },
      { sourceId: 'c', amount: 1 },
    ]);
    expect(r.map((x) => x.value)).toEqual([34, 33, 33]);
  });
  test('largest fractional remainder first', () => {
    // 10 * [1,2]/3 -> 3.33, 6.67 ; floor 3,6 ; leftover 1 -> second
    expect(
      allocateSubbook(10, [
        { sourceId: 'a', amount: 1 },
        { sourceId: 'b', amount: 2 },
      ]).map((x) => x.value),
    ).toEqual([3, 7]);
  });
  test('throws on empty or zero total', () => {
    expect(() => allocateSubbook(10, [])).toThrow();
    expect(() => allocateSubbook(10, [{ sourceId: 'a', amount: 0 }])).toThrow();
  });
  test('exact at large scale', () => {
    const r = allocateSubbook(
      5_000_000_000,
      [3_333_333_333, 3_333_333_333, 3_333_333_334].map((amount, i) => ({ sourceId: 's' + i, amount })),
    ).map((x) => x.value);
    expect(r.every(Number.isInteger)).toBe(true);
    expect(r.reduce((a, b) => a + b)).toBe(5_000_000_000);
  });
  test('previously overflowing case sums exactly', () => {
    const r = allocateSubbook(
      200_000_000,
      [50_000_000, 70_000_001, 79_999_999].map((amount, i) => ({ sourceId: 's' + i, amount })),
    ).map((x) => x.value);
    expect(r.reduce((a, b) => a + b)).toBe(200_000_000);
  });
  test('non-integer input throws', () => {
    expect(() => allocateSubbook(10.5, [{ sourceId: 'a', amount: 1 }])).toThrow();
    expect(() => allocateSubbook(10, [{ sourceId: 'a', amount: 1.5 }])).toThrow();
  });
});
