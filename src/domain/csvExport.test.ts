import { describe, expect, test } from 'vitest';
import { toCsv } from './csvExport';

describe('toCsv', () => {
  test('BOM, CRLF and RFC 4180 quoting', () => {
    expect(toCsv([{ a: 'x,"y"' }], [{ key: 'a', header: 'A' }])).toBe('﻿A\r\n"x,""y"""\r\n');
  });
  test('quotes fields with newlines; null/undefined empty; numbers plain', () => {
    const out = toCsv(
      [
        { a: 'l1\nl2', b: null, c: 1500000 },
        { a: 'cr\rx', b: undefined, c: 0 },
      ],
      [
        { key: 'a', header: 'Ghi chú' },
        { key: 'b', header: 'B' },
        { key: 'c', header: 'C,d' },
      ],
    );
    expect(out).toBe('﻿Ghi chú,B,"C,d"\r\n"l1\nl2",,1500000\r\n"cr\rx",,0\r\n');
  });
  test('header only when no rows', () => {
    expect(toCsv([], [{ key: 'a', header: 'A' }])).toBe('﻿A\r\n');
  });
});
