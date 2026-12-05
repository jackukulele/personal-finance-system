import Papa from 'papaparse';
import { normalizeVi } from '../search';
import { parsePercent, parseQuantity, parseVnd } from '../money';
import type { CatalogIndex, ImportError, UnknownName } from './types';

export type CatalogKind = 'person' | 'purpose' | 'platform' | 'institution';

export type Ctx = {
  catalogs: CatalogIndex;
  errors: ImportError[];
  unknown: Map<string, UnknownName>;
};

/** Ngày DD/MM/YYYY hoặc YYYY-MM-DD → YYYY-MM-DD; ngày không tồn tại → undefined. */
export function parseDate(s: string): string | undefined {
  const t = s.trim();
  let y: number, m: number, d: number;
  let r = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t);
  if (r) [d, m, y] = [Number(r[1]), Number(r[2]), Number(r[3])];
  else if ((r = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t))) [y, m, d] = [Number(r[1]), Number(r[2]), Number(r[3])];
  else return undefined;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return undefined;
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Khớp đúng (không phân biệt hoa/thường, giữ dấu) trước; chỉ khi không có mới khớp không dấu và phải duy nhất. */
export function matchName(
  items: { id: string; name: string }[],
  name: string,
): { id?: string; ambiguous?: string[] } {
  const exactKey = name.trim().normalize('NFC').toLowerCase();
  const exact = items.filter((c) => c.name.trim().normalize('NFC').toLowerCase() === exactKey);
  if (exact.length === 1) return { id: exact[0].id };
  if (exact.length > 1) return { ambiguous: exact.map((c) => c.name) };
  const foldKey = normalizeVi(name.trim());
  const folded = items.filter((c) => normalizeVi(c.name.trim()) === foldKey);
  if (folded.length === 1) return { id: folded[0].id };
  if (folded.length > 1) return { ambiguous: folded.map((c) => c.name) };
  return {};
}

const decimalsOk = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d === n;

export type CsvRows = {
  header: string[];
  headerLine: number;
  rows: { line: number; cells: Record<string, string> }[];
  rowErrors: ImportError[];
  /** Lỗi cả tệp (vd. sai mã hoá): khi có thì không đọc dòng nào. */
  fileError?: ImportError;
};

const ENCODING_MESSAGE =
  'Tệp không phải UTF-8 (có ký tự lỗi mã hoá). Trong Excel chọn Lưu thành → "CSV UTF-8 (Comma delimited)" rồi nhập lại.';

/**
 * Đọc CSV: bỏ BOM, hàng trống bị bỏ qua nhưng giữ số dòng thật (tiêu đề = dòng có chữ đầu tiên).
 * Dòng có số ô khác tiêu đề, hoặc lỗi dấu nháy của Papa, thành rowErrors (dòng đó không được nhập).
 */
export function readCsv(csv: string): CsvRows {
  // Tệp ANSI (Windows-1258/1252) đọc theo UTF-8 sinh ký tự thay thế U+FFFD: từ chối cả tệp thay vì nhập tên sai.
  const replacement = csv.indexOf('\uFFFD');
  if (replacement >= 0) {
    const line = csv.slice(0, replacement).split(/\r\n|\r|\n/).length;
    return { header: [], headerLine: 1, rows: [], rowErrors: [], fileError: { line, message: ENCODING_MESSAGE } };
  }
  const res = Papa.parse<string[]>(csv.replace(/^﻿/, ''), { skipEmptyLines: false, delimiter: ',' });
  const all = res.data.map((cells, i) => ({ line: i + 1, cells }));
  const blank = (cells: string[]) => cells.every((c) => c.trim() === '');
  const content = all.filter((r) => !blank(r.cells));
  if (content.length === 0) return { header: [], headerLine: 1, rows: [], rowErrors: [] };
  const header = content[0].cells.map((h) => h.trim().toLowerCase());
  const rowErrors: ImportError[] = [];
  const bad = new Set<number>();
  for (const e of res.errors) {
    if (e.type !== 'Quotes' || e.row === undefined) continue;
    const line = all[e.row]?.line ?? e.row + 1;
    rowErrors.push({ line, message: 'Dấu nháy kép không hợp lệ hoặc chưa đóng' });
    bad.add(line);
  }
  const rows: CsvRows['rows'] = [];
  for (const { line, cells } of content.slice(1)) {
    if (cells.length !== header.length) {
      if (!bad.has(line)) {
        rowErrors.push({
          line,
          message: `Dòng có ${cells.length} ô nhưng tiêu đề có ${header.length} cột (số thập phân dạng 2,5 phải đặt trong dấu nháy kép)`,
        });
      }
      continue;
    }
    if (bad.has(line)) continue;
    const rec: Record<string, string> = {};
    header.forEach((h, i) => {
      if (h) rec[h] = cells[i].trim();
    });
    rows.push({ line, cells: rec });
  }
  return { header, headerLine: content[0].line, rows, rowErrors };
}

/** Đọc từng ô của một dòng; mọi lỗi dồn vào `errs` (trả null khi trống/lỗi). */
export class Row {
  errs: string[] = [];
  constructor(
    readonly line: number,
    private cells: Record<string, string>,
    private cx: Ctx,
  ) {}

