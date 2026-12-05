import { describe, expect, test } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { asUser, createTestDb } from './harness';
import { toNum } from '../../src/domain/money';

const U1 = '11111111-1111-1111-1111-111111111111';
const aal2 = { sub: U1, aal: 'aal2' as const };

async function q<T extends object = Record<string, unknown>>(
  db: PGlite,
  sql: string,
  params: unknown[] = [],
) {
  return asUser(db, aal2, async (tx) => (await tx.query<T>(sql, params)).rows);
}

async function createMetal(db: PGlite, base: Record<string, unknown> = {}) {
  const r = await q<{ id: string }>(db, 'select create_metal($1::jsonb, $2::jsonb) as id', [
    JSON.stringify({ opened_on: '2026-04-10', quantity: 5, total: 750_000_000, ...base }),
    JSON.stringify({ metal: 'gold', unit: 'chi', unit_price: 15_000_000, price_key: 'SJC_BAR' }),
  ]);
  return r[0].id;
}

async function createSavings(
  db: PGlite,
  base: Record<string, unknown> = {},
  detail: Record<string, unknown> = {},
) {
  const r = await q<{ id: string }>(db, 'select create_savings($1::jsonb, $2::jsonb) as id', [
    JSON.stringify({ opened_on: '2026-01-01', principal: 100_000_000, ...base }),
    JSON.stringify({
      term_months: 6,
      maturity_on: '2026-07-01',
      annual_rate: 0.06,
      interest_mode: 'postpaid',
      account_no: 'ACC-1',
      ...detail,
    }),
  ]);
  return r[0].id;
}

async function pos(db: PGlite, id: string) {
  const r = await q<{
    status: string;
    close_reason: string | null;
    closed_on: string | null;
    remaining: string;
    amount: string;
    cost: string;
    parent_id: string | null;
    opened_on: string;
    asset_type: string;
  }>(
    db,
    `select status, close_reason, closed_on::text, remaining, amount, cost, parent_id,
            opened_on::text, asset_type from positions where id = $1`,
    [id],
  );
  return r[0];
}

async function txns(db: PGlite, id: string) {
  return q<{
    kind: string;
    cash: string;
    quantity: string;
    is_internal: boolean;
    fee: string;
    occurred_on: string;
    note: string | null;
  }>(
    db,
    `select kind, cash, quantity, is_internal, fee, occurred_on::text, note
     from transactions where position_id = $1 order by created_at, kind`,
    [id],
  );
}

const sell = (db: PGlite, id: string, qty: number, proceeds = 0, fee = 0, d = '2026-05-01') =>
  q(db, 'select sell_position($1, $2, $3, $4, $5)', [id, d, qty, proceeds, fee]);

describe('sell_position', () => {
  test('partial sell of 2 of 5 chi leaves 3 and position open', async () => {
    const db = await createTestDb();
    const id = await createMetal(db);
    await sell(db, id, 2, 310_000_000, 100_000);
    const p = await pos(db, id);
    expect(p.status).toBe('open');
    expect(toNum(p.remaining)).toBe(3);
    const t = (await txns(db, id)).find((x) => x.kind === 'sell')!;
    expect(toNum(t.cash)).toBe(309_900_000);
    expect(toNum(t.fee)).toBe(100_000);
    expect(toNum(t.quantity)).toBe(2);
  });

  test('selling all closes with reason sold and closed_on', async () => {
    const db = await createTestDb();
    const id = await createMetal(db);
    await sell(db, id, 5, 700_000_000, 0, '2026-06-02');
    const p = await pos(db, id);
    expect(p).toMatchObject({ status: 'closed', close_reason: 'sold', closed_on: '2026-06-02' });
    expect(toNum(p.remaining)).toBe(0);
  });

  test('oversell raises "cannot sell more than remaining"', async () => {
    const db = await createTestDb();
    const id = await createMetal(db);
    await expect(sell(db, id, 5.000001, 1)).rejects.toThrow('cannot sell more than remaining');
  });

  test('sell twice full remaining: second raises "position is not open"', async () => {
    const db = await createTestDb();
    const id = await createMetal(db);
    await sell(db, id, 5, 700_000_000);
    await expect(sell(db, id, 5, 700_000_000)).rejects.toThrow('position is not open');
  });

  test('non-positive quantity raises', async () => {
    const db = await createTestDb();
    const id = await createMetal(db);
    await expect(sell(db, id, 0, 1)).rejects.toThrow('quantity must be positive');
  });

  test('anon cannot execute', async () => {
    const db = await createTestDb();
    await expect(
      db.transaction(async (tx) => {
        await tx.query('set local role anon');
        await tx.query('select sell_position($1, $2, 1, 1, 0)', [U1, '2026-05-01']);
      }),
    ).rejects.toThrow();
  });
});

