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

async function catalog(db: PGlite, kind: string, name: string) {
  const r = await q<{ id: string }>(
    db,
    'insert into catalog_items (kind, name) values ($1, $2) returning id',
    [kind, name],
  );
  return r[0].id;
}

async function sub(db: PGlite, name: string, extra: Record<string, string | null> = {}) {
  const r = await q<{ id: string }>(
    db,
    `insert into fund_sub_accounts (name, legal_owner_id, real_owner_id, manager_id, purpose_id, platform_id)
     values ($1, $2, $3, $4, $5, $6) returning id`,
    [
      name,
      extra.legal ?? null,
      extra.real ?? null,
      extra.manager ?? null,
      extra.purpose ?? null,
      extra.platform ?? null,
    ],
  );
  return r[0].id;
}

async function buy(
  db: PGlite,
  s: string,
  date: string,
  units: number,
  total: number,
  code = 'VESAF',
) {
  const r = await q<{ id: string }>(
    db,
    'select fund_buy($1, $2, $3, $4, $5, $6, $7, null) as id',
    [s, date, code, units, 10_000, total, 'REF-1'],
  );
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
    legal_owner_id: string | null;
    purpose_id: string | null;
    code: string;
  }>(
    db,
    `select status, close_reason, closed_on::text, remaining, amount, cost, parent_id,
            opened_on::text, legal_owner_id, purpose_id, code from positions where id = $1`,
    [id],
  );
  return r[0];
}

async function setup() {
  const db = await createTestDb();
  const s1 = await sub(db, 'S1');
  const l1 = await buy(db, s1, '2020-01-01', 10, 100_000);
  const l2 = await buy(db, s1, '2021-01-01', 10, 200_000);
  return { db, s1, l1, l2 };
}

