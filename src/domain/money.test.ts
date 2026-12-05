import { describe, it, expect } from 'vitest';
import { parseVnd, parseQuantity, parseQuantityInput, formatVnd, toNum } from './money';

describe('parseVnd', () => {
  it('parses dotted and comma-grouped amounts with currency marks', () => {
    expect(parseVnd('1.000.000')).toBe(1_000_000);
    expect(parseVnd('1,000,000 đ')).toBe(1_000_000);
    expect(parseVnd('1 000 000 VND')).toBe(1_000_000);
    expect(parseVnd('1.500.000 ₫')).toBe(1_500_000);
  });
  it('accepts plain digits', () => {
    expect(parseVnd('1500000')).toBe(1_500_000);
  });
  it('accepts a negative sign', () => {
    expect(parseVnd('-1.500.000')).toBe(-1_500_000);
    expect(parseVnd('-1500000')).toBe(-1_500_000);
  });
  it('accepts spaces as thousands separators and surrounding whitespace', () => {
    expect(parseVnd(' 500 000 ')).toBe(500_000);
  });
  it('accepts VNĐ / vnđ as currency markers', () => {
    expect(parseVnd('1.500.000 VNĐ')).toBe(1_500_000);
    expect(parseVnd('1.500.000 vnđ')).toBe(1_500_000);
  });
  it('drops an all-zero decimal tail using the other separator', () => {
    expect(parseVnd('1,500,000.00')).toBe(1_500_000); // not 150000000
    expect(parseVnd('1.500.000,00')).toBe(1_500_000);
    expect(parseVnd('1500000.00')).toBe(1_500_000);
    expect(parseVnd('1500000,0')).toBe(1_500_000);
    expect(parseVnd('1,500,000.0')).toBe(1_500_000);
  });
  it('rejects decimal amounts and foreign-format look-alikes', () => {
    expect(() => parseVnd('1.5')).toThrow('Số tiền không hợp lệ: 1.5');
    expect(() => parseVnd('1,5')).toThrow('Số tiền không hợp lệ: 1,5');
    expect(() => parseVnd('1.50')).toThrow('Số tiền không hợp lệ: 1.50');
    expect(() => parseVnd('1,500,000.50')).toThrow('Số tiền không hợp lệ: 1,500,000.50');
  });
  it('rejects mixed or misplaced separators', () => {
    expect(() => parseVnd('1.000,000,000')).toThrow('Số tiền không hợp lệ');
    expect(() => parseVnd('1.500.000.00')).toThrow('Số tiền không hợp lệ');
    expect(() => parseVnd('1,500,000,0')).toThrow('Số tiền không hợp lệ');
  });
  it('throws on invalid input', () => {
    expect(() => parseVnd('abc')).toThrow('Số tiền không hợp lệ');
    expect(() => parseVnd('')).toThrow('Số tiền không hợp lệ: ');
    expect(() => parseVnd('-')).toThrow('Số tiền không hợp lệ: -');
  });
});

describe('parseQuantity', () => {
  it('uses comma as decimal and dot as thousands separator', () => {
    expect(parseQuantity('1,5')).toBe(1.5);
    expect(parseQuantity('1.234,25')).toBe(1234.25);
    expect(parseQuantity('1.234')).toBe(1234);
    expect(parseQuantity('1234,5')).toBe(1234.5);
    expect(parseQuantity('-1,5')).toBe(-1.5);
  });
  it('rejects dot as decimal separator', () => {
    expect(() => parseQuantity('1.5')).toThrow('Số lượng không hợp lệ: 1.5');
    expect(() => parseQuantity('1.23')).toThrow('Số lượng không hợp lệ: 1.23');
  });
  it('rejects a comma before a dot', () => {
    expect(() => parseQuantity('1,234.5')).toThrow('Số lượng không hợp lệ: 1,234.5');
  });
  it('throws on invalid input', () => {
    expect(() => parseQuantity('abc')).toThrow('Số lượng không hợp lệ: abc');
    expect(() => parseQuantity('-')).toThrow('Số lượng không hợp lệ: -');
  });
});

describe('formatVnd', () => {
  it('formats with comma separators and a regular space before ₫', () => {
    expect(formatVnd(1500000)).toBe('1,500,000 ₫');
    expect(formatVnd(1000000)).toBe('1,000,000 ₫');
    expect(formatVnd(0)).toBe('0 ₫');
    expect(formatVnd(-1500000)).toBe('-1,500,000 ₫');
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

describe('parseQuantityInput', () => {
  it('accepts a dot decimal when it cannot be a thousands separator', () => {
    expect(parseQuantityInput('28.37')).toBe(28.37);
    expect(parseQuantityInput('88105.57')).toBe(88105.57);
    expect(parseQuantityInput('5.5')).toBe(5.5);
    expect(parseQuantityInput('28,37')).toBe(28.37);
  });
  it('reads international thousands and Vietnamese forms that are unambiguous', () => {
    expect(parseQuantityInput('1.500')).toBe(1.5);
    expect(parseQuantityInput('1,500')).toBe(1500);
    expect(parseQuantityInput('1,234.5')).toBe(1234.5);
    expect(parseQuantityInput('1.234.567')).toBe(1234567);
    expect(parseQuantityInput('1.234,25')).toBe(1234.25);
  });
  it('rejects malformed numbers', () => {
    expect(() => parseQuantityInput('1,23.4')).toThrow();
    expect(() => parseQuantityInput('1.2.3')).toThrow();
    expect(() => parseQuantityInput('abc')).toThrow();
  });
});