describe('split_position', () => {
  test('split 100tr into 60tr/40tr: parent closed split, children keep opened_on, details copied', async () => {
    const db = await createTestDb();
    const id = await createSavings(db);
    const r = await q<{ ids: string[] }>(db, 'select split_position($1, $2, $3::jsonb) as ids', [
      id,
      '2026-03-01',
      JSON.stringify([{ quantity: 60_000_000 }, { quantity: 40_000_000, note: 'child b' }]),
    ]);
    const ids = r[0].ids;
    expect(ids).toHaveLength(2);
    const parent = await pos(db, id);
    expect(parent).toMatchObject({ status: 'closed', close_reason: 'split', closed_on: '2026-03-01' });
    const kids = await Promise.all(ids.map((i) => pos(db, i)));
    expect(kids.map((k) => toNum(k.amount))).toEqual([60_000_000, 40_000_000]);
    for (const k of kids) {
      expect(k).toMatchObject({
        status: 'open',
        parent_id: id,
        opened_on: '2026-01-01',
        asset_type: 'savings',
      });
      expect(toNum(k.remaining)).toBe(toNum(k.amount));
    }
    expect(kids.map((k) => toNum(k.cost))).toEqual([60_000_000, 40_000_000]);
    const d = await q<{ account_no: string; annual_rate: string; maturity_on: string }>(
      db,
      'select account_no, annual_rate, maturity_on::text from savings_details where position_id = any($1)',
      [ids],
    );
    expect(d).toHaveLength(2);
    for (const x of d) {
      expect(x.account_no).toBe('ACC-1');
      expect(toNum(x.annual_rate)).toBe(0.06);
      expect(x.maturity_on).toBe('2026-07-01');
    }
    const out = (await txns(db, id)).find((x) => x.kind === 'split_out')!;
    expect(out.is_internal).toBe(true);
    expect(toNum(out.cash)).toBe(0);
    const inn = (await txns(db, ids[0])).find((x) => x.kind === 'split_in')!;
    expect(inn.is_internal).toBe(true);
    expect(toNum(inn.cash)).toBe(0);
  });

  test('split with wrong sum raises', async () => {
    const db = await createTestDb();
    const id = await createSavings(db);
    await expect(
      q(db, 'select split_position($1, $2, $3::jsonb)', [
        id,
        '2026-03-01',
        JSON.stringify([{ quantity: 60_000_000 }, { quantity: 30_000_000 }]),
      ]),
    ).rejects.toThrow('split parts must sum to remaining');
  });

  test('split cost rounding: cost 10_000_001 over 3 equal parts sums to 10_000_001', async () => {
    const db = await createTestDb();
    const id = await createMetal(db, { quantity: 3, total: 10_000_001 });
    const r = await q<{ ids: string[] }>(db, 'select split_position($1, $2, $3::jsonb) as ids', [
      id,
      '2026-05-01',
      JSON.stringify([{ quantity: 1 }, { quantity: 1 }, { quantity: 1 }]),
    ]);
    const costs = (await Promise.all(r[0].ids.map((i) => pos(db, i)))).map((k) => toNum(k.cost));
    expect(costs).toEqual([3_333_335, 3_333_333, 3_333_333]);
    expect(costs.reduce((a, b) => a + b, 0)).toBe(10_000_001);
  });

  test('one-part split is allowed and can change owner/purpose', async () => {
    const db = await createTestDb();
    const id = await createMetal(db);
    const r = await q<{ ids: string[] }>(db, 'select split_position($1, $2, $3::jsonb) as ids', [
      id,
      '2026-05-01',
      JSON.stringify([{ quantity: 5, note: 'moved' }]),
    ]);
    expect(r[0].ids).toHaveLength(1);
    const k = await pos(db, r[0].ids[0]);
    expect(toNum(k.cost)).toBe(750_000_000);
    expect((await pos(db, id)).close_reason).toBe('split');
  });

  test('non-positive part raises', async () => {
    const db = await createTestDb();
    const id = await createMetal(db);
    await expect(
      q(db, 'select split_position($1, $2, $3::jsonb)', [
        id,
        '2026-05-01',
        JSON.stringify([{ quantity: 6 }, { quantity: -1 }]),
      ]),
    ).rejects.toThrow('quantity must be positive');
  });

  test('closed source raises "position is not open"', async () => {
    const db = await createTestDb();
    const id = await createMetal(db);
    await sell(db, id, 5, 1);
    await expect(
      q(db, 'select split_position($1, $2, $3::jsonb)', [
        id,
        '2026-05-01',
        JSON.stringify([{ quantity: 5 }]),
      ]),
    ).rejects.toThrow('position is not open');
  });
});

