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

const decimalsOk = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d === n;

/** Đọc CSV: bỏ BOM, hàng trống bị bỏ qua nhưng giữ số dòng thật (tiêu đề = dòng có chữ đầu tiên). */
export function readCsv(csv: string): { header: string[]; rows: { line: number; cells: Record<string, string> }[] } {
  const res = Papa.parse<string[]>(csv.replace(/^\uFEFF/, ''), { skipEmptyLines: false });
  const all = res.data.map((cells, i) => ({ line: i + 1, cells }));
  const blank = (cells: string[]) => cells.every((c) => c.trim() === '');
  const content = all.filter((r) => !blank(r.cells));
  if (content.length === 0) return { header: [], rows: [] };
  const header = content[0].cells.map((h) => h.trim().toLowerCase());
  const rows = content.slice(1).map(({ line, cells }) => {
    const rec: Record<string, string> = {};
    header.forEach((h, i) => {
      if (h) rec[h] = (cells[i] ?? '').trim();
    });
    return { line, cells: rec };
  });
  return { header, rows };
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
    const v = parsePercent(this.str(col));
    if (v < 0 || v >= 100) {
      this.fail(`Cột ${col}: lãi suất không hợp lệ`);
      return null;
    }
    return v;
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
    const key = normalizeVi(name);
    const hit = this.cx.catalogs[kind].find((c) => normalizeVi(c.name) === key);
    if (hit) return hit.id;
    const k = `${kind}|${key}`;
    if (!this.cx.unknown.has(k)) this.cx.unknown.set(k, { kind, name });
    return null;
  }
  /** Bảng lãi / tiểu khoản phải có sẵn: không có → lỗi dòng. */
  existing(kind: 'rateTable' | 'subAccount', col: string, label: string): string | null {
    const name = this.str(col);
    if (name === '') return this.missing(col);
    const key = normalizeVi(name);
    const hit = this.cx.catalogs[kind].find((c) => normalizeVi(c.name) === key);
    if (!hit) {
      this.fail(`Cột ${col}: không tìm thấy ${label} "${name}" (phải tạo trước khi import)`);
      return null;
    }
    return hit.id;
  }

  flush(): boolean {
    for (const message of this.errs) this.cx.errors.push({ line: this.line, message });
    return this.errs.length === 0;
  }
}