  str(col: string): string {
    return this.cells[col] ?? '';
  }
  fail(msg: string) {
    this.errs.push(msg);
  }
  private missing(col: string) {
    this.fail(`Thiếu giá trị cột ${col}`);
    return null;
  }
  private num<T>(col: string, required: boolean, fn: (s: string) => T): T | null {
    const s = this.str(col);
    if (s === '') return required ? this.missing(col) : null;
    try {
      return fn(s);
    } catch (e) {
      this.fail(`Cột ${col}: ${e instanceof Error ? e.message : String(e)}`);
      return null;
    }
  }

  date(col: string, required = true): string | null {
    const s = this.str(col);
    if (s === '') return required ? this.missing(col) : null;
    const d = parseDate(s);
    if (!d) {
      this.fail(`Cột ${col}: ngày không hợp lệ "${s}" (dùng DD/MM/YYYY hoặc YYYY-MM-DD)`);
      return null;
    }
    return d;
  }
  vnd(col: string, required = true, positive = false): number | null {
    const v = this.num(col, required, parseVnd);
    if (v !== null && (positive ? v <= 0 : v < 0)) {
      this.fail(`Cột ${col}: số tiền phải ${positive ? 'lớn hơn 0' : 'không âm'}`);
      return null;
    }
    return v;
  }
  qty(col: string, maxDecimals: number, required = true, positive = true): number | null {
    const v = this.num(col, required, parseQuantity);
    if (v === null) return null;
    if (!decimalsOk(v, maxDecimals)) {
      this.fail(`Cột ${col}: tối đa ${maxDecimals} chữ số thập phân`);
      return null;
    }
    if (positive ? v <= 0 : v < 0) {
      this.fail(`Cột ${col}: giá trị phải ${positive ? 'lớn hơn 0' : 'không âm'}`);
      return null;
    }
    return v;
  }
  percent(col: string): number | null {
    const raw = this.num(col, true, parseQuantity);
    if (raw === null) return null;
    if (!decimalsOk(raw, 3)) {
      this.fail(`Cột ${col}: tối đa 3 chữ số thập phân`);
      return null;
    }
    // Giới hạn trên số phần trăm gốc (6,5 nghĩa là 6,5%/năm), không phải trên phân số đã quy đổi.
    if (raw < 0 || raw > 30) {
      this.fail(`Cột ${col}: lãi suất ${this.str(col)}%/năm không hợp lệ (phải từ 0 đến 30)`);
      return null;
    }
    if (raw > 0 && raw < 0.5) {
      this.fail(
        `Cột ${col}: lãi suất ${this.str(col)}%/năm quá nhỏ — nhập theo phần trăm (vd. 6,5 cho 6,5%/năm), không nhập dạng 0,065`,
      );
      return null;
    }
    return parsePercent(this.str(col));
  }
  int(col: string): number | null {
    const v = this.num(col, true, parseQuantity);
    if (v === null) return null;
    if (!Number.isInteger(v) || v <= 0) {
      this.fail(`Cột ${col}: phải là số nguyên dương`);
      return null;
    }
    return v;
  }
  oneOf<T extends string>(col: string, allowed: readonly T[], aliases: Record<string, T> = {}): T | null {
    const s = this.str(col);
    if (s === '') return this.missing(col);
    const k = normalizeVi(s).replace(/\s+/g, '');
    const hit = allowed.find((a) => a === k) ?? aliases[k];
    if (!hit) {
      this.fail(`Cột ${col}: "${s}" không hợp lệ (cho phép: ${allowed.join(', ')})`);
      return null;
    }
    return hit;
  }
  bool(col: string): boolean {
    return ['1', 'true', 'yes', 'y', 'co', 'x'].includes(normalizeVi(this.str(col)));
  }

  /** Tên danh mục → id; tên chưa có được gom vào unknownNames (trả null). */
  catalog(kind: CatalogKind, col: string): string | null {
    const name = this.str(col);
    if (name === '') return null;
    const m = matchName(this.cx.catalogs[kind], name);
    if (m.id) return m.id;
    if (m.ambiguous) {
      this.fail(`Cột ${col}: tên "${name}" khớp nhiều mục (${m.ambiguous.join(', ')}); hãy ghi đúng dấu`);
      return null;
    }
    const k = `${kind}|${name.normalize('NFC').toLowerCase()}`;
    if (!this.cx.unknown.has(k)) this.cx.unknown.set(k, { kind, name });
    return null;
  }
  /** Bảng lãi / tiểu khoản phải có sẵn: không có → lỗi dòng. */
  existing(kind: 'rateTable' | 'subAccount', col: string, label: string): string | null {
    const name = this.str(col);
    if (name === '') return this.missing(col);
    const m = matchName(this.cx.catalogs[kind], name);
    if (m.ambiguous) {
      this.fail(`Cột ${col}: tên "${name}" khớp nhiều ${label} (${m.ambiguous.join(', ')}); hãy ghi đúng dấu`);
      return null;
    }
    if (!m.id) {
      this.fail(`Cột ${col}: không tìm thấy ${label} "${name}" (phải tạo trước khi import)`);
      return null;
    }
    return m.id;
  }

  flush(): boolean {
    for (const message of this.errs) this.cx.errors.push({ line: this.line, message });
    return this.errs.length === 0;
  }
}
