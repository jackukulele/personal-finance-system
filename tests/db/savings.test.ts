import { describe, expect, test } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { asUser, createTestDb } from './harness';
import { toNum } from '../../src/domain/money';

const U1 = '11111111-1111-1111-1111-111111111111';
const U2 = '22222222-2222-2222-2222-222222222222';
const aal2 = { sub: U1, aal: 'aal2' as const };

const base = { opened_on: '2026-01-01' };
const detail = (over: Record<string, unknown> = {}) => ({
  account_no: '123456789',
  has_paper_book: true,
  term_months: 6,
  maturity_on: '2026-07-01',
  annual_rate: 0.06,
  interest_mode: 'postpaid',
  ...over,
});
const sub = (over: Record<string, unknown> = {}) =>
  detail({ interest_mode: 'prepaid_subbook', prepaid_interest: 1, ...over });

async function create(
  db: PGlite,
  principal: number,
  d: Record<string, unknown>,
  sources: unknown = null,
  user: { sub: string; aal: 'aal2' } = aal2,
) {
  return asUser(db, user, async (tx) => {
    const r = await tx.query<{ id: string }>(
      'select create_savings($1::jsonb, $2::jsonb, $3::jsonb) as id',
      [
        JSON.stringify({ ...base, principal }),
        JSON.stringify(d),
        sources === null ? null : JSON.stringify(sources),
      ],
    );
    return r.rows[0].id;
  });
}

const txns = (db: PGlite, id: string) =>
  asUser(db, aal2, (tx) =>
    tx.query<{ kind: string; cash: string; quantity: string; is_internal: boolean }>(
      'select kind, cash, quantity, is_internal from transactions where position_id = $1 order by kind',
      [id],
    ),
  );

describe('savings', () => {
  test('create_savings creates TK code, remaining = principal, buy txn cash = -principal', async () => {
    const db = await createTestDb();
    const id = await create(db, 100_000_000, detail());
    const p = await asUser(db, aal2, (tx) =>
      tx.query<{ code: string; amount: string; remaining: string; cost: string; asset_type: string }>(
        'select code, amount, remaining, cost, asset_type from positions where id = $1',
        [id],
      ),
    );
    expect(p.rows[0].code).toBe('TK-0001');
    expect(p.rows[0].asset_type).toBe('savings');
    expect(toNum(p.rows[0].amount)).toBe(100_000_000);
    expect(toNum(p.rows[0].remaining)).toBe(100_000_000);
    expect(toNum(p.rows[0].cost)).toBe(100_000_000);
    const t = await txns(db, id);
    expect(t.rows).toHaveLength(1);
    expect(t.rows[0].kind).toBe('buy');
    expect(toNum(t.rows[0].cash)).toBe(-100_000_000);
    expect(t.rows[0].is_internal).toBe(false);
    const d = await asUser(db, aal2, (tx) =>
      tx.query<{ owner_id: string }>('select owner_id from savings_details where position_id = $1', [id]),
    );
    expect(d.rows[0].owner_id).toBe(U1);
  });

  test('prepaid savings records interest_prepaid txn with +prepaid_interest', async () => {
    const db = await createTestDb();
    const id = await create(
      db,
      100_000_000,
      detail({ interest_mode: 'prepaid_spent', prepaid_interest: 3_000_000 }),
    );
    const t = await txns(db, id);
    expect(t.rows.map((r) => r.kind)).toEqual(['buy', 'interest_prepaid']);
    expect(toNum(t.rows[1].cash)).toBe(3_000_000);
  });

  test('prepaid requires prepaid_interest, postpaid forbids it, maturity after open', async () => {
    const db = await createTestDb();
    await expect(create(db, 1000, detail({ interest_mode: 'prepaid_spent' }))).rejects.toThrow();
    await expect(create(db, 1000, detail({ prepaid_interest: 5 }))).rejects.toThrow();
    await expect(create(db, 1000, detail({ maturity_on: '2026-01-01' }))).rejects.toThrow();
  });

  test('subbook with sources summing to principal links contributions', async () => {
    const db = await createTestDb();
    const a = await create(db, 60_000_000, sub());
    const b = await create(db, 40_000_000, sub());
    const sb = await create(db, 100_000_000, detail(), [
      { source_id: a, amount: 60_000_000 },
      { source_id: b, amount: 40_000_000 },
    ]);
    const c = await asUser(db, aal2, (tx) =>
      tx.query<{ source_id: string; amount: string; owner_id: string }>(
        'select source_id, amount, owner_id from subbook_contributions where subbook_id = $1 order by amount',
        [sb],
      ),
    );
    expect(c.rows.map((r) => [r.source_id, toNum(r.amount)])).toEqual([
      [b, 40_000_000],
      [a, 60_000_000],
    ]);
    expect(c.rows[0].owner_id).toBe(U1);
    const t = await txns(db, sb);
    expect(t.rows[0].is_internal).toBe(true);
  });

  test('subbook with wrong sum raises "subbook contributions must equal principal"', async () => {
    const db = await createTestDb();
    const a = await create(db, 60_000_000, sub());
    await expect(
      create(db, 100_000_000, detail(), [{ source_id: a, amount: 50_000_000 }]),
    ).rejects.toThrow('subbook contributions must equal principal');
  });

  test('subbook source that is not prepaid_subbook is rejected', async () => {
    const db = await createTestDb();
    const a = await create(db, 100_000_000, detail());
    await expect(
      create(db, 100_000_000, detail(), [{ source_id: a, amount: 100_000_000 }]),
    ).rejects.toThrow('subbook source must be an open prepaid_subbook savings');
  });

  test('subbook source owned by another user is rejected', async () => {
    const db = await createTestDb();
    const a = await create(db, 100, sub(), null, { sub: U2, aal: 'aal2' });
    await expect(create(db, 100, detail(), [{ source_id: a, amount: 100 }])).rejects.toThrow(
      'subbook source must be an open prepaid_subbook savings',
    );
  });
});
