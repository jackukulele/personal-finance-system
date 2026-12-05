import { describe, expect, test } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { asAnon, asService, asUser, createTestDb } from './harness';

const U1 = '11111111-1111-1111-1111-111111111111';
const U2 = '22222222-2222-2222-2222-222222222222';
const aal2 = { sub: U1, aal: 'aal2' as const };
const aal1 = { sub: U1, aal: 'aal1' as const };

const base = JSON.stringify({ opened_on: '2026-01-15', note: 'n' });

async function seed(db: PGlite, type = 'savings') {
  return asUser(db, aal2, (tx) =>
    tx.query<{ id: string; code: string }>(
      'select id, code from _insert_position($1, $2::jsonb, 1000000, 1000000)',
      [type, base],
    ),
  );
}

describe('core schema', () => {
  test('aal1 session sees no rows and cannot insert', async () => {
    const db = await createTestDb();
    await seed(db);
    const seen = await asUser(db, aal1, (tx) => tx.query('select * from positions'));
    expect(seen.rows).toHaveLength(0);
    await expect(
      asUser(db, aal1, (tx) =>
        tx.query("insert into catalog_items(kind, name) values ('person', 'A')"),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  test('anon sees nothing and cannot insert', async () => {
    const db = await createTestDb();
    await seed(db);
    await expect(asAnon(db, (tx) => tx.query('select * from positions'))).rejects.toThrow(
      /permission denied/,
    );
    await expect(
      asAnon(db, (tx) => tx.query("insert into catalog_items(kind, name) values ('person', 'A')")),
    ).rejects.toThrow(/permission denied/);
  });

  test('aal2 owner sees own rows, other user sees none', async () => {
    const db = await createTestDb();
    await seed(db);
    const mine = await asUser(db, aal2, (tx) => tx.query('select * from positions'));
    expect(mine.rows).toHaveLength(1);
    const other = await asUser(db, { sub: U2, aal: 'aal2' }, (tx) =>
      tx.query('select * from positions'),
    );
    expect(other.rows).toHaveLength(0);
  });

  test('cannot insert a row owned by someone else', async () => {
    const db = await createTestDb();
    await expect(
      asUser(db, aal2, (tx) =>
        tx.query("insert into catalog_items(owner_id, kind, name) values ($1, 'person', 'A')", [U2]),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  test('_insert_position sets owner, remaining, status', async () => {
    const db = await createTestDb();
    await seed(db);
    const r = await asUser(db, aal2, (tx) =>
      tx.query<{ owner_id: string; remaining: string; status: string; amount: string }>(
        'select owner_id, remaining, status, amount from positions',
      ),
    );
    expect(r.rows[0]).toMatchObject({ owner_id: U1, status: 'open' });
    expect(Number(r.rows[0].remaining)).toBe(1000000);
    expect(Number(r.rows[0].amount)).toBe(1000000);
  });

  test('updating or deleting a transaction raises', async () => {
    const db = await createTestDb();
    const p = await seed(db);
    await asUser(db, aal2, (tx) =>
      tx.query(
        "insert into transactions(position_id, kind, occurred_on, quantity, cash) values ($1, 'buy', '2026-01-15', 1000000, -1000000)",
        [p.rows[0].id],
      ),
    );
    await expect(
      asUser(db, aal2, (tx) => tx.query("update transactions set note = 'x'")),
    ).rejects.toThrow('transactions are append-only');
    await expect(asUser(db, aal2, (tx) => tx.query('delete from transactions'))).rejects.toThrow(
      'transactions are append-only',
    );
    await expect(asService(db, (tx) => tx.query('delete from transactions'))).rejects.toThrow(
      'transactions are append-only',
    );
  });

  test('codes increment per asset type', async () => {
    const db = await createTestDb();
    const a = await seed(db, 'savings');
    const b = await seed(db, 'savings');
    const c = await seed(db, 'cd');
    const d = await seed(db, 'metal');
    const e = await seed(db, 'fund_lot');
    expect([a, b, c, d, e].map((x) => x.rows[0].code)).toEqual([
      'TK-0001',
      'TK-0002',
      'CD-0001',
      'KL-0001',
      'CQ-0001',
    ]);
  });
});
