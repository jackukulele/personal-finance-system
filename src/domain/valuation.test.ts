import { describe, expect, test } from 'vitest';
import { positionValueOn, priceOn, type Quote } from './valuation';
import type { Savings } from './savings';

const quotes: Quote[] = [
  { priceKey: 'SJC_BAR', onDate: '2026-11-20', unit: 'luong', buyPrice: 150_000_000 },
];
const metal = (priceKey: string) =>
  ({ assetType: 'metal', status: 'open', remaining: 2, unit: 'chi', priceKey, cost: 28e6 }) as const;

describe('priceOn', () => {
  test('latest quote on or before date; ignores future; last wins on tie', () => {
    const qs: Quote[] = [
      { priceKey: 'A', onDate: '2026-11-10', unit: 'unit', buyPrice: 1 },
      { priceKey: 'A', onDate: '2026-11-15', unit: 'unit', buyPrice: 2 },
      { priceKey: 'A', onDate: '2026-11-15', unit: 'unit', buyPrice: 3 },
      { priceKey: 'A', onDate: '2026-11-25', unit: 'unit', buyPrice: 9 },
      { priceKey: 'B', onDate: '2026-11-16', unit: 'unit', buyPrice: 7 },
    ];
    expect(priceOn(qs, 'A', '2026-11-20')?.buyPrice).toBe(3);
    expect(priceOn(qs, 'A', '2026-11-05')).toBeNull();
    expect(priceOn(qs, 'C', '2026-11-20')).toBeNull();
  });
});

describe('positionValueOn', () => {
  test('metal fresh / stale / no price', () => {
    expect(positionValueOn(metal('SJC_BAR'), '2026-11-21', quotes)).toEqual({
      value: 30_000_000, priceDate: '2026-11-20', stale: false });
    expect(positionValueOn(metal('SJC_BAR'), '2026-11-28', quotes).stale).toBe(true);
    expect(positionValueOn(metal('NONE'), '2026-11-28', quotes)).toEqual({
      value: 28e6, priceDate: null, stale: true });
  });

  test('metal ignores future quotes', () => {
    expect(positionValueOn(metal('SJC_BAR'), '2026-11-19', quotes)).toEqual({
      value: 28e6, priceDate: null, stale: true });
  });

  test('fund_lot: floor(remaining x buyPrice), stale after 8 days', () => {
    const q: Quote[] = [{ priceKey: 'VFF', onDate: '2026-11-20', unit: 'unit', buyPrice: 12_345.6789 }];
    const p = { assetType: 'fund_lot', status: 'open', remaining: 10.5, fundCode: 'VFF', cost: 100_000 } as const;
    expect(positionValueOn(p, '2026-11-28', q)).toEqual({
      value: Math.floor(10.5 * 12_345.6789), priceDate: '2026-11-20', stale: false });
    expect(positionValueOn(p, '2026-11-29', q).stale).toBe(true);
    expect(positionValueOn({ ...p, fundCode: 'X' }, '2026-11-28', q)).toEqual({
      value: 100_000, priceDate: null, stale: true });
  });

  test('closed position throws', () => {
    expect(() => positionValueOn({ ...metal('SJC_BAR'), status: 'closed' }, '2026-11-21', quotes))
      .toThrow('position is closed');
  });

  test('savings variant', () => {
    const savings: Savings = {
      principal: 100_000_000, annualRate: 0.06, openedOn: '2026-01-01', maturityOn: '2027-01-01',
      interestMode: 'postpaid',
    };
    const r = positionValueOn(
      { assetType: 'savings', status: 'open', cost: 100_000_000, savings },
      '2026-07-01', []);
    expect(r.priceDate).toBeNull();
    expect(r.stale).toBe(false);
    expect(r.value).toBeGreaterThanOrEqual(100_000_000);
  });

  test('cd variant and rate-table gap fallback', () => {
    const cd = (rows: { unit: 'day' | 'month'; fromN: number; toN: number; annualRate: number }[]) => ({
      assetType: 'cd', status: 'open', cost: 100_000_000,
      cd: { principal: 100_000_000, openedOn: '2026-01-01', maturityOn: '2027-01-01', rows },
    }) as const;
    const ok = positionValueOn(cd([{ unit: 'month', fromN: 0, toN: 99, annualRate: 0.06 }]), '2026-07-01', []);
    expect(ok.priceDate).toBeNull();
    expect(ok.stale).toBe(false);
    expect(ok.value).toBeGreaterThan(100_000_000);
    expect(positionValueOn(cd([]), '2026-07-01', [])).toEqual({
      value: 100_000_000, priceDate: null, stale: true });
  });

  test('metal stale boundary: 3 days fresh, 4 days stale', () => {
    expect(positionValueOn(metal('SJC_BAR'), '2026-11-23', quotes).stale).toBe(false);
    expect(positionValueOn(metal('SJC_BAR'), '2026-11-24', quotes).stale).toBe(true);
  });

  test('metal with a non-metal quote unit falls back to cost, stale, keeps priceDate', () => {
    const q: Quote[] = [{ priceKey: 'SJC_BAR', onDate: '2026-11-20', unit: 'unit', buyPrice: 5 }];
    expect(positionValueOn(metal('SJC_BAR'), '2026-11-21', q)).toEqual({
      value: 28e6, priceDate: '2026-11-20', stale: true });
  });

  test('exact floors', () => {
    const fq: Quote[] = [{ priceKey: 'F', onDate: '2026-11-20', unit: 'unit', buyPrice: 15234.56 }];
    // 1234.567891 x 15234.56 = 18808... exact: 1234567891 * 1523456 / 1e8
    const exact = Number((1234567891n * 1523456n) / 100_000_000n);
    expect(positionValueOn(
      { assetType: 'fund_lot', status: 'open', remaining: 1234.567891, fundCode: 'F', cost: 1 },
      '2026-11-21', fq).value).toBe(exact);
    const mq = (unit: string, buyPrice: number): Quote[] =>
      [{ priceKey: 'M', onDate: '2026-11-20', unit, buyPrice }];
    const m = (remaining: number, unit: 'chi' | 'luong' | 'gram' | 'kg') =>
      ({ assetType: 'metal', status: 'open', remaining, unit, priceKey: 'M', cost: 1 }) as const;
    expect(positionValueOn(m(3, 'chi'), '2026-11-21', mq('luong', 150_000_000)).value).toBe(45_000_000);
    expect(positionValueOn(m(1, 'gram'), '2026-11-21', mq('luong', 150_000_000)).value).toBe(4_000_000);
    expect(positionValueOn(m(0.1, 'luong'), '2026-11-21', mq('luong', 150_000_000)).value).toBe(15_000_000);
  });
});
