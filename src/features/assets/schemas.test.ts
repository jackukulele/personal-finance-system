import { describe, expect, test } from 'vitest';
import { fmtPercent, tryPercent } from './forms/fields';
import { cdSchema, fundBuySchema, metalSchema, savingsSchema, splitSchema } from './schemas';

const savings = {
  openedOn: '2026-01-01',
  principal: 100_000_000,
  termMonths: 12,
  maturityOn: '2027-01-01',
  annualRate: 0.055,
  interestMode: 'postpaid' as const,
};

describe('savingsSchema', () => {
  test('accepts a valid postpaid savings', () => {
    expect(savingsSchema.safeParse(savings).success).toBe(true);
  });
  test('rejects maturity on or before opened date', () => {
    expect(savingsSchema.safeParse({ ...savings, maturityOn: '2025-12-31', openedOn: '2026-01-01' }).success).toBe(false);
    expect(savingsSchema.safeParse({ ...savings, maturityOn: '2026-01-01' }).success).toBe(false);
  });
  test('prepaid requires positive prepaidInterest; postpaid forbids it', () => {
    expect(savingsSchema.safeParse({ ...savings, interestMode: 'prepaid_spent', prepaidInterest: undefined }).success).toBe(false);
    expect(savingsSchema.safeParse({ ...savings, interestMode: 'prepaid_spent', prepaidInterest: 0 }).success).toBe(false);
    expect(savingsSchema.safeParse({ ...savings, interestMode: 'prepaid_subbook', prepaidInterest: 500_000 }).success).toBe(true);
    expect(savingsSchema.safeParse({ ...savings, prepaidInterest: 500_000 }).success).toBe(false);
  });
  test('principal must be a positive whole number', () => {
    expect(savingsSchema.safeParse({ ...savings, principal: 0 }).success).toBe(false);
    expect(savingsSchema.safeParse({ ...savings, principal: 10.5 }).success).toBe(false);
  });
  test('sources must sum to principal', () => {
    const ok = [{ sourceId: 'a', amount: 60_000_000 }, { sourceId: 'b', amount: 40_000_000 }];
    expect(savingsSchema.safeParse({ ...savings, sources: ok }).success).toBe(true);
    expect(savingsSchema.safeParse({ ...savings, sources: [{ sourceId: 'a', amount: 1 }] }).success).toBe(false);
  });
});

describe('cdSchema', () => {
  const cd = { openedOn: '2026-01-01', principal: 50_000_000, maturityOn: '2027-01-01', rateTableId: 't1' };
  test('requires rate table and later maturity', () => {
    expect(cdSchema.safeParse(cd).success).toBe(true);
    expect(cdSchema.safeParse({ ...cd, rateTableId: undefined }).success).toBe(false);
    expect(cdSchema.safeParse({ ...cd, maturityOn: '2026-01-01' }).success).toBe(false);
  });
});

describe('metalSchema', () => {
  const m = { openedOn: '2026-01-01', metal: 'gold' as const, unit: 'chi' as const, quantity: 2.5, total: 20_000_000, priceKey: 'SJC' };
  test('valid, and rejects blank price key / non-positive quantity / fractional total', () => {
    expect(metalSchema.safeParse(m).success).toBe(true);
    expect(metalSchema.safeParse({ ...m, priceKey: ' ' }).success).toBe(false);
    expect(metalSchema.safeParse({ ...m, quantity: 0 }).success).toBe(false);
    expect(metalSchema.safeParse({ ...m, total: 1.5 }).success).toBe(false);
  });
});

describe('fundBuySchema', () => {
  const f = { subAccountId: 's1', openedOn: '2026-01-01', fundCode: 'DCDS', units: 10.5, unitPrice: 12345.6789, total: 129_629 };
  test('allows 4-decimal NAV and 6-decimal units, rejects more', () => {
    expect(fundBuySchema.safeParse(f).success).toBe(true);
    expect(fundBuySchema.safeParse({ ...f, unitPrice: 1.23456 }).success).toBe(false);
    expect(fundBuySchema.safeParse({ ...f, units: 1.1234567 }).success).toBe(false);
    expect(fundBuySchema.safeParse({ ...f, fundCode: '' }).success).toBe(false);
  });
});

describe('splitSchema', () => {
  test('parts must sum exactly to remaining', () => {
    expect(splitSchema(100e6).safeParse({ parts: [{ quantity: 60e6 }, { quantity: 30e6 }] }).success).toBe(false);
    expect(splitSchema(100e6).safeParse({ parts: [{ quantity: 60e6 }, { quantity: 40e6 }] }).success).toBe(true);
  });
  test('a single part is allowed; empty and non-positive parts are not', () => {
    expect(splitSchema(100e6).safeParse({ parts: [{ quantity: 100e6 }] }).success).toBe(true);
    expect(splitSchema(100e6).safeParse({ parts: [] }).success).toBe(false);
    expect(splitSchema(100e6).safeParse({ parts: [{ quantity: 100e6 }, { quantity: 0 }] }).success).toBe(false);
  });
  test('fractional metal quantities sum without float drift', () => {
    expect(splitSchema(0.3).safeParse({ parts: [{ quantity: 0.1 }, { quantity: 0.2 }] }).success).toBe(true);
  });
});

describe('fmtPercent', () => {
  test('round-trips through tryPercent at numeric(7,5) precision', () => {
    for (const r of [0.0475, 0.05125, 0.065, 0.05, 0, 0.1]) {
      expect(tryPercent(fmtPercent(r))).toBe(r);
    }
    expect(fmtPercent(0.0475)).toBe('4.75');
    expect(fmtPercent(0.05)).toBe('5');
  });
});
