import { describe, expect, test } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { asUser, createTestDb, type TestUser } from './harness';
import { toNum } from '../../src/domain/money';
import { expandMonthly } from '../../src/domain/recurrence';

const U1 = '11111111-1111-1111-1111-111111111111';
const U2 = '22222222-2222-2222-2222-222222222222';
const aal2 = { sub: U1, aal: 'aal2' as const };

async function q<T extends object = Record<string, unknown>>(
  db: PGlite,
  sql: string,
  params: unknown[] = [],
  user: TestUser = aal2,
) {
  return asUser(db, user, async (tx) => (await tx.query<T>(sql, params)).rows);
}

async function catalog(db: PGlite, kind: string, name: string) {
  const r = await q<{ id: string }>(
    db,
    'insert into catalog_items (kind, name) values ($1, $2) returning id',
    [kind, name],
  );
  return r[0].id;
}

function payload(extra: Record<string, unknown> = {}) {
  return { direction: 'in', due_on: '2026-03-05', amount: 5_000_000, ...extra };
}

async function create(
  db: PGlite,
  p: Record<string, unknown>,
  monthlyCount?: number,
  user: TestUser = aal2,
): Promise<string[]> {
  const rows =
    monthlyCount === undefined
      ? await q<{ ids: string[] }>(db, 'select create_planned_cashflow($1::jsonb) as ids', [
          JSON.stringify(p),
        ], user)
      : await q<{ ids: string[] }>(
          db,
          'select create_planned_cashflow($1::jsonb, $2::int) as ids',
          [JSON.stringify(p), monthlyCount],
          user,
        );
  return rows[0].ids;
}

async function complete(db: PGlite, id: string, on: string, amount: number) {
  return q(db, 'select complete_planned_cashflow($1::uuid, $2::date, $3::numeric)', [
    id,
    on,
    amount,
  ]);
}

type Row = {
  id: string;
  owner_id: string;
  direction: string;
  due_on: string;
  amount: string;
  status: string;
  series_id: string | null;
  payer_id: string | null;
  receiver_id: string | null;
  executor_id: string | null;
  purpose_id: string | null;
  actual_on: string | null;
  actual_amount: string | null;
  note: string | null;
};

async function rowsById(db: PGlite, ids: string[]): Promise<Row[]> {
  return q<Row>(
    db,
    `select id, owner_id, direction, due_on::text, amount, status, series_id,
            payer_id, receiver_id, executor_id, purpose_id,
            actual_on::text, actual_amount, note
       from planned_cashflows where id = any($1::uuid[]) order by due_on`,
    [ids],
  );
}

