import { describe, expect, test } from 'vitest';
import { asAnon, asUser, createTestDb } from './harness';

const U1 = '11111111-1111-1111-1111-111111111111';
const aal2 = { sub: U1, aal: 'aal2' as const };
const aal1 = { sub: U1, aal: 'aal1' as const };

const insertSql =
  'insert into bank_accounts (nickname, bank_bin, holder_name, account_no, note) values ($1, $2, $3, $4, $5) returning id';

describe('bank_accounts', () => {
  test('owner at aal2 can insert and select own rows', async () => {
    const db = await createTestDb();
    await asUser(db, aal2, (tx) =>
      tx.query(insertSql, ['Lương', '970407', 'NGUYEN VAN A', '19031234567890', 'tk chính']),
    );
    const rows = await asUser(db, aal2, (tx) =>
      tx.query<{ owner_id: string; nickname: string; bank_bin: string }>(
        'select owner_id, nickname, bank_bin from bank_accounts',
      ),
    );
    expect(rows.rows).toEqual([{ owner_id: U1, nickname: 'Lương', bank_bin: '970407' }]);
  });

  test('aal1 session sees nothing and cannot insert', async () => {
    const db = await createTestDb();
    await asUser(db, aal2, (tx) =>
      tx.query(insertSql, ['Lương', '970407', 'NGUYEN VAN A', '19031234567890', null]),
    );
    const seen = await asUser(db, aal1, (tx) => tx.query('select * from bank_accounts'));
    expect(seen.rows).toHaveLength(0);
    await expect(
      asUser(db, aal1, (tx) =>
        tx.query(insertSql, ['X', '970407', 'A', '123', null]),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  test('anon is denied select and insert', async () => {
    const db = await createTestDb();
    await expect(asAnon(db, (tx) => tx.query('select * from bank_accounts'))).rejects.toThrow(
      /permission denied/,
    );
    await expect(
      asAnon(db, (tx) => tx.query(insertSql, ['X', '970407', 'A', '123', null])),
    ).rejects.toThrow(/permission denied/);
  });
});