describe('correct_position', () => {
  test('closes old as corrected and links new via parent_id', async () => {
    const db = await createTestDb();
    const id = await createMetal(db);
    const r = await q<{ id: string }>(
      db,
      'select correct_position($1, $2::jsonb, $3::jsonb, $4) as id',
      [id, JSON.stringify({ note: 'fixed' }), JSON.stringify({ product: 'PNJ' }), 'typo'],
    );
    const n = await pos(db, r[0].id);
    expect(n).toMatchObject({ status: 'open', parent_id: id, opened_on: '2026-04-10' });
    expect((await pos(db, id)).close_reason).toBe('corrected');
    expect((await pos(db, id)).status).toBe('closed');
    const d = await q<{ product: string; unit: string }>(
      db,
      'select product, unit from metal_details where position_id = $1',
      [r[0].id],
    );
    expect(d[0]).toEqual({ product: 'PNJ', unit: 'chi' });
    const t = (await txns(db, r[0].id)).find((x) => x.kind === 'correct')!;
    expect(toNum(t.cash)).toBe(0);
    expect(t.note).toBe('typo');
  });

  test('cost change adds retroactive cash txn dated opened_on', async () => {
    const db = await createTestDb();
    const id = await createMetal(db);
    const r = await q<{ id: string }>(
      db,
      'select correct_position($1, $2::jsonb, $3::jsonb, $4) as id',
      [id, JSON.stringify({ cost: 760_000_000, opened_on: '2026-04-09' }), '{}', 'wrong price'],
    );
    const t = (await txns(db, r[0].id)).find((x) => x.kind === 'correct')!;
    expect(toNum(t.cash)).toBe(-10_000_000);
    expect(t.occurred_on).toBe('2026-04-09');
    expect(toNum((await pos(db, r[0].id)).cost)).toBe(760_000_000);
  });

  test('unknown field raises; amount after partial sell raises', async () => {
    const db = await createTestDb();
    const id = await createMetal(db);
    await expect(
      q(db, 'select correct_position($1, $2::jsonb, $3::jsonb, $4)', [id, '{"bogus":1}', '{}', 'x']),
    ).rejects.toThrow('unknown field bogus');
    await expect(
      q(db, 'select correct_position($1, $2::jsonb, $3::jsonb, $4)', [id, '{}', '{"bogus":1}', 'x']),
    ).rejects.toThrow('unknown field bogus');
    await sell(db, id, 1, 1);
    await expect(
      q(db, 'select correct_position($1, $2::jsonb, $3::jsonb, $4)', [id, '{"amount":4}', '{}', 'x']),
    ).rejects.toThrow('cannot correct amount after partial sell');
  });
});

