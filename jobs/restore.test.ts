import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { TABLES } from './lib/supabaseAdmin';
import { chunk, orderSelfRef, parseBackup, remapOwner, restore, RESTORE_ORDER, supabaseRestoreDb, type ConflictMode, type RestoreDb } from './restore';

function fakeDb(counts: Record<string, number> = {}) {
  const calls: { table: string; n: number; ids: unknown[]; conflict: ConflictMode | null }[] = [];
  const db: RestoreDb = {
    countRows: async (t) => counts[t] ?? 0,
    insertBatch: async (table, rows, conflict) =>
      void calls.push({ table, n: rows.length, ids: rows.map((r) => r.id), conflict }),
  };
  return { db, calls };
}

describe('restore order', () => {
  it('covers every table once, parents before children', () => {
    expect(RESTORE_ORDER).toEqual(TABLES.map((t) => t.name));
    const idx = (t: string) => RESTORE_ORDER.indexOf(t);
    const fks: [string, string][] = [
      ['positions', 'catalog_items'], ['transactions', 'positions'], ['savings_details', 'positions'],
      ['subbook_contributions', 'positions'], ['rate_table_rows', 'rate_tables'], ['cd_details', 'rate_tables'],
      ['cd_details', 'positions'], ['metal_details', 'positions'], ['fund_details', 'fund_sub_accounts'],
      ['fund_details', 'positions'], ['lot_consumptions', 'transactions'], ['lot_consumptions', 'positions'],
      ['planned_cashflows', 'catalog_items'], ['fund_sub_accounts', 'catalog_items'],
    ];
    for (const [child, parent] of fks) expect(idx(parent), `${parent} < ${child}`).toBeLessThan(idx(child));
  });
});

describe('chunk', () => {
  it('splits into batches', () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(chunk([], 2)).toEqual([]);
    expect(() => chunk([1], 0)).toThrow();
  });
});

describe('orderSelfRef', () => {
  it('puts parents first regardless of input order', () => {
    const rows = [{ id: 'c', p: 'b' }, { id: 'b', p: 'a' }, { id: 'a', p: null }, { id: 'x', p: 'missing' }];
    const ids = orderSelfRef(rows, 'p').map((r) => r.id);
    expect(ids.indexOf('a')).toBeLessThan(ids.indexOf('b'));
    expect(ids.indexOf('b')).toBeLessThan(ids.indexOf('c'));
    expect(ids).toHaveLength(4);
  });
  it('rejects cycles', () => {
    expect(() => orderSelfRef([{ id: 'a', p: 'b' }, { id: 'b', p: 'a' }], 'p')).toThrow();
  });
});

describe('remapOwner / parseBackup', () => {
  it('rewrites owner_id only where present', () => {
    expect(remapOwner([{ id: 1, owner_id: 'old' }, { position_id: 2 }], 'new')).toEqual([
      { id: 1, owner_id: 'new' }, { position_id: 2 },
    ]);
  });
  it('parses a gz backup, reports unknown tables, rejects garbage', () => {
    const bytes = gzipSync(JSON.stringify({ generated_at: 'x', tables: { positions: [{ id: 1 }], mystery: [] } }));
    const r = parseBackup(bytes);
    expect(r.snapshot).toEqual({ positions: [{ id: 1 }] });
    expect(r.unknown).toEqual(['mystery']);
    expect(() => parseBackup(Buffer.from('not gzip'))).toThrow();
    expect(() => parseBackup(gzipSync('{}'))).toThrow();
  });
});

describe('restore', () => {
  const snapshot = {
    transactions: [{ id: 't1', owner_id: 'old', related_txn_id: 't0' }, { id: 't0', owner_id: 'old', related_txn_id: null }],
    catalog_items: [{ id: 'c', owner_id: 'old' }, { id: 'd', owner_id: 'old' }, { id: 'e', owner_id: 'old' }],
  };
  it('refuses a DB that already has data in any table unless forced', async () => {
    for (const t of ['positions', 'bank_accounts', 'prices', 'planned_cashflows', 'catalog_items']) {
      const { db, calls } = fakeDb({ [t]: 3 });
      await expect(restore({ db, snapshot, ownerId: 'new', log: () => {} })).rejects.toThrow(new RegExp(t));
      expect(calls).toHaveLength(0);
    }
  });
  it('ignores job_runs / login_events rows already written by the heartbeat', async () => {
    const { db } = fakeDb({ job_runs: 5, login_events: 2 });
    await expect(restore({ db, snapshot, ownerId: 'new', log: () => {} })).resolves.toEqual({ tables: 2, rows: 5 });
  });
  it('force mode skips existing rows (ignoreDuplicates) and never overwrites', async () => {
    const { db, calls } = fakeDb({ positions: 3, bank_accounts: 1 });
    await expect(restore({ db, snapshot, ownerId: 'new', force: true, log: () => {} })).resolves.toEqual({ tables: 2, rows: 5 });
    expect(calls.map((c) => c.conflict)).toEqual([
      { onConflict: 'id', ignoreDuplicates: true },
      { onConflict: 'id', ignoreDuplicates: true },
    ]);
  });
  it('batches in FK order with parents first, plain insert on a fresh DB, logs counts only', async () => {
    const { db, calls } = fakeDb();
    const logs: string[] = [];
    await restore({ db, snapshot, ownerId: 'new', batchSize: 2, log: (m) => logs.push(m) });
    expect(calls.map((c) => [c.table, c.n])).toEqual([['catalog_items', 2], ['catalog_items', 1], ['transactions', 2]]);
    expect(calls[2]!.ids).toEqual(['t0', 't1']);
    expect(calls.every((c) => c.conflict === null)).toBe(true);
    expect(logs.join(' ')).not.toMatch(/old|new|t0/);
  });
});

describe('supabaseRestoreDb', () => {
  it('counts with select("*") so tables without an id column work, and keeps the error message', async () => {
    const selects: { table: string; cols: string }[] = [];
    const client = {
      from: (table: string) => ({
        select: async (cols: string) => {
          selects.push({ table, cols });
          if (cols !== '*') return { count: null, error: { message: 'column "id" does not exist' } };
          return table === 'bad' ? { count: null, error: { message: 'boom' } } : { count: 3, error: null };
        },
        insert: async () => ({ error: null }),
        upsert: async () => ({ error: null }),
      }),
    };
    const db = supabaseRestoreDb(client);
    expect(await db.countRows('savings_details')).toBe(3);
    expect(selects).toEqual([{ table: 'savings_details', cols: '*' }]);
    await expect(db.countRows('bad')).rejects.toThrow('Đếm bảng bad lỗi: boom');
  });
});
