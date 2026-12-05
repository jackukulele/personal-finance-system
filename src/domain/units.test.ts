import { describe, expect, test } from 'vitest';
import { convertQty } from './units';

describe('convertQty', () => {
  test('lượng and chỉ: 1 lượng = 10 chỉ', () => {
    expect(convertQty(1, 'luong', 'chi')).toBe(10);
    expect(convertQty(10, 'chi', 'luong')).toBeCloseTo(1, 12);
  });

  test('chỉ to gram: 1 chỉ = 3.75 g', () => {
    expect(convertQty(1, 'chi', 'gram')).toBeCloseTo(3.75);
  });

  test('kg to lượng: 1 kg = 1000 g = 26.666... lượng', () => {
    expect(convertQty(2, 'kg', 'luong')).toBeCloseTo(53.333333, 5);
  });

  test('same unit is identity', () => {
    expect(convertQty(7.5, 'gram', 'gram')).toBe(7.5);
  });

  test('zero is allowed', () => {
    expect(convertQty(0, 'kg', 'chi')).toBe(0);
  });

  test('throws on negative or non-finite quantity', () => {
    expect(() => convertQty(-1, 'chi', 'gram')).toThrow();
    expect(() => convertQty(Number.NaN, 'chi', 'gram')).toThrow();
    expect(() => convertQty(Number.POSITIVE_INFINITY, 'chi', 'gram')).toThrow();
  });
});
