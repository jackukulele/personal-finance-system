import { RateTableGapError, cdValueOn, type RateRow } from './cd';
import { daysBetween } from './dates';
import { savingsValueOn, type Savings } from './savings';
import type { MetalUnit } from './units';

export type Quote = { priceKey: string; onDate: string; unit: string; buyPrice: number };

export const STALE_DAYS = { metal: 3, fund_lot: 8 } as const;

type Base = { status: 'open' | 'closed'; cost: number };

export type PositionForValuation =
  | (Base & { assetType: 'savings'; savings: Savings })
  | (Base & {
      assetType: 'cd';
      cd: { principal: number; openedOn: string; maturityOn: string; rows: RateRow[] };
    })
  | (Base & { assetType: 'metal'; remaining: number; unit: MetalUnit; priceKey: string })
  | (Base & { assetType: 'fund_lot'; remaining: number; fundCode: string });

// Grams x100 per unit (integers): chi 3.75 g, luong 37.5 g, gram 1 g, kg 1000 g.
const GRAMS_X100: Record<MetalUnit, number> = { chi: 375, luong: 3750, gram: 100, kg: 100_000 };

function isMetalUnit(u: string): u is MetalUnit {
  return Object.hasOwn(GRAMS_X100, u);
}

/** floor(qty x fromFactor / toFactor x price) in exact integer math (qty 6 dp, price 4 dp). */
function exactValue(qty: number, fromFactor: number, price: number, toFactor: number): number {
  const num = BigInt(Math.round(qty * 1e6)) * BigInt(fromFactor) * BigInt(Math.round(price * 1e4));
  return Number(num / (BigInt(toFactor) * 10_000_000_000n));
}

export type Valuation = { value: number; priceDate: string | null; stale: boolean };

/** Latest quote for key with onDate <= date; on equal onDate the last in array order wins. */
export function priceOn(quotes: Quote[], key: string, date: string): Quote | null {
  let best: Quote | null = null;
  for (const q of quotes) {
    if (q.priceKey !== key || q.onDate > date) continue;
    if (best === null || q.onDate >= best.onDate) best = q;
  }
  return best;
}

/** Current value of an OPEN position. Without a quote, falls back to remaining cost basis. */
export function positionValueOn(
  p: PositionForValuation,
  date: string,
  quotes: Quote[],
): Valuation {
  if (p.status === 'closed') throw new Error('position is closed');
  switch (p.assetType) {
    case 'savings':
      return { value: savingsValueOn(p.savings, date), priceDate: null, stale: false };
    case 'cd':
      try {
        return { value: cdValueOn(p.cd, date), priceDate: null, stale: false };
      } catch (e) {
        if (e instanceof RateTableGapError) return { value: p.cost, priceDate: null, stale: true };
        throw e;
      }
    case 'metal':
    case 'fund_lot': {
      const key = p.assetType === 'metal' ? p.priceKey : p.fundCode;
      const q = priceOn(quotes, key, date);
      if (!q) return { value: p.cost, priceDate: null, stale: true };
      const stale = daysBetween(q.onDate, date) > STALE_DAYS[p.assetType];
      let value: number;
      if (p.assetType === 'metal') {
        if (!isMetalUnit(q.unit)) return { value: p.cost, priceDate: q.onDate, stale: true };
        value = exactValue(p.remaining, GRAMS_X100[p.unit], q.buyPrice, GRAMS_X100[q.unit]);
      } else {
        value = exactValue(p.remaining, 1, q.buyPrice, 1);
      }
      return { value, priceDate: q.onDate, stale };
    }
  }
}
