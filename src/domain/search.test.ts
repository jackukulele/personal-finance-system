import { describe, expect, test } from 'vitest';
import { matchesSearch, normalizeVi } from './search';

describe('normalizeVi', () => {
  test('strips diacritics, lowercases, maps đ to d', () => {
    expect(normalizeVi('Tiết kiệm cho ĐỨC')).toBe('tiet kiem cho duc');
    expect(normalizeVi('Đồng')).toBe('dong');
  });
});

describe('matchesSearch', () => {
  test('diacritics-insensitive, every token must appear', () => {
    expect(matchesSearch({ note: 'Tiết kiệm cho Đức' }, 'tiet kiem duc')).toBe(true);
    expect(matchesSearch({ note: 'Tiết kiệm cho Đức' }, 'vang')).toBe(false);
    expect(matchesSearch({ note: 'Tiết kiệm cho Đức' }, 'tiet vang')).toBe(false);
  });
  test('tokens may match different fields (catalog names, not ids)', () => {
    const row = { code: 'TK-001', legal_owner: 'Nguyễn Văn Đức', platform: 'Techcombank', legal_owner_id: 'zzz' };
    expect(matchesSearch(row, 'duc tcb')).toBe(false);
    expect(matchesSearch(row, 'duc techcom')).toBe(true);
    expect(matchesSearch(row, 'tk-001 nguyen')).toBe(true);
    expect(matchesSearch(row, 'zzz')).toBe(false);
  });
  test('blank query matches; null/missing fields are ignored', () => {
    expect(matchesSearch({ note: null }, '   ')).toBe(true);
    expect(matchesSearch({ note: null, product: undefined }, 'x')).toBe(false);
  });
  test('searches fund_code, product and sensitive refs', () => {
    expect(matchesSearch({ fund_code: 'VCBF-TBF' }, 'vcbf')).toBe(true);
    expect(matchesSearch({ product: 'SJC 9999' }, 'sjc')).toBe(true);
    expect(matchesSearch({ account_no: '0123456789', contract_no: 'HD77', platform_txn_ref: 'REF9' }, '6789 hd77 ref9')).toBe(true);
  });
});
