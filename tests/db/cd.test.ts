import { describe, expect, test } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { asUser, createTestDb } from './harness';
import { toNum } from '../../src/domain/money';

const U1 = '11111111-1111-1111-1111-111111111111';
const U2 = '22222222-2222-2222-2222-222222222222';
const aal2 = { sub: U1, aal: 'aal2' as const };
const u2 = { sub: U2, aal: 'aal2' as const };

const rows = [
  { unit: 'day', from_n: 0, to_n: 7, annual_rate: 0.005 },
  { unit: 'month', from_n: 1, to_n: 6, annual_rate: 0.05 },
];

async function saveTable(
  db: PGlite,
  r: unknown[] = rows,
  user: { sub: string; aal: 'aal2' } = aal2,
  tableId: string | null = null,
) {
  return asUser(db, user, async (tx) => {
    const res = await tx.query<{ id: string }>(
      'select save_rate_table($1, $2::jsonb, $3::uuid) as id',
      ['VCB', JSON.stringify(r), tableId],
    );
    return res.rows[0].id;
  });
}

async function createCd(
  db: PGlite,
  tableId: string,
  over: Record<string, unknown> = {},
  principal = 100_000_000,
) {
  return asUser(db, aal2, async (tx) => {
    const res = await tx.query<{ id: string }>('select create_cd($1::jsonb, $2::jsonb) as id', [
      JSON.stringify({ opened_on: '2026-03-01', principal }),
      JSON.stringify({
        contract_no: 'CD-123456',
        maturity_on: '2026-09-01',
        rate_table_id: tableId,
        expected_at_maturity: 102_500_000,
        ...over,
      }),
    ]);
    return res.rows[0].id;
  });
}

describe('cd', () => {
  test('save_rate_table rejects overlapping rows of same unit', async () => {
    const db = await createTestDb();
    await expect(
      saveTable(db, [
        { unit: 'day', from_n: 0, to_n: 7, annual_rate: 0.01 },
        { unit: 'day', from_n: 7, to_n: 10, annual_rate: 0.02 },
      ]),
    ).rejects.toThrow('rate table rows overlap');
    // different units with the same range are fine
    await saveTable(db, [
      { unit: 'day', from_n: 0, to_n: 7, annual_rate: 0.01 },
      { unit: 'month', from_n: 0, to_n: 7, annual_rate: 0.02 },
    ]);
  });

  test('save_rate_table validates rows and replaces them', async () => {
    const db = await createTestDb();
    await expect(saveTable(db, [])).rejects.toThrow('rate table must have rows');
    await expect(
      saveTable(db, [{ unit: 'day', from_n: 9, to_n: 7, annual_rate: 0.01 }]),
    ).rejects.toThrow();
    const id = await saveTable(db);
    const id2 = await saveTable(db, [{ unit: 'day', from_n: 0, to_n: 30, annual_rate: 0.03 }], aal2, id);
    expect(id2).toBe(id);
    const r = await asUser(db, aal2, (tx) =>
      tx.query<{ unit: string; owner_id: string; annual_rate: string }>(
        'select unit, owner_id, annual_rate from rate_table_rows where table_id = $1',
        [id],
      ),
    );
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0].owner_id).toBe(U1);
    expect(Number(r.rows[0].annual_rate)).toBe(0.03);
  });

  test("save_rate_table cannot replace another user's table", async () => {
    const db = await createTestDb();
    const t = await saveTable(db, rows, u2);
    await expect(saveTable(db, rows, aal2, t)).rejects.toThrow();
  });

  test('one rate table can be referenced by several CDs', async () => {
    const db = await createTestDb();
    const t = await saveTable(db);
    const a = await createCd(db, t);
    const b = await createCd(db, t);
    const d = await asUser(db, aal2, (tx) =>
      tx.query('select position_id from cd_details where rate_table_id = $1', [t]),
    );
    expect(d.rows).toHaveLength(2);
    expect(a).not.toBe(b);
  });

  test('create_cd creates CD code with buy txn', async () => {
    const db = await createTestDb();
    const t = await saveTable(db);
    const id = await createCd(db, t);
    const p = await asUser(db, aal2, (tx) =>
      tx.query<{ code: string; asset_type: string; amount: string; remaining: string; cost: string }>(
        'select code, asset_type, amount, remaining, cost from positions where id = $1',
        [id],
      ),
    );
    expect(p.rows[0].code).toBe('CD-0001');
    expect(p.rows[0].asset_type).toBe('cd');
    expect(toNum(p.rows[0].amount)).toBe(100_000_000);
    expect(toNum(p.rows[0].remaining)).toBe(100_000_000);
    expect(toNum(p.rows[0].cost)).toBe(100_000_000);
    const t2 = await asUser(db, aal2, (q) =>
      q.query<{ kind: string; cash: string }>(
        'select kind, cash from transactions where position_id = $1',
        [id],
      ),
    );
    expect(t2.rows).toHaveLength(1);
    expect(t2.rows[0].kind).toBe('buy');
    expect(toNum(t2.rows[0].cash)).toBe(-100_000_000);
    const d = await asUser(db, aal2, (q) =>
      q.query<{ owner_id: string }>('select owner_id from cd_details where position_id = $1', [id]),
    );
    expect(d.rows[0].owner_id).toBe(U1);
  });

  test('create_cd validates principal and maturity', async () => {
    const db = await createTestDb();
    const t = await saveTable(db);
    await expect(createCd(db, t, {}, 0)).rejects.toThrow('principal must be positive');
    await expect(createCd(db, t, { maturity_on: '2026-03-01' })).rejects.toThrow(
      'maturity_on must be after opened_on',
    );
  });

  test("create_cd rejects another user's rate table", async () => {
    const db = await createTestDb();
    const t = await saveTable(db, rows, u2);
    await expect(createCd(db, t)).rejects.toThrow('rate table not found');
  });

  test('correct_position on CD principal sets cost = new principal; mismatched cost rejected', async () => {
    const db = await createTestDb();
    const t = await saveTable(db);
    const id = await createCd(db, t);
    const run = (base: string) =>
      asUser(db, aal2, async (tx) =>
        (await tx.query<{ id: string }>('select correct_position($1, $2::jsonb, $3::jsonb, $4) as id', [id, base, '{}', 'x'])).rows[0].id,
      );
    await expect(run('{"amount":110000000,"cost":100000000}')).rejects.toThrow('cost must equal principal for savings and cd');
    const child = await run('{"amount":110000000}');
    const p = await asUser(db, aal2, async (tx) =>
      (await tx.query<{ remaining: string; cost: string }>('select remaining, cost from positions where id = $1', [child])).rows[0],
    );
    expect(toNum(p.remaining)).toBe(110_000_000);
    expect(toNum(p.cost)).toBe(110_000_000);
  });
});
