import { describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { orderOps, parseImport, TEMPLATE_COLUMNS, type CatalogIndex, type ImportOp } from './csvImport';
import { readCsv } from './import/reader';

const named = (...n: string[]) => n.map((name, i) => ({ id: `id-${name}-${i}`, name }));
const CAT: CatalogIndex = {
  person: named('Nguyễn Văn A', 'Trần B'),
  purpose: named('Hưu trí'),
  platform: named('Techcombank'),
  institution: named('Vietcombank', 'SJC', 'VCBF'),
  rateTable: named('Bảng lãi mẫu'),
  subAccount: named('Tài khoản chính'),
};
const EMPTY: CatalogIndex = { person: [], purpose: [], platform: [], institution: [], rateTable: [], subAccount: [] };

const SAV_HEAD = 'import_key,opened_on,term_months,maturity_on,annual_rate_pct,principal,interest_mode';
const sav = (...rows: string[]) => [SAV_HEAD, ...rows].join('\n');
const PAR_HEAD = SAV_HEAD + ',parent_import_key';

describe('parseImport savings', () => {
  test('parses VN number formats: "100.000.000" and annual_rate_pct "6,5" → 0.065', () => {
    const r = parseImport('savings', sav('a,15/03/2016,12,15/03/2017,"6,5","100.000.000",postpaid'), CAT);
    expect(r.errors).toEqual([]);
    expect(r.ops).toHaveLength(1);
    const p = r.ops[0].payload as { base: Record<string, unknown>; detail: Record<string, unknown> };
    expect(r.ops[0]).toMatchObject({ line: 2, date: '2016-03-15', kind: 'create_savings' });
    expect(p.base).toMatchObject({ principal: 100000000, opened_on: '2016-03-15' });
    expect(p.detail).toMatchObject({ annual_rate: 0.065, term_months: 12, maturity_on: '2017-03-15', interest_mode: 'postpaid' });
  });

  test('accepts ISO dates and strips a BOM', () => {
    const r = parseImport('savings', '﻿' + sav('a,2016-03-15,12,2017-03-15,5,1000000,postpaid'), CAT);
    expect(r.errors).toEqual([]);
    expect(r.ops[0].date).toBe('2016-03-15');
  });

  test('reports unknown purpose name with line number', () => {
    const csv = [
      SAV_HEAD + ',purpose',
      'a,15/03/2016,12,15/03/2017,5,1000000,postpaid,Mua nhà',
      'b,15/03/2016,12,15/03/2017,5,1000000,postpaid,mua NHÀ',
      'c,15/03/2016,12,15/03/2017,5,1000000,postpaid,hưu TRI',
    ].join('\n');
    const r = parseImport('savings', csv, CAT);
    expect(r.errors).toEqual([]);
    expect(r.unknownNames).toEqual([{ kind: 'purpose', name: 'Mua nhà' }]);
    expect((r.ops[2].payload as { base: { purpose_id: string } }).base.purpose_id).toBe(CAT.purpose[0].id);
  });

  test('row with closed_on and proceeds yields create then sell ops', () => {
    const csv = [
      SAV_HEAD + ',closed_on,proceeds',
      'a,15/03/2016,12,15/03/2017,5,"1.000.000",postpaid,15/03/2017,"1.050.000"',
    ].join('\n');
    const r = parseImport('savings', csv, CAT);
    expect(r.errors).toEqual([]);
    expect(r.ops.map((o) => o.kind)).toEqual(['create_savings', 'sell']);
    expect(r.ops[1]).toMatchObject({ line: 2, date: '2017-03-15', payload: { importKey: 'a', quantity: 1000000, proceeds: 1050000 } });
  });

  test('missing required column produces a single header error', () => {
    const r = parseImport('savings', 'import_key,opened_on\na,15/03/2016', CAT);
    expect(r.ops).toEqual([]);
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0].line).toBe(1);
    expect(r.errors[0].message).toContain('term_months');
  });

  test('invalid date gives a line error', () => {
    const r = parseImport(
      'savings',
      sav('a,31/02/2016,12,15/03/2017,5,1000000,postpaid', 'b,15/03/2016,12,2017-13-01,5,1000000,postpaid'),
      CAT,
    );
    expect(r.ops).toEqual([]);
    expect(r.errors.map((e) => e.line)).toEqual([2, 3]);
  });

  test('bad numbers give line errors; blank lines keep real line numbers', () => {
    const r = parseImport('savings', sav('', 'a,15/03/2016,12,15/03/2017,5,abc,postpaid'), CAT);
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0].line).toBe(3);
  });

  test('parent_import_key pointing to a later row or unknown key is an error', () => {
    const csv = [
      PAR_HEAD,
      'child,15/03/2017,12,15/03/2018,5,1000000,postpaid,parent',
      'parent,15/03/2016,12,15/03/2017,5,1000000,postpaid,',
      'orphan,15/03/2016,12,15/03/2017,5,1000000,postpaid,nope',
    ].join('\n');
    const r = parseImport('savings', csv, CAT);
    expect(r.errors.map((e) => e.line)).toEqual([2, 4]);
  });

  test('parent_import_key to an earlier row yields a set_parent op after both exist', () => {
    const csv = [
      PAR_HEAD,
      'parent,15/03/2016,12,15/03/2017,5,1000000,postpaid,',
      'child,15/03/2017,12,15/03/2018,5,1000000,postpaid,parent',
    ].join('\n');
    const r = parseImport('savings', csv, CAT);
    expect(r.errors).toEqual([]);
    expect(r.ops.at(-1)).toMatchObject({ kind: 'set_parent', line: 3, payload: { childKey: 'child', parentKey: 'parent' } });
  });

  test('duplicate import_key is an error', () => {
    const r = parseImport('savings', sav('a,15/03/2016,12,15/03/2017,5,1,postpaid', 'a,15/03/2016,12,15/03/2017,5,1,postpaid'), CAT);
    expect(r.errors.map((e) => e.line)).toEqual([3]);
  });
});