describe('planned cashflows', () => {
  test('creates a single incoming cashflow without series', async () => {
    const db = await createTestDb();
    const payer = await catalog(db, 'person', 'Tenant');
    const receiver = await catalog(db, 'person', 'Me');
    const purpose = await catalog(db, 'purpose', 'Rent');

    const ids = await create(
      db,
      payload({ payer_id: payer, receiver_id: receiver, purpose_id: purpose, note: 'tien thue' }),
    );
    expect(ids).toHaveLength(1);

    const [r] = await rowsById(db, ids);
    expect(r).toMatchObject({
      owner_id: U1,
      direction: 'in',
      due_on: '2026-03-05',
      status: 'pending',
      series_id: null,
      payer_id: payer,
      receiver_id: receiver,
      executor_id: null,
      purpose_id: purpose,
      note: 'tien thue',
    });
    expect(toNum(r.amount)).toBe(5_000_000);
  });

  test('creates an outgoing cashflow with an executor', async () => {
    const db = await createTestDb();
    const executor = await catalog(db, 'person', 'Cashier');

    const ids = await create(db, payload({ direction: 'out', executor_id: executor }));
    const [r] = await rowsById(db, ids);
    expect(r).toMatchObject({ direction: 'out', executor_id: executor, payer_id: null });
  });

  test('monthly_count 3 from 2026-01-31 clamps month ends and matches expandMonthly', async () => {
    const db = await createTestDb();
    const payer = await catalog(db, 'person', 'Borrower');
    const receiver = await catalog(db, 'person', 'Me');

    const ids = await create(
      db,
      payload({ due_on: '2026-01-31', payer_id: payer, receiver_id: receiver }),
      3,
    );
    expect(ids).toHaveLength(3);

    const rows = await rowsById(db, ids);
    expect(rows.map((r) => r.due_on)).toEqual(['2026-01-31', '2026-02-28', '2026-03-31']);
    expect(rows.map((r) => r.due_on)).toEqual(expandMonthly('2026-01-31', 3));
    expect(rows[0].series_id).not.toBeNull();
    expect(new Set(rows.map((r) => r.series_id)).size).toBe(1);
  });

  test('monthly_count 12 creates 12 rows sharing one series_id', async () => {
    const db = await createTestDb();
    const payer = await catalog(db, 'person', 'Borrower');
    const receiver = await catalog(db, 'person', 'Me');

    const ids = await create(
      db,
      payload({ due_on: '2026-01-15', payer_id: payer, receiver_id: receiver }),
      12,
    );
    expect(ids).toHaveLength(12);
    const rows = await rowsById(db, ids);
    expect(rows).toHaveLength(12);
    expect(new Set(rows.map((r) => r.series_id)).size).toBe(1);
    expect(rows[11].due_on).toBe('2026-12-15');
    expect(rows.every((r) => r.status === 'pending')).toBe(true);
  });

  test('validates direction, amount, parties, executor and monthly_count', async () => {
    const db = await createTestDb();
    const person = await catalog(db, 'person', 'Someone');

    await expect(
      create(db, payload({ direction: 'sideways', payer_id: person, receiver_id: person })),
    ).rejects.toThrow();
    await expect(
      create(db, payload({ amount: 1000.5, payer_id: person, receiver_id: person })),
    ).rejects.toThrow('amount must be a whole number of VND');
    await expect(
      create(db, payload({ amount: 0, payer_id: person, receiver_id: person })),
    ).rejects.toThrow('amount must be positive');
    await expect(create(db, payload({ receiver_id: person }))).rejects.toThrow(
      'incoming cashflow requires payer and receiver',
    );
    await expect(create(db, payload({ direction: 'out' }))).rejects.toThrow(
      'outgoing cashflow requires executor',
    );
    await expect(create(db, payload({ payer_id: person, receiver_id: person }), 0)).rejects.toThrow();
    await expect(
      create(db, payload({ payer_id: person, receiver_id: person }), 121),
    ).rejects.toThrow();
  });

  test('complete sets status done with actual values', async () => {
    const db = await createTestDb();
    const person = await catalog(db, 'person', 'Someone');
    const [id] = await create(db, payload({ payer_id: person, receiver_id: person }));

    await complete(db, id, '2026-03-07', 4_800_000);
    const [r] = await rowsById(db, [id]);
    expect(r).toMatchObject({ status: 'done', actual_on: '2026-03-07' });
    expect(toNum(r.actual_amount)).toBe(4_800_000);
  });

  test('complete only works from pending and requires whole non-negative amount', async () => {
    const db = await createTestDb();
    const person = await catalog(db, 'person', 'Someone');
    const [id] = await create(db, payload({ payer_id: person, receiver_id: person }));

    await expect(complete(db, id, '2026-03-07', -1)).rejects.toThrow();
    await expect(complete(db, id, '2026-03-07', 10.5)).rejects.toThrow(
      'actual_amount must be a whole number of VND',
    );

    await complete(db, id, '2026-03-07', 5_000_000);
    await expect(complete(db, id, '2026-03-08', 5_000_000)).rejects.toThrow(
      'cashflow is not pending',
    );
  });

  test('cancel sets status cancelled and blocks later completion', async () => {
    const db = await createTestDb();
    const person = await catalog(db, 'person', 'Someone');
    const [id] = await create(db, payload({ payer_id: person, receiver_id: person }));

    await q(db, 'select cancel_planned_cashflow($1::uuid)', [id]);
    const [r] = await rowsById(db, [id]);
    expect(r.status).toBe('cancelled');

    await expect(complete(db, id, '2026-03-07', 1)).rejects.toThrow('cashflow is not pending');
    await expect(q(db, 'select cancel_planned_cashflow($1::uuid)', [id])).rejects.toThrow(
      'cashflow is not pending',
    );
  });

  test('RLS: requires aal2 to create and hides rows from other owners', async () => {
    const db = await createTestDb();
    const person = await catalog(db, 'person', 'Someone');
    const [id] = await create(db, payload({ payer_id: person, receiver_id: person }));

    await expect(
      create(db, payload({ payer_id: person, receiver_id: person }), undefined, {
        sub: U1,
        aal: 'aal1',
      }),
    ).rejects.toThrow();

    const other = await q(db, 'select id from planned_cashflows where id = $1', [id], {
      sub: U2,
      aal: 'aal2',
    });
    expect(other).toHaveLength(0);
  });
});
