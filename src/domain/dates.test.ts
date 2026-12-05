import { describe, it, expect } from 'vitest';
import { todayVN, daysBetween, addMonths } from './dates';

describe('todayVN', () => {
  it('uses Asia/Ho_Chi_Minh, not UTC', () => {
    expect(todayVN(new Date('2026-11-28T18:30:00Z'))).toBe('2026-11-29'); // 01:30 sáng VN
    expect(todayVN(new Date('2026-11-28T16:59:00Z'))).toBe('2026-11-28');
  });
});

describe('daysBetween', () => {
  it('counts calendar days', () => {
    expect(daysBetween('2026-01-01', '2026-07-01')).toBe(181);
  });
  it('returns a negative value when to is before from', () => {
    expect(daysBetween('2026-07-01', '2026-01-01')).toBe(-181);
  });
  it('is zero for the same day', () => {
    expect(daysBetween('2026-03-15', '2026-03-15')).toBe(0);
  });
});

describe('addMonths', () => {
  it('clamps to end of shorter month', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
  });
  it('supports negative n', () => {
    expect(addMonths('2026-03-31', -1)).toBe('2026-02-28');
    expect(addMonths('2026-01-15', -2)).toBe('2025-11-15');
  });
  it('crosses year boundary', () => {
    expect(addMonths('2026-12-10', 1)).toBe('2027-01-10');
  });
});