describe('parseImport cd / metal / fund_ops / prices', () => {
  test('unknown rate table is a line error, not an unknown name', () => {
    const csv = 'import_key,opened_on,maturity_on,principal,rate_table_name\na,01/01/2020,01/01/2021,1000000,Không có';
    const r = parseImport('cd', csv, CAT);
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0].line).toBe(2);
    expect(r.unknownNames).toEqual([]);
  });

  test('cd resolves rate table and issuer', () => {
    const csv = 'import_key,opened_on,maturity_on,principal,rate_table_name,issuer\na,01/01/2020,01/01/2021,1000000,bang lai mau,vietcombank';
    const r = parseImport('cd', csv, CAT);
    expect(r.errors).toEqual([]);
    expect(r.ops[0]).toMatchObject({
      kind: 'create_cd',
      payload: { detail: { rate_table_id: CAT.rateTable[0].id, issuer_id: CAT.institution[0].id } },
    });
  });

  test('metal create plus partial sell; quantity limited to 6 decimals', () => {
    const head = 'import_key,opened_on,metal,unit,quantity,total,price_key,sold_on,sold_quantity,proceeds';
    const ok = parseImport('metal', `${head}\na,01/01/2020,gold,luong,"2,5","150.000.000",SJC,01/02/2020,"1","70.000.000"`, CAT);
    expect(ok.errors).toEqual([]);
    expect(ok.ops.map((o) => o.kind)).toEqual(['create_metal', 'sell']);
    expect(ok.ops[0].payload).toMatchObject({ base: { quantity: 2.5, total: 150000000 }, detail: { metal: 'gold', unit: 'luong', price_key: 'SJC' } });
    expect(ok.ops[1].payload).toMatchObject({ quantity: 1, proceeds: 70000000 });
    const bad = parseImport('metal', `${head}\na,01/01/2020,gold,luong,"1,1234567",1000,SJC,,,`, CAT);
    expect(bad.errors).toHaveLength(1);
  });

  test('fund_ops: unknown sub-account is a line error; buy and sell map to ops', () => {
    const head = 'op,date,sub_account,fund_code,units,unit_price,total,proceeds,fee';
    const r = parseImport(
      'fund_ops',
      [
        head,
        'buy,01/01/2020,Tài khoản chính,VCBF-TBF,"100,5","10.000,1234","1.005.012",,',
        'sell,02/01/2020,tai khoan chinh,VCBF-TBF,"50",,,"600.000","1.000"',
        'buy,02/01/2020,Lạ,VCBF-TBF,1,1,1,,',
      ].join('\n'),
      CAT,
    );
    expect(r.errors.map((e) => e.line)).toEqual([4]);
    expect(r.ops.map((o) => o.kind)).toEqual(['fund_buy', 'fund_sell']);
    expect(r.ops[0].payload).toMatchObject({ units: 100.5, unitPrice: 10000.1234, total: 1005012 });
    expect(r.ops[1].payload).toMatchObject({ units: 50, proceeds: 600000, fee: 1000 });
    expect(parseImport('fund_ops', `${head}\nbuy,01/01/2020,Tài khoản chính,X,1,"1,23456",1,,`, CAT).errors).toHaveLength(1);
  });

  test('prices: metal whole VND, unit price up to 4 decimals', () => {
    const csv = [
      'price_key,date,unit,buy_price,sell_price',
      'SJC,01/01/2020,luong,"50.000.000","51.000.000"',
      'VCBF,01/01/2020,unit,"15.234,5678",',
      'SJC,01/01/2020,luong,"1,5",',
    ].join('\n');
    const r = parseImport('prices', csv, EMPTY);
    expect(r.errors.map((e) => e.line)).toEqual([4]);
    expect(r.ops[0]).toMatchObject({ kind: 'price', payload: { priceKey: 'SJC', unit: 'luong', buyPrice: 50000000, sellPrice: 51000000 } });
    expect(r.ops[1].payload).toMatchObject({ buyPrice: 15234.5678, sellPrice: null });
  });
});

