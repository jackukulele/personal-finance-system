import { describe, expect, test } from 'vitest';
import { asAnon, asUser, createTestDb } from './harness';

const U1 = '11111111-1111-1111-1111-111111111111';
const aal2 = { sub: U1, aal: 'aal2' as const };
const aal1 = { sub: U1, aal: 'aal1' as const };
const up = 'select upsert_manual_price($1, $2, $3, $4, $5)';

describe('prices', () => {
  test('upsert_manual_price replaces same key/date/source', async () => {
    const db = await createTestDb();
    await asUser(db, aal2, (tx) => tx.query(up, ['SJC_BAR', '2026-11-20', 'luong', 150e6, 152e6]));
    await asUser(db, aal2, (tx) => tx.query(up, ['SJC_BAR', '2026-11-20', 'luong', 151e6, null]));
    await asUser(db, aal2, (tx) => tx.query(up, ['SJC_BAR', '2026-11-21', 'luong', 152e6, null]));
    const r = await asUser(db, aal2, (tx) =>
      tx.query<{ on_date: string; buy_price: string; sell_price: string | null; source: string }>(
        "select on_date::text, buy_price::text, sell_price::text, source from prices order by on_date"));
    expect(r.rows).toEqual([
      { on_date: '2026-11-20', buy_price: '151000000.0000', sell_price: null, source: 'manual' },
      { on_date: '2026-11-21', buy_price: '152000000.0000', sell_price: null, source: 'manual' },
    ]);
  });

  test('validation', async () => {
    const db = await createTestDb();
    const bad = (args: unknown[], re: RegExp) =>
      expect(asUser(db, aal2, (tx) => tx.query(up, args))).rejects.toThrow(re);
    await bad(['K', '2026-11-20', 'luong', 0, null], /buy_price/);
    await bad(['K', '2026-11-20', 'luong', 1, 0], /sell_price/);
    await bad(['K', '2026-11-20', 'oz', 1, null], /unit/);
    await bad(['  ', '2026-11-20', 'luong', 1, null], /price_key/);
  });

  test('aal1 and anon denied', async () => {
    const db = await createTestDb();
    await expect(asUser(db, aal1, (tx) => tx.query(up, ['K', '2026-11-20', 'unit', 1, null])))
      .rejects.toThrow(/row-level security/);
    await expect(asAnon(db, (tx) => tx.query(up, ['K', '2026-11-20', 'unit', 1, null])))
      .rejects.toThrow(/permission denied/);
    await expect(asAnon(db, (tx) => tx.query('select * from prices'))).rejects.toThrow(/permission denied/);
  });
});
