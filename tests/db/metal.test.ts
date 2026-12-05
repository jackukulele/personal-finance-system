import { describe, expect, test } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { asUser, createTestDb } from './harness';
import { toNum } from '../../src/domain/money';

const U1 = '11111111-1111-1111-1111-111111111111';
const aal2 = { sub: U1, aal: 'aal2' as const };

async function createMetal(
  db: PGlite,
  base: Record<string, unknown> = {},
  detail: Record<string, unknown> = {},
) {
  return asUser(db, aal2, async (tx) => {
    const res = await tx.query<{ id: string }>('select create_metal($1::jsonb, $2::jsonb) as id', [
      JSON.stringify({ opened_on: '2026-04-10', quantity: 2, total: 300_000_000, ...base }),
      JSON.stringify({
        metal: 'gold',
        product: 'SJC bar',
        unit: 'luong',
        unit_price: 150_000_000,
        price_key: 'SJC_BAR',
        ...detail,
      }),
    ]);
    return res.rows[0].id;
  });
}

describe('metal', () => {
  test('create_metal stores quantity, unit, price_key with code KL-0001 and buy txn', async () => {
    const db = await createTestDb();
    const id = await createMetal(db);

    const p = await asUser(db, aal2, (tx) =>
      tx.query<{ code: string; asset_type: string; amount: string; remaining: string; cost: string }>(
        'select code, asset_type, amount, remaining, cost from positions where id = $1',
        [id],
      ),
    );
    expect(p.rows[0].code).toBe('KL-0001');
    expect(p.rows[0].asset_type).toBe('metal');
    expect(toNum(p.rows[0].amount)).toBe(2);
    expect(toNum(p.rows[0].remaining)).toBe(2);
    expect(toNum(p.rows[0].cost)).toBe(300_000_000);

    const d = await asUser(db, aal2, (tx) =>
      tx.query<{
        metal: string;
        product: string;
        unit: string;
        price_key: string;
        owner_id: string;
      }>('select metal, product, unit, price_key, owner_id from metal_details where position_id = $1', [
        id,
      ]),
    );
    expect(d.rows[0]).toMatchObject({
      metal: 'gold',
      product: 'SJC bar',
      unit: 'luong',
      price_key: 'SJC_BAR',
      owner_id: U1,
    });

    const t = await asUser(db, aal2, (tx) =>
      tx.query<{ kind: string; quantity: string; cash: string }>(
        'select kind, quantity, cash from transactions where position_id = $1',
        [id],
      ),
    );
    expect(t.rows).toHaveLength(1);
    expect(t.rows[0].kind).toBe('buy');
    expect(toNum(t.rows[0].quantity)).toBe(2);
    expect(toNum(t.rows[0].cash)).toBe(-300_000_000);
  });

  test('create_metal validates quantity, total, metal, unit and price_key', async () => {
    const db = await createTestDb();
    await expect(createMetal(db, { quantity: 0 })).rejects.toThrow('quantity must be positive');
    await expect(createMetal(db, { total: 0 })).rejects.toThrow('total must be positive');
    await expect(createMetal(db, {}, { metal: 'platinum' })).rejects.toThrow(
      'metal must be gold or silver',
    );
    await expect(createMetal(db, {}, { unit: 'oz' })).rejects.toThrow(
      'unit must be chi, luong, gram or kg',
    );
    await expect(createMetal(db, {}, { price_key: '   ' })).rejects.toThrow(
      'price_key is required',
    );
  });
});
