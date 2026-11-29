import { describe, expect, test } from 'vitest';
import { cdRateFor, cdValueOn, RateTableGapError, validateRateRows, type RateRow } from './cd';

const rows: RateRow[] = [
  { unit: 'day', fromN: 0, toN: 7, annualRate: 0.005 },
  { unit: 'day', fromN: 8, toN: 15, annualRate: 0.01 },
  { unit: 'day', fromN: 16, toN: 30, annualRate: 0.03 },
  { unit: 'month', fromN: 1, toN: 6, annualRate: 0.05 },
];
const cd = { principal: 100_000_000, openedOn: '2026-03-01', maturityOn: '2026-09-01', rows };

describe('cd', () => {
  test('cdValueOn accrues with the rate for the holding period', () => {
    expect(cdValueOn(cd, '2026-03-11')).toBe(100_027_397);
    expect(cdValueOn(cd, '2026-03-08')).toBe(100_009_589);
    expect(cdValueOn(cd, '2026-03-01')).toBe(100_000_000);
  });

  test('cdValueOn stops accruing at maturity', () => {
    expect(cdValueOn(cd, '2027-01-01')).toBe(cdValueOn(cd, '2026-09-01'));
  });

  test('cdRateFor uses full calendar months for month rows', () => {
    expect(cdRateFor(rows, '2026-03-01', '2026-04-15')).toBe(0.05);
    expect(cdRateFor(rows, '2026-01-31', '2026-03-31')).toBe(0.05); // 59 days, 2 months (clamped)
    expect(cdRateFor(rows, '2026-03-01', '2026-03-31')).toBe(0.03); // 30 days, 0 months
  });

  test('day row wins when both units match', () => {
    const r: RateRow[] = [
      { unit: 'month', fromN: 0, toN: 6, annualRate: 0.05 },
      { unit: 'day', fromN: 0, toN: 30, annualRate: 0.01 },
    ];
    expect(cdRateFor(r, '2026-03-01', '2026-03-11')).toBe(0.01);
  });

  test('gap throws RateTableGapError', () => {
    expect(() => cdRateFor(rows.slice(0, 2), '2026-03-01', '2026-03-20')).toThrow(RateTableGapError);
    expect(() => cdRateFor(rows.slice(0, 2), '2026-03-01', '2026-03-20')).toThrow(
      'Bảng lãi suất không có dòng cho thời gian nắm giữ này',
    );
  });

  test('validateRateRows reports overlap and from > to', () => {
    expect(
      validateRateRows([
        { unit: 'day', fromN: 0, toN: 7, annualRate: 0.01 },
        { unit: 'day', fromN: 5, toN: 10, annualRate: 0.02 },
      ]),
    ).toHaveLength(1);
    expect(validateRateRows([{ unit: 'day', fromN: 9, toN: 7, annualRate: 0.01 }])).toHaveLength(1);
    expect(validateRateRows(rows)).toEqual([]);
    // same range in different units is not an overlap
    expect(
      validateRateRows([
        { unit: 'day', fromN: 0, toN: 7, annualRate: 0.01 },
        { unit: 'month', fromN: 0, toN: 7, annualRate: 0.02 },
      ]),
    ).toEqual([]);
  });
});
