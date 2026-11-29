import { describe, it, expect } from 'vitest';
import { parseVnd, parseQuantity, formatVnd, toNum } from './money';

describe('parseVnd', () => {
  it('parses dotted and comma-grouped amounts with currency marks', () => {
    expect(parseVnd('1.000.000')).toBe(1_000_000);
    expect(parseVnd('1,000,000 đ')).toBe(1_000_000);
    expect(parseVnd('1 000 000 VND')).toBe(1_000_000);
    expect(parseVnd('1.500.000 ₫')).toBe(1_500_000);
  });
  it('throws on invalid input', () => {
    expect(() => parseVnd('abc')).toThrow('Số tiền không hợp lệ');
    expect(() => parseVnd('')).toThrow('Số tiền không hợp lệ: ');
  });
});

describe('parseQuantity', () => {
  it('uses comma as decimal and dot as thousands separator', () => {
    expect(parseQuantity('1,5')).toBe(1.5);
    expect(parseQuantity('1.234,25')).toBe(1234.25);
  });
  it('throws on invalid input', () => {
    expect(() => parseQuantity('abc')).toThrow('Số lượng không hợp lệ: abc');
  });
});

describe('formatVnd', () => {
  it('formats with dot separators and a regular space before ₫', () => {
    expect(formatVnd(1500000)).toBe('1.500.000 ₫');
    expect(formatVnd(1000000)).toBe('1.000.000 ₫');
    expect(formatVnd(0)).toBe('0 ₫');
    expect(formatVnd(-1500000)).toBe('-1.500.000 ₫');
  });
});

describe('toNum', () => {
  it('converts numeric strings and numbers', () => {
    expect(toNum('100000000')).toBe(100_000_000);
    expect(toNum(42)).toBe(42);
  });
  it('returns 0 for null', () => {
    expect(toNum(null)).toBe(0);
  });
  it('throws on non-numeric strings', () => {
    expect(() => toNum('abc')).toThrow();
  });
});
