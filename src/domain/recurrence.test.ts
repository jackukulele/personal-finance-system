import { describe, expect, test } from 'vitest';
import { expandMonthly } from './recurrence';

describe('expandMonthly', () => {
  test('keeps the anchor day and clamps to month end', () => {
    expect(expandMonthly('2026-01-31', 3)).toEqual(['2026-01-31', '2026-02-28', '2026-03-31']);
  });

  test('returns the start date alone for count 1', () => {
    expect(expandMonthly('2026-05-10', 1)).toEqual(['2026-05-10']);
  });

  test('re-anchors on the original day, not the clamped previous month', () => {
    expect(expandMonthly('2026-01-31', 4)).toEqual([
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
      '2026-04-30',
    ]);
  });

  test('handles leap years', () => {
    expect(expandMonthly('2028-01-31', 2)).toEqual(['2028-01-31', '2028-02-29']);
  });

  test('crosses year boundaries', () => {
    expect(expandMonthly('2026-11-15', 3)).toEqual(['2026-11-15', '2026-12-15', '2027-01-15']);
  });

  test('count 12 yields 12 dates', () => {
    const dates = expandMonthly('2026-01-15', 12);
    expect(dates).toHaveLength(12);
    expect(dates[11]).toBe('2026-12-15');
  });

  test('rejects count below 1 or non-integer counts', () => {
    expect(() => expandMonthly('2026-01-15', 0)).toThrow();
    expect(() => expandMonthly('2026-01-15', -2)).toThrow();
    expect(() => expandMonthly('2026-01-15', 1.5)).toThrow();
  });
});