describe('orderOps', () => {
  const op = (line: number, date: string, kind: string): ImportOp => ({ line, date, kind, payload: null });
  test('fund_ops are ordered by date so FIFO sees buys before sells', () => {
    const out = orderOps([op(2, '2020-02-01', 'fund_sell'), op(3, '2020-01-01', 'fund_buy'), op(4, '2020-02-01', 'fund_buy')]);
    expect(out.map((o) => o.line)).toEqual([3, 4, 2]);
  });
  test('same date keeps file order; sell after create of same row', () => {
    const out = orderOps([op(5, '2020-01-01', 'sell'), op(5, '2020-01-01', 'create_savings'), op(3, '2020-01-01', 'create_savings')]);
    expect(out.map((o) => `${o.line}${o.kind}`)).toEqual(['3create_savings', '5create_savings', '5sell']);
  });
});

describe('templates', () => {
  for (const t of Object.keys(TEMPLATE_COLUMNS) as (keyof typeof TEMPLATE_COLUMNS)[]) {
    test(`public/templates/${t}.csv has BOM, exact header and a valid example row`, () => {
      const text = readFileSync(`public/templates/${t}.csv`, 'utf8');
      expect(text.charCodeAt(0)).toBe(0xfeff);
      expect(text.slice(1).split(/\r?\n/)[0]).toBe(TEMPLATE_COLUMNS[t].join(','));
      const r = parseImport(t, text, CAT);
      expect(r.errors).toEqual([]);
      expect(r.ops.length).toBeGreaterThan(0);
    });
  }
});

