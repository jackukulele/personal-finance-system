import { describe, expect, test } from 'vitest';
import { buildVietQrPayload, crc16ccitt, stripDiacritics } from './vietqr';
import { BANKS } from './banks';

describe('crc16ccitt', () => {
  test('matches the CRC-16/CCITT-FALSE check value', () => {
    expect(crc16ccitt('123456789')).toBe('29B1');
  });

  test('pads to 4 uppercase hex characters', () => {
    expect(crc16ccitt('')).toBe('FFFF');
    expect(crc16ccitt('x')).toMatch(/^[0-9A-F]{4}$/);
  });
});

describe('stripDiacritics', () => {
  test('removes Vietnamese diacritics and maps đ/Đ to d/D', () => {
    expect(stripDiacritics('Tiền nhà tháng 1')).toBe('Tien nha thang 1');
    expect(stripDiacritics('Đóng tiền ĐIỆN')).toBe('Dong tien DIEN');
  });

  test('leaves plain ASCII unchanged', () => {
    expect(stripDiacritics('thue nha 12/2026-A')).toBe('thue nha 12/2026-A');
  });
});

describe('buildVietQrPayload', () => {
  test('builds the static-amount-free payload with the expected TLV fields and CRC', () => {
    const p = buildVietQrPayload({ bankBin: '970407', accountNo: '19031234567890' });
    expect(p.startsWith('000201010211')).toBe(true);
    expect(p).toContain('0010A000000727');
    expect(p).toContain('0006970407');
    expect(p).toContain('0208QRIBFTTA');
    expect(p).toContain('5303704');
    expect(p).toContain('5802VN');
    expect(p.slice(-8, -4)).toBe('6304');
    expect(p.slice(-4)).toBe(crc16ccitt(p.slice(0, -4)));
  });

  test('includes amount and stripped message when given', () => {
    const q = buildVietQrPayload({
      bankBin: '970407',
      accountNo: '1903',
      amount: 50000,
      message: 'thue nha',
    });
    expect(q).toContain('010212');
    expect(q).toContain('540550000');
    expect(q).toContain('0808thue nha');
    expect(q.slice(-4)).toBe(crc16ccitt(q.slice(0, -4)));
  });

  test('strips Vietnamese diacritics from the message before encoding', () => {
    const q = buildVietQrPayload({
      bankBin: '970407',
      accountNo: '1903',
      message: 'Tiền nhà tháng 1',
    });
    // 62 (len 20) = 08 (len 16) + 'Tien nha thang 1'
    expect(q).toContain('62200816Tien nha thang 1');
    expect(q).not.toMatch(/[^\x00-\x7F]/);
  });

  test('accepts a message of exactly 50 characters after stripping', () => {
    const msg = 'ấ'.repeat(50);
    expect(() =>
      buildVietQrPayload({ bankBin: '970407', accountNo: '1903', message: msg }),
    ).not.toThrow();
  });

  test('rejects a message longer than 50 characters after stripping', () => {
    expect(() =>
      buildVietQrPayload({
        bankBin: '970407',
        accountNo: '1903',
        message: 'a'.repeat(51),
      }),
    ).toThrow('Nội dung chuyển khoản tối đa 50 ký tự');
  });

  test('rejects a message that still contains non-ASCII after stripping', () => {
    expect(() =>
      buildVietQrPayload({ bankBin: '970407', accountNo: '1903', message: 'tiền 💰' }),
    ).toThrow();
  });

  test('rejects amounts that are not positive integers', () => {
    for (const amount of [0, -1, 10.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() =>
        buildVietQrPayload({ bankBin: '970407', accountNo: '1903', amount }),
      ).toThrow();
    }
  });

  test('rejects an account number that is not digits only', () => {
    for (const accountNo of ['', '12 34', '12-34', 'ABC123', '1903.5']) {
      expect(() => buildVietQrPayload({ bankBin: '970407', accountNo })).toThrow();
    }
  });

  test('rejects a bank BIN that is not exactly 6 digits', () => {
    for (const bankBin of ['97040', '9704075', '97040A', '']) {
      expect(() => buildVietQrPayload({ bankBin, accountNo: '1903' })).toThrow();
    }
  });

  test('rejects any TLV value longer than 99 characters', () => {
    // 01 subfield value = bin (6) + accountNo; 100 digits -> 106 chars.
    expect(() =>
      buildVietQrPayload({ bankBin: '970407', accountNo: '1'.repeat(94) }),
    ).toThrow();
  });
});

describe('BANKS', () => {
  test('contains the required bank BINs with short names', () => {
    const byShort = Object.fromEntries(BANKS.map((b) => [b.short, b.bin]));
    expect(byShort).toMatchObject({
      VCB: '970436',
      TCB: '970407',
      VPB: '970432',
      HDB: '970437',
      MB: '970422',
      ACB: '970416',
      BIDV: '970418',
      ICB: '970415',
      VBA: '970405',
      OCB: '970448',
      TPB: '970423',
      STB: '970403',
      VIB: '970441',
    });
    expect(BANKS.every((b) => /^\d{6}$/.test(b.bin) && b.name.length > 0)).toBe(true);
  });
});