describe('correct_position cost for savings/cd', () => {
  test('principal correction on savings sets cost = new principal', async () => {
    const db = await createTestDb();
    const id = await createSavings(db);
    const r = await q<{ id: string }>(db, 'select correct_position($1, $2::jsonb, $3::jsonb, $4) as id', [
      id,
      JSON.stringify({ amount: 110_000_000 }),
      '{}',
      'typo',
    ]);
    const n = await pos(db, r[0].id);
    expect(toNum(n.remaining)).toBe(110_000_000);
    expect(toNum(n.cost)).toBe(110_000_000);
    const t = (await txns(db, r[0].id)).find((x) => x.kind === 'correct')!;
    expect(toNum(t.cash)).toBe(-10_000_000);
  });

  test('savings: explicit cost matching the new principal is accepted, mismatched cost rejected', async () => {
    const db = await createTestDb();
    const id = await createSavings(db);
    await expect(
      q(db, 'select correct_position($1, $2::jsonb, $3::jsonb, $4)', [id, '{"cost":90000000}', '{}', 'x']),
    ).rejects.toThrow('cost must equal principal for savings and cd');
    await expect(
      q(db, 'select correct_position($1, $2::jsonb, $3::jsonb, $4)', [
        id,
        '{"amount":110000000,"cost":100000000}',
        '{}',
        'x',
      ]),
    ).rejects.toThrow('cost must equal principal for savings and cd');
    const r = await q<{ id: string }>(db, 'select correct_position($1, $2::jsonb, $3::jsonb, $4) as id', [
      id,
      '{"amount":110000000,"cost":110000000}',
      '{}',
      'x',
    ]);
    expect(toNum((await pos(db, r[0].id)).cost)).toBe(110_000_000);
  });
});

describe('savings expected + rollover', () => {
  test('_savings_expected: 100_000_000 at 6% 2026-01-01 -> 2026-07-01 is 102_975_342', async () => {
    const db = await createTestDb();
    const id = await createSavings(db);
    const r = await q<{ v: string }>(db, 'select _savings_expected($1) as v', [id]);
    expect(toNum(r[0].v)).toBe(102_975_342);
  });

  const roll = (db: PGlite, id: string, d: string, n: number) =>
    q<{ id: string }>(db, 'select rollover_savings($1, $2, $3, $4, $5, $6) as id', [
      id,
      d,
      n,
      0.07,
      '2027-01-01',
      6,
    ]);

  test('rollover before maturity raises "not matured yet"', async () => {
    const db = await createTestDb();
    const id = await createSavings(db);
    await expect(roll(db, id, '2026-06-30', 100_000_000)).rejects.toThrow('not matured yet');
  });

  test('rollover creates linked new savings with new rate and closes old as rolled_over (N < M)', async () => {
    const db = await createTestDb();
    const id = await createSavings(db);
    const r = await roll(db, id, '2026-07-01', 100_000_000);
    const old = await pos(db, id);
    expect(old).toMatchObject({
      status: 'closed',
      close_reason: 'rolled_over',
      closed_on: '2026-07-01',
    });
    const n = await pos(db, r[0].id);
    expect(n).toMatchObject({ status: 'open', parent_id: id, opened_on: '2026-07-01' });
    expect(toNum(n.amount)).toBe(100_000_000);
    expect(toNum(n.cost)).toBe(100_000_000);
    const d = await q<{
      annual_rate: string;
      maturity_on: string;
      term_months: number;
      account_no: string;
    }>(
      db,
      'select annual_rate, maturity_on::text, term_months, account_no from savings_details where position_id = $1',
      [r[0].id],
    );
    expect(toNum(d[0].annual_rate)).toBe(0.07);
    expect(d[0].maturity_on).toBe('2027-01-01');
    expect(d[0].term_months).toBe(6);
    expect(d[0].account_no).toBe('ACC-1');

    // M = 102_975_342 > N: internal 100_000_000 + external interest 2_975_342
    const o = (await txns(db, id)).filter((x) => x.kind === 'rollover_out');
    expect(o.map((x) => [toNum(x.cash), x.is_internal]).sort()).toEqual(
      [
        [100_000_000, true],
        [2_975_342, false],
      ].sort(),
    );
    const i = (await txns(db, r[0].id)).filter((x) => x.kind === 'rollover_in');
    expect(i.map((x) => [toNum(x.cash), x.is_internal])).toEqual([[-100_000_000, true]]);
    expect((await txns(db, r[0].id)).some((x) => x.kind === 'buy')).toBe(false);
  });

  test('rollover with top-up (N > M) adds external cash out', async () => {
    const db = await createTestDb();
    const id = await createSavings(db);
    const r = await roll(db, id, '2026-07-05', 110_000_000);
    const o = (await txns(db, id)).filter((x) => x.kind === 'rollover_out');
    expect(o.map((x) => [toNum(x.cash), x.is_internal])).toEqual([[102_975_342, true]]);
    const i = (await txns(db, r[0].id)).filter((x) => x.kind === 'rollover_in');
    expect(i.map((x) => [toNum(x.cash), x.is_internal]).sort()).toEqual(
      [
        [-102_975_342, true],
        [-7_024_658, false],
      ].sort(),
    );
    expect(toNum((await pos(db, r[0].id)).cost)).toBe(110_000_000);
  });

  test('rollover rejects non-postpaid', async () => {
    const db = await createTestDb();
    const id = await createSavings(
      db,
      {},
      { interest_mode: 'prepaid_spent', prepaid_interest: 1_000_000 },
    );
    await expect(roll(db, id, '2026-07-01', 100_000_000)).rejects.toThrow(
      'rollover only supports postpaid savings',
    );
  });
});