describe('funds', () => {
  test('fund_buy creates lot CQ-0001 with sub-account owner/purpose, details and buy txn', async () => {
    const db = await createTestDb();
    const person = await catalog(db, 'person', 'An');
    const purpose = await catalog(db, 'purpose', 'Retire');
    const s = await sub(db, 'Fmarket', { legal: person, real: person, purpose });
    const id = await buy(db, s, '2024-05-02', 12.5, 250_000);
    const p = await pos(db, id);
    expect(p.code).toBe('CQ-0001');
    expect(toNum(p.remaining)).toBe(12.5);
    expect(toNum(p.cost)).toBe(250_000);
    expect(p.legal_owner_id).toBe(person);
    expect(p.purpose_id).toBe(purpose);
    const d = await q<{ sub_account_id: string; fund_code: string; owner_id: string }>(
      db,
      'select sub_account_id, fund_code, owner_id from fund_details where position_id = $1',
      [id],
    );
    expect(d[0]).toMatchObject({ sub_account_id: s, fund_code: 'VESAF', owner_id: U1 });
    const t = await q<{ kind: string; cash: string; quantity: string }>(
      db,
      'select kind, cash, quantity from transactions where position_id = $1',
      [id],
    );
    expect(t).toHaveLength(1);
    expect(t[0].kind).toBe('buy');
    expect(toNum(t[0].cash)).toBe(-250_000);
  });

  test('fund_buy validates units, unit price, total', async () => {
    const db = await createTestDb();
    const s = await sub(db, 'S');
    await expect(buy(db, s, '2024-01-01', 0, 1000)).rejects.toThrow('quantity must be positive');
    await expect(buy(db, s, '2024-01-01', 1, 0)).rejects.toThrow('total must be positive');
    await expect(buy(db, s, '2024-01-01', 1, 1000.5)).rejects.toThrow(
      'amount must be a whole number of VND',
    );
    await expect(
      q(db, 'select fund_buy($1, $2, $3, $4, $5, $6, null, null)', [
        s,
        '2024-01-01',
        'X',
        1,
        0,
        1000,
      ]),
    ).rejects.toThrow('unit price must be positive');
  });

  test('fund_sell 15 consumes L1 fully then 5 of L2; consumptions (10,100000),(5,100000)', async () => {
    const { db, s1, l1, l2 } = await setup();
    await q(db, `select fund_sell($1, 'VESAF', '2026-03-01', 15, 450000, 0)`, [s1]);
    const c = await q<{ position_id: string; units: string; cost: string }>(
      db,
      `select lc.position_id, lc.units, lc.cost from lot_consumptions lc
       join positions p on p.id = lc.position_id order by p.opened_on`,
    );
    expect(c).toHaveLength(2);
    expect(c[0].position_id).toBe(l1);
    expect([toNum(c[0].units), toNum(c[0].cost)]).toEqual([10, 100_000]);
    expect(c[1].position_id).toBe(l2);
    expect([toNum(c[1].units), toNum(c[1].cost)]).toEqual([5, 100_000]);
  });

  test('lot-level cost/remaining after partial FIFO; fully consumed lot closed as sold', async () => {
    const { db, s1, l1, l2 } = await setup();
    await q(db, `select fund_sell($1, 'VESAF', '2026-03-01', 15, 450000, 0)`, [s1]);
    const a = await pos(db, l1);
    expect(a).toMatchObject({ status: 'closed', close_reason: 'sold', closed_on: '2026-03-01' });
    expect([toNum(a.remaining), toNum(a.cost)]).toEqual([0, 0]);
    const b = await pos(db, l2);
    expect(b.status).toBe('open');
    expect([toNum(b.remaining), toNum(b.cost)]).toEqual([5, 100_000]);
  });

  test('cost floors per lot with no loss: 3 units from cost 100 lot', async () => {
    const db = await createTestDb();
    const s = await sub(db, 'S');
    const l = await buy(db, s, '2020-01-01', 3, 100);
    await q(db, `select fund_sell($1, 'VESAF', '2026-03-01', 1, 10, 0)`, [s]);
    expect(toNum((await pos(db, l)).cost)).toBe(67); // consumed floor(100/3)=33
    await q(db, `select fund_sell($1, 'VESAF', '2026-03-02', 2, 10, 0)`, [s]);
    const last = await pos(db, l);
    expect([toNum(last.remaining), toNum(last.cost), last.status]).toEqual([0, 0, 'closed']);
    const sum = await q<{ c: string }>(db, 'select sum(cost) c from lot_consumptions');
    expect(toNum(sum[0].c)).toBe(100);
  });

  test('per-lot sell txns sum to proceeds - fee and carry cost_basis', async () => {
    const { db, s1, l1, l2 } = await setup();
    const first = await q<{ id: string }>(
      db,
      `select fund_sell($1, 'VESAF', '2026-03-01', 15, 1001, 7) as id`,
      [s1],
    );
    const t = await q<{
      position_id: string;
      kind: string;
      cash: string;
      fee: string;
      quantity: string;
      cost_basis: string;
      id: string;
    }>(
      db,
      `select id, position_id, kind, cash, fee, quantity, cost_basis from transactions
       where kind = 'sell' order by quantity desc`,
    );
    expect(t).toHaveLength(2);
    expect(t.every((x) => x.kind === 'sell')).toBe(true);
    expect(t[0].position_id).toBe(l1);
    expect(t[0].id).toBe(first[0].id);
    expect(t[1].position_id).toBe(l2);
    expect(t.reduce((a, x) => a + toNum(x.cash), 0)).toBe(1001 - 7);
    expect(t.reduce((a, x) => a + toNum(x.fee), 0)).toBe(7);
    expect(t.map((x) => toNum(x.cost_basis))).toEqual([100_000, 100_000]);
    const lc = await q<{ txn_id: string }>(db, 'select txn_id from lot_consumptions');
    expect(new Set(lc.map((x) => x.txn_id))).toEqual(new Set(t.map((x) => x.id)));
  });

  test('fund_sell 25 raises "cannot sell more than remaining"', async () => {
    const { db, s1 } = await setup();
    await expect(
      q(db, `select fund_sell($1, 'VESAF', '2026-03-01', 25, 1000, 0)`, [s1]),
    ).rejects.toThrow('cannot sell more than remaining');
  });

  test('fund_sell only touches lots of the given sub-account and fund', async () => {
    const { db, s1, l1, l2 } = await setup();
    const s2 = await sub(db, 'S2');
    const other = await buy(db, s2, '2019-01-01', 10, 50_000);
    const otherFund = await buy(db, s1, '2019-06-01', 10, 70_000, 'OTHER');
    await q(db, `select fund_sell($1, 'VESAF', '2026-03-01', 20, 1000, 0)`, [s1]);
    expect((await pos(db, l1)).status).toBe('closed');
    expect((await pos(db, l2)).status).toBe('closed');
    expect(toNum((await pos(db, other)).remaining)).toBe(10);
    expect(toNum((await pos(db, otherFund)).remaining)).toBe(10);
    // case-sensitive fund code
    await expect(
      q(db, `select fund_sell($1, 'vesaf', '2026-03-02', 1, 1000, 0)`, [s1]),
    ).rejects.toThrow('cannot sell more than remaining');
  });

  test('fund_sell validates whole-VND and quantity', async () => {
    const { db, s1 } = await setup();
    await expect(
      q(db, `select fund_sell($1, 'VESAF', '2026-03-01', 0, 1000, 0)`, [s1]),
    ).rejects.toThrow('quantity must be positive');
    await expect(
      q(db, `select fund_sell($1, 'VESAF', '2026-03-01', 1, 1000.5, 0)`, [s1]),
    ).rejects.toThrow('amount must be a whole number of VND');
  });

  test('sell_position and split_position reject fund lots', async () => {
    const { db, l1 } = await setup();
    await expect(
      q(db, `select sell_position($1, '2026-03-01', 1, 10, 0)`, [l1]),
    ).rejects.toThrow('use fund_sell for fund lots');
    await expect(
      q(db, `select split_position($1, '2026-03-01', '[{"quantity":10}]'::jsonb)`, [l1]),
    ).rejects.toThrow('use fund_transfer for fund lots');
  });

  test('fund_transfer book 15 creates lots in target with original opened_on and cost, owner from target', async () => {
    const { db, s1, l1, l2 } = await setup();
    const person = await catalog(db, 'person', 'Binh');
    const purpose = await catalog(db, 'purpose', 'House');
    const s2 = await sub(db, 'S2', { legal: person, purpose });
    const r = await q<{ ids: string[] }>(
      db,
      `select fund_transfer($1, $2, 'VESAF', '2026-03-01', 15, 'book') as ids`,
      [s1, s2],
    );
    expect(r[0].ids).toHaveLength(2);
    const [n1, n2] = r[0].ids;
    const a = await pos(db, n1);
    expect(a).toMatchObject({
      opened_on: '2020-01-01',
      parent_id: l1,
      legal_owner_id: person,
      purpose_id: purpose,
      status: 'open',
    });
    expect([toNum(a.amount), toNum(a.remaining), toNum(a.cost)]).toEqual([10, 10, 100_000]);
    const b = await pos(db, n2);
    expect(b).toMatchObject({ opened_on: '2021-01-01', parent_id: l2 });
    expect([toNum(b.remaining), toNum(b.cost)]).toEqual([5, 100_000]);
    const d = await q<{ sub_account_id: string; fund_code: string }>(
      db,
      'select sub_account_id, fund_code from fund_details where position_id = $1',
      [n1],
    );
    expect(d[0]).toEqual({ sub_account_id: s2, fund_code: 'VESAF' });
    expect(await pos(db, l1)).toMatchObject({ status: 'closed', close_reason: 'transferred' });
    const src2 = await pos(db, l2);
    expect([src2.status, toNum(src2.remaining), toNum(src2.cost)]).toEqual(['open', 5, 100_000]);
  });

  test('fund_transfer book creates no external cash (is_internal), linked in/out', async () => {
    const { db, s1 } = await setup();
    const s2 = await sub(db, 'S2');
    await q(db, `select fund_transfer($1, $2, 'VESAF', '2026-03-01', 15, 'book')`, [s1, s2]);
    const t = await q<{
      id: string;
      kind: string;
      cash: string;
      is_internal: boolean;
      related_txn_id: string | null;
    }>(
      db,
      `select id, kind, cash, is_internal, related_txn_id from transactions
       where kind in ('transfer_out', 'transfer_in')`,
    );
    expect(t).toHaveLength(4);
    expect(t.every((x) => x.is_internal && toNum(x.cash) === 0)).toBe(true);
    const ins = t.filter((x) => x.kind === 'transfer_in');
    const outIds = new Set(t.filter((x) => x.kind === 'transfer_out').map((x) => x.id));
    expect(ins.every((x) => x.related_txn_id && outIds.has(x.related_txn_id))).toBe(true);
  });

  test('fund_transfer real records sell with proceeds and a new lot dated on_date', async () => {
    const { db, s1 } = await setup();
    const s2 = await sub(db, 'S2');
    const r = await q<{ ids: string[] }>(
      db,
      `select fund_transfer($1, $2, 'VESAF', '2026-03-01', 15, 'real', 600000, 1000, 12000, 49.5) as ids`,
      [s1, s2],
    );
    const [sellTxn, newLot] = r[0].ids;
    const sells = await q<{ cash: string }>(db, `select cash from transactions where kind = 'sell'`);
    expect(sells.reduce((a, x) => a + toNum(x.cash), 0)).toBe(599_000);
    const p = await pos(db, newLot);
    expect(p.opened_on).toBe('2026-03-01');
    expect([toNum(p.remaining), toNum(p.cost)]).toEqual([49.5, 599_000]);
    const d = await q<{ sub_account_id: string; unit_price: string }>(
      db,
      'select sub_account_id, unit_price from fund_details where position_id = $1',
      [newLot],
    );
    expect(d[0].sub_account_id).toBe(s2);
    expect(toNum(d[0].unit_price)).toBe(12_000);
    const buyTxn = await q<{ related_txn_id: string; cash: string }>(
      db,
      `select related_txn_id, cash from transactions where position_id = $1 and kind = 'buy'`,
      [newLot],
    );
    expect(buyTxn[0].related_txn_id).toBe(sellTxn);
    expect(toNum(buyTxn[0].cash)).toBe(-599_000);
  });

  test('fund_transfer rejects same sub-account and bad real params', async () => {
    const { db, s1 } = await setup();
    const s2 = await sub(db, 'S2');
    await expect(
      q(db, `select fund_transfer($1, $1, 'VESAF', '2026-03-01', 5, 'book')`, [s1]),
    ).rejects.toThrow('cannot transfer to the same sub-account');
    await expect(
      q(db, `select fund_transfer($1, $2, 'VESAF', '2026-03-01', 5, 'real', 1000, 0, 0, 5)`, [
        s1,
        s2,
      ]),
    ).rejects.toThrow('unit price must be positive');
    await expect(
      q(db, `select fund_transfer($1, $2, 'VESAF', '2026-03-01', 5, 'real', 1000, 0, 100, 0)`, [
        s1,
        s2,
      ]),
    ).rejects.toThrow('quantity must be positive');
    await expect(
      q(db, `select fund_transfer($1, $2, 'VESAF', '2026-03-01', 25, 'book')`, [s1, s2]),
    ).rejects.toThrow('cannot sell more than remaining');
  });

  test('correct_position corrects a fund lot cost and unit_price; FIFO still orders by opened_on', async () => {
    const { db, s1, l1, l2 } = await setup();
    const r = await q<{ id: string }>(
      db,
      `select correct_position($1, '{"cost": 150000}'::jsonb, '{"unit_price": 12345}'::jsonb, 'typo') as id`,
      [l1],
    );
    const n = r[0].id;
    expect(await pos(db, l1)).toMatchObject({ status: 'closed', close_reason: 'corrected' });
    const p = await pos(db, n);
    expect(p).toMatchObject({ status: 'open', parent_id: l1, opened_on: '2020-01-01' });
    expect([toNum(p.remaining), toNum(p.cost)]).toEqual([10, 150_000]);
    const d = await q<{ sub_account_id: string; fund_code: string; unit_price: string }>(
      db,
      'select sub_account_id, fund_code, unit_price from fund_details where position_id = $1',
      [n],
    );
    expect(d[0].sub_account_id).toBe(s1);
    expect(d[0].fund_code).toBe('VESAF');
    expect(toNum(d[0].unit_price)).toBe(12_345);
    // FIFO sells the corrected (oldest) lot first
    await q(db, `select fund_sell($1, 'VESAF', '2026-03-01', 10, 1000, 0)`, [s1]);
    expect((await pos(db, n)).status).toBe('closed');
    expect(toNum((await pos(db, l2)).remaining)).toBe(10);
    const c = await q<{ cost: string }>(db, 'select cost from lot_consumptions');
    expect(toNum(c[0].cost)).toBe(150_000);
  });

  test('correct_position on fund lot rejects sub-account, fund_code and owner patches', async () => {
    const { db, l1 } = await setup();
    const s2 = await sub(db, 'S2');
    await expect(
      q(db, `select correct_position($1, '{}'::jsonb, jsonb_build_object('sub_account_id', $2::text), 'x')`, [
        l1,
        s2,
      ]),
    ).rejects.toThrow('use fund_transfer to change sub-account or owner');
    await expect(
      q(db, `select correct_position($1, '{}'::jsonb, '{"fund_code":"ZZZ"}'::jsonb, 'x')`, [l1]),
    ).rejects.toThrow('use fund_transfer to change sub-account or owner');
    await expect(
      q(db, `select correct_position($1, jsonb_build_object('purpose_id', $2::text), '{}'::jsonb, 'x')`, [
        l1,
        s2,
      ]),
    ).rejects.toThrow('use fund_transfer to change sub-account or owner');
  });

  test('_fund_take / _fund_buy guards: negative units and invalid mode', async () => {
    const { db, s1 } = await setup();
    await expect(
      q(db, `select _fund_take($1, null, 'VESAF', '2026-03-01', -5, 0, 0, 'sell')`, [s1]),
    ).rejects.toThrow('quantity must be positive');
    await expect(
      q(db, `select _fund_take($1, null, 'VESAF', '2026-03-01', 5, 0, 0, 'bogus')`, [s1]),
    ).rejects.toThrow('invalid mode');
    await expect(
      q(db, `select _fund_buy($1, '2026-03-01', 'VESAF', -1, 100, 1000, null, null, null)`, [s1]),
    ).rejects.toThrow('quantity must be positive');
  });

  test('fund_sell rejects fee above proceeds; per-lot cash never negative', async () => {
    const { db, s1 } = await setup();
    await expect(
      q(db, `select fund_sell($1, 'VESAF', '2026-03-01', 5, 10, 11)`, [s1]),
    ).rejects.toThrow('fee must not exceed proceeds');
    const db3 = await createTestDb();
    const s = await sub(db3, 'S');
    await buy(db3, s, '2020-01-01', 1, 100);
    await buy(db3, s, '2021-01-01', 1, 100);
    await buy(db3, s, '2022-01-01', 1, 100);
    await q(db3, `select fund_sell($1, 'VESAF', '2026-03-01', 3, 10, 10)`, [s]);
    const t = await q<{ cash: string; fee: string }>(db3, `select cash, fee from transactions where kind = 'sell'`);
    expect(t).toHaveLength(3);
    expect(t.every((x) => toNum(x.cash) >= 0)).toBe(true);
    expect(t.reduce((a, x) => a + toNum(x.cash), 0)).toBe(0);
    expect(t.reduce((a, x) => a + toNum(x.fee), 0)).toBe(10);
    // proceeds 3, fee 2 over 3 lots: naive pro-rata would give the first lot negative cash
    const db4 = await createTestDb();
    const s4 = await sub(db4, 'S');
    await buy(db4, s4, '2020-01-01', 1, 100);
    await buy(db4, s4, '2021-01-01', 1, 100);
    await buy(db4, s4, '2022-01-01', 1, 100);
    await q(db4, `select fund_sell($1, 'VESAF', '2026-03-01', 3, 3, 2)`, [s4]);
    const t4 = await q<{ cash: string; fee: string }>(db4, `select cash, fee from transactions where kind = 'sell'`);
    expect(t4.every((x) => toNum(x.cash) >= 0)).toBe(true);
    expect(t4.reduce((a, x) => a + toNum(x.cash), 0)).toBe(1);
    expect(t4.reduce((a, x) => a + toNum(x.fee), 0)).toBe(2);
  });
});
