import { describe, expect, test } from 'vitest';
import { CURRENT_TAB, currentValuesTab, mirrorSheet, tableToSheetValues } from './mirrorSheet';
import type { SheetValues, SheetsApi } from './lib/google';
import { TABLES, type Snapshot } from './lib/supabaseAdmin';

describe('tableToSheetValues', () => {
  test('header first, then rows', () => {
    expect(tableToSheetValues([{ a: 1, b: 'x' }])).toEqual([['a', 'b'], [1, 'x']]);
  });

  test('empty table gives no rows; missing/null cells are blank; objects and booleans are text', () => {
    expect(tableToSheetValues([])).toEqual([]);
    expect(tableToSheetValues([{ a: 1 }, { a: null, b: true, c: { k: 1 } }])).toEqual([
      ['a', 'b', 'c'],
      [1, '', ''],
      ['', 'TRUE', '{"k":1}'],
    ]);
  });

  test('truncates cells beyond the 50000-character Sheets limit', () => {
    const v = tableToSheetValues([{ a: 'x'.repeat(60_000) }]);
    expect((v[1]![0] as string).length).toBe(50_000);
  });
});

const snapshot = (): Snapshot => ({
  catalog_items: [
    { id: 'c1', kind: 'person', name: 'An' },
    { id: 'c2', kind: 'purpose', name: 'Hưu trí' },
  ],
  positions: [
    {
      id: 'p1', code: 'KL-0001', asset_type: 'metal', status: 'open', parent_id: null, opened_on: '2026-01-01',
      closed_on: null, close_reason: null, legal_owner_id: 'c1', real_owner_id: 'c1', manager_id: null,
      purpose_id: 'c2', platform_id: null, platform_txn_ref: null, note: null, amount: 2, remaining: 2, cost: 1000,
    },
    {
      id: 'p2', code: 'KL-0002', asset_type: 'metal', status: 'closed', parent_id: null, opened_on: '2026-01-01',
      closed_on: '2026-02-01', close_reason: 'sold', legal_owner_id: 'c1', real_owner_id: 'c1', manager_id: null,
      purpose_id: null, platform_id: null, platform_txn_ref: null, note: null, amount: 1, remaining: 0, cost: 0,
    },
  ],
  metal_details: [
    { position_id: 'p1', metal: 'gold', unit: 'luong', price_key: 'SJC', product: null, guarantor_id: null },
  ],
  prices: [{ id: 'x', price_key: 'SJC', on_date: '2026-03-01', unit: 'luong', buy_price: 80_000_000, source: 'manual' }],
});

describe('currentValuesTab', () => {
  test('one row per open position with value, price date and stale flag', () => {
    const v = currentValuesTab(snapshot(), '2026-03-02');
    expect(v[0]).toEqual(['Mã', 'Loại', 'Chủ sở hữu', 'Mục đích', 'Giá trị', 'Ngày giá', 'Giá cũ?']);
    expect(v).toHaveLength(2);
    expect(v[1]).toEqual(['KL-0001', 'Vàng / Bạc', 'An', 'Hưu trí', 160_000_000, '2026-03-01', '']);
  });

  test('flags a stale price', () => {
    const v = currentValuesTab(snapshot(), '2026-03-20');
    expect(v[1]![6]).toBe('Có');
  });

  test('leaves out positions that use a catalog item marked as test', () => {
    const snap = snapshot();
    snap.catalog_items = snap.catalog_items!.map((c) => (c.id === 'c2' ? { ...c, is_test: true } : c));
    expect(currentValuesTab(snap, '2026-03-02')).toHaveLength(1);
  });
});

describe('mirrorSheet', () => {
  function fakeSheets() {
    const written = new Map<string, SheetValues>();
    const created: { title: string; tabs: string[] }[] = [];
    const sheets: SheetsApi = {
      async createSpreadsheet(title, tabs) {
        created.push({ title, tabs });
        return 'sheet-new';
      },
      async writeTab(_id, tab, values) {
        written.set(tab, values);
      },
    };
    return { sheets, written, created };
  }

  test('writes one tab per table plus the current-values tab', async () => {
    const { sheets, written, created } = fakeSheets();
    const r = await mirrorSheet({ snapshot: snapshot(), sheets, sheetId: 'S', now: new Date('2026-03-02T05:00:00Z') });
    expect(created).toEqual([]);
    expect(r.sheetId).toBe('S');
    expect([...written.keys()].sort()).toEqual([...TABLES.map((t) => t.name), CURRENT_TAB].sort());
    expect(written.get('positions')![0]).toContain('code');
    expect(written.get(CURRENT_TAB)![1]![0]).toBe('KL-0001');
  });

  test('creates the spreadsheet when no id is configured', async () => {
    const { sheets, created } = fakeSheets();
    const r = await mirrorSheet({ snapshot: snapshot(), sheets, sheetId: '', now: new Date('2026-03-02T05:00:00Z') });
    expect(r.sheetId).toBe('sheet-new');
    expect(r.created).toBe(true);
    expect(created[0]!.tabs).toContain(CURRENT_TAB);
  });

  test('reports a new spreadsheet id via onCreated before writing tabs (so a later failure does not lose it)', async () => {
    const { sheets } = fakeSheets();
    const seen: string[] = [];
    sheets.writeTab = async () => {
      throw new Error('boom');
    };
    await expect(
      mirrorSheet({ snapshot: snapshot(), sheets, sheetId: '', onCreated: (id) => void seen.push(id) }),
    ).rejects.toThrow('boom');
    expect(seen).toEqual(['sheet-new']);
  });
});