describe('fix round 1', () => {
  const splitQ = (db: PGlite, id: string, parts: unknown[]) =>
    q<{ ids: string[] }>(db, 'select split_position($1, $2, $3::jsonb) as ids', [
      id,
      '2026-05-02',
      JSON.stringify(parts),
    ]);

  test('partial sell reduces cost basis and records cost_basis; split after sell splits remaining cost', async () => {
    const db = await createTestDb();
    const id = await createMetal(db);
    await sell(db, id, 2, 310_000_000);
    const p = await pos(db, id);
    expect(toNum(p.cost)).toBe(450_000_000);
    const t = await q<{ cost_basis: string }>(
      db,
      "select cost_basis from transactions where position_id = $1 and kind = 'sell'",
      [id],
    );
    expect(toNum(t[0].cost_basis)).toBe(300_000_000);
    const r = await splitQ(db, id, [{ quantity: 1 }, { quantity: 2 }]);
    const costs = (await Promise.all(r[0].ids.map((i) => pos(db, i)))).map((k) => toNum(k.cost));
    expect(costs).toEqual([150_000_000, 300_000_000]);
  });

  test('selling everything ends with cost 0 and full cost_basis', async () => {
    const db = await createTestDb();
    const id = await createMetal(db, { quantity: 3, total: 10_000_001 });
    await sell(db, id, 1, 1);
    await sell(db, id, 2, 1);
    expect(toNum((await pos(db, id)).cost)).toBe(0);
    const t = await q<{ cost_basis: string }>(
      db,
      "select cost_basis from transactions where position_id = $1 and kind = 'sell' order by created_at",
      [id],
    );
    expect(t.reduce((a, x) => a + toNum(x.cost_basis), 0)).toBe(10_000_001);
  });

  test('correct after partial sell: new amount = old remaining, cost = old cost', async () => {
    const db = await createTestDb();
    const id = await createMetal(db);
    await sell(db, id, 2, 310_000_000);
    const r = await q<{ id: string }>(db, 'select correct_position($1, $2::jsonb, $3::jsonb, $4) as id', [
      id,
      JSON.stringify({ note: 'n' }),
      '{}',
      'fix',
    ]);
    const n = await pos(db, r[0].id);
    expect(toNum(n.amount)).toBe(3);
    expect(toNum(n.remaining)).toBe(3);
    expect(toNum(n.cost)).toBe(450_000_000);
  });

  test('correct writes a linked internal txn on the old position', async () => {
    const db = await createTestDb();
    const id = await createMetal(db);
    const r = await q<{ id: string }>(db, 'select correct_position($1, $2::jsonb, $3::jsonb, $4) as id', [
      id,
      '{}',
      '{}',
      'why',
    ]);
    const oldT = (await txns(db, id)).find((x) => x.kind === 'correct')!;
    expect(oldT.is_internal).toBe(true);
    expect(toNum(oldT.cash)).toBe(0);
    expect(toNum(oldT.quantity)).toBe(5);
    const link = await q<{ ok: boolean }>(
      db,
      `select exists (
         select 1 from transactions o join transactions n on n.id = o.related_txn_id
         where o.position_id = $1 and n.position_id = $2 and n.kind = 'correct') as ok`,
      [id, r[0].id],
    );
    expect(link[0].ok).toBe(true);
  });

  test('split prorates prepaid_interest exactly', async () => {
    const db = await createTestDb();
    const id = await createSavings(
      db,
      {},
      { interest_mode: 'prepaid_spent', prepaid_interest: 1_000_001 },
    );
    const r = await splitQ(db, id, [{ quantity: 60_000_000 }, { quantity: 40_000_000 }]);
    const d = await q<{ prepaid_interest: string }>(
      db,
      'select prepaid_interest from savings_details where position_id = any($1) order by prepaid_interest',
      [r[0].ids],
    );
    const vals = d.map((x) => toNum(x.prepaid_interest));
    expect(vals.reduce((a, b) => a + b, 0)).toBe(1_000_001);
    expect(vals).toEqual([400_000, 600_001]);
  });

  test('split prorates cd expected_at_maturity exactly', async () => {
    const db = await createTestDb();
    const tid = await asUser(db, aal2, async (tx) => {
      const res = await tx.query<{ id: string }>('select save_rate_table($1, $2::jsonb, null) as id', [
        'VCB',
        JSON.stringify([{ unit: 'month', from_n: 1, to_n: 6, annual_rate: 0.05 }]),
      ]);
      return res.rows[0].id;
    });
    const cd = await q<{ id: string }>(db, 'select create_cd($1::jsonb, $2::jsonb) as id', [
      JSON.stringify({ opened_on: '2026-03-01', principal: 100_000_000 }),
      JSON.stringify({
        maturity_on: '2026-09-01',
        rate_table_id: tid,
        expected_at_maturity: 102_500_001,
      }),
    ]);
    const r = await splitQ(db, cd[0].id, [{ quantity: 60_000_000 }, { quantity: 40_000_000 }]);
    const d = await q<{ expected_at_maturity: string }>(
      db,
      'select expected_at_maturity from cd_details where position_id = any($1) order by expected_at_maturity',
      [r[0].ids],
    );
    const vals = d.map((x) => toNum(x.expected_at_maturity));
    expect(vals.reduce((a, b) => a + b, 0)).toBe(102_500_001);
    expect(vals).toEqual([41_000_000, 61_500_001]);
  });

  test('whole-number and sign validation', async () => {
    const db = await createTestDb();
    const m = await createMetal(db);
    const s = await createSavings(db);
    await expect(sell(db, m, 1, 100.5)).rejects.toThrow('amount must be a whole number of VND');
    await expect(sell(db, m, 1, 100, 0.5)).rejects.toThrow('amount must be a whole number of VND');
    await expect(sell(db, s, 1000.5, 1000)).rejects.toThrow('amount must be a whole number of VND');
    await expect(splitQ(db, s, [{ quantity: 50_000_000.5 }, { quantity: 49_999_999.5 }])).rejects.toThrow(
      'amount must be a whole number of VND',
    );
    await expect(
      q(db, 'select correct_position($1, $2::jsonb, $3::jsonb, $4)', [m, '{"cost":-1}', '{}', 'x']),
    ).rejects.toThrow('cost must not be negative');
    await expect(
      q(db, 'select correct_position($1, $2::jsonb, $3::jsonb, $4)', [s, '{"amount":0}', '{}', 'x']),
    ).rejects.toThrow('quantity must be positive');
    await expect(
      q(db, 'select rollover_savings($1, $2, $3, $4, $5, $6)', [s, '2026-07-01', 100.5, 0.07, '2027-01-01', 6]),
    ).rejects.toThrow('amount must be a whole number of VND');
  });
});
