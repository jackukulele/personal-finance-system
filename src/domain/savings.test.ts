import { describe, expect, test } from 'vitest';
import {
  accruedSimple,
  expectedAtMaturity,
  savingsStatusLabel,
  savingsValueOn,
  type Savings,
} from './savings';

const s: Savings = {
  principal: 100_000_000,
  openedOn: '2026-01-01',
  maturityOn: '2026-07-01',
  annualRate: 0.06,
  interestMode: 'postpaid',
};

describe('savings', () => {
  test('expected at maturity', () => {
    expect(expectedAtMaturity(s)).toBe(102_975_342);
    expect(expectedAtMaturity({ ...s, interestMode: 'prepaid_spent' })).toBe(100_000_000);
  });
  test('value on date', () => {
    expect(savingsValueOn(s, '2026-04-01')).toBe(101_479_452);
    expect(savingsValueOn(s, '2026-08-01')).toBe(102_975_342);
    expect(savingsValueOn({ ...s, interestMode: 'prepaid_spent' }, '2026-04-01')).toBe(100_000_000);
  });
  test('accruedSimple clamps negative days to 0', () => {
    expect(accruedSimple(100_000_000, 0.06, '2026-04-01', '2026-01-01')).toBe(0);
  });
  test('accruedSimple is exact', () => {
    expect(accruedSimple(1_000_000_000, 0.07, '2026-01-01', '2027-01-01')).toBe(70_000_000);
    expect(accruedSimple(123_456_789, 0.0655, '2026-01-01', '2026-04-08')).toBe(2_148_993);
    expect(() => accruedSimple(10.5, 0.06, '2026-01-01', '2026-02-01')).toThrow();
  });
  test('status label', () => {
    expect(savingsStatusLabel('open', '2026-07-01', '2026-07-02')).toBe('overdue');
    expect(savingsStatusLabel('open', '2026-07-01', '2026-07-01')).toBe('open');
    expect(savingsStatusLabel('closed', '2026-07-01', '2026-08-01')).toBe('closed');
  });
});