describe('strict structure (fix round 1)', () => {
  const MHEAD = 'import_key,opened_on,metal,unit,quantity,total,price_key';
  test('field-count mismatch (unquoted VN decimal) is a line error and the row is not imported', () => {
    const r = parseImport('metal', `${MHEAD}\na,01/01/2020,gold,luong,2,5,150.000.000,SJC`, CAT);
    expect(r.ops).toEqual([]);
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0].line).toBe(2);
    expect(r.errors[0].message).toContain('8 ô');
  });

  test('unterminated quote is reported as line errors, no ops', () => {
    const r = parseImport('metal', `${MHEAD}\na,01/01/2020,gold,luong,"2,5,150000,SJC\nb,01/01/2020,gold,luong,1,100,SJC`, CAT);
    expect(r.ops).toEqual([]);
    expect(r.errors.length).toBeGreaterThan(0);
  });

  test('unrecognised header column is an error naming the column', () => {
    const r = parseImport('savings', SAV_HEAD + ',close_on,proceed\na,15/03/2016,12,15/03/2017,5,1000000,postpaid,,', CAT);
    expect(r.ops).toEqual([]);
    expect(r.errors.map((e) => e.message).join('|')).toContain('"close_on"');
    expect(r.errors.map((e) => e.message).join('|')).toContain('"proceed"');
    expect(r.errors.every((e) => e.line === 1)).toBe(true);
  });

  test('ambiguous diacritic-insensitive name is a line error; exact match wins', () => {
    const cat: CatalogIndex = { ...EMPTY, person: named('Hùng', 'Hưng') };
    const head = SAV_HEAD + ',legal_owner';
    const row = (o: string) => `a,15/03/2016,12,15/03/2017,5,1000000,postpaid,${o}`;
    const amb = parseImport('savings', `${head}\n${row('Hung')}`, cat);
    expect(amb.errors).toHaveLength(1);
    expect(amb.errors[0].message).toContain('khớp nhiều');
    expect(amb.unknownNames).toEqual([]);
    const exact = parseImport('savings', `${head}\n${row('hưng')}`, cat);
    expect(exact.errors).toEqual([]);
    expect((exact.ops[0].payload as { base: { legal_owner_id: string } }).base.legal_owner_id).toBe(cat.person[1].id);
    const uniq = parseImport('savings', `${head}\n${row('HUNG')}`, { ...EMPTY, person: named('Hùng') });
    expect(uniq.errors).toEqual([]);
  });
});

describe('final review: rate bounds and encoding', () => {
  const rate = (pct: string) => parseImport('savings', sav(`a,15/03/2016,12,15/03/2017,"${pct}",1000000,postpaid`), CAT);

  test('annual_rate_pct above 30 is rejected', () => {
    const r = rate('65');
    expect(r.ops).toEqual([]);
    expect(r.errors[0].message).toMatch(/annual_rate_pct.*30/);
    expect(rate('30').errors).toEqual([]);
  });

  test('fraction-style input (0,065) is rejected with a hint to enter percent', () => {
    const r = rate('0,065');
    expect(r.ops).toEqual([]);
    expect(r.errors[0].message).toMatch(/annual_rate_pct.*phần trăm/);
    expect(rate('0,5').errors).toEqual([]);
    expect(rate('6,5').errors).toEqual([]);
  });

  test('negative rate is still rejected', () => {
    expect(rate('-1').errors).toHaveLength(1);
  });

  test('text with U+FFFD (ANSI file decoded as UTF-8) is rejected as a whole', () => {
    const csv = sav('a,15/03/2016,12,15/03/2017,5,1000000,postpaid');
    const bad = SAV_HEAD + ',purpose\na,15/03/2016,12,15/03/2017,5,1000000,postpaid,Mua nh\uFFFD';
    expect(readCsv(csv).fileError).toBeUndefined();
    const read = readCsv(bad);
    expect(read.fileError?.line).toBe(2);
    expect(read.fileError?.message).toContain('CSV UTF-8');
    expect(read.rows).toEqual([]);
    const r = parseImport('savings', bad, CAT);
    expect(r.ops).toEqual([]);
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0].message).toContain('CSV UTF-8');
  });
});
