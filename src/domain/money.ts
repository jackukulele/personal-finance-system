/** Tiền VND: số nguyên. Số lượng (vàng/CCQ): số thập phân. */

/** Chuyển chuỗi số tiền người dùng nhập (có . , khoảng trắng, đ, ₫, VND) thành số nguyên. */
export function parseVnd(s: string): number {
  const cleaned = s.replace(/[.,\s]|[đĐ₫]|vnd/gi, '');
  if (!/^-?\d+$/.test(cleaned)) {
    throw new Error('Số tiền không hợp lệ: ' + s);
  }
  const n = Number(cleaned);
  if (!Number.isSafeInteger(n)) {
    throw new Error('Số tiền không hợp lệ: ' + s);
  }
  return n;
}

/** Số lượng: `.` là phân cách nghìn, `,` là dấu thập phân. */
export function parseQuantity(s: string): number {
  const normalized = s.replace(/[.\s]/g, '').replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) {
    throw new Error('Số lượng không hợp lệ: ' + s);
  }
  return Number(normalized);
}

/** Định dạng VND dạng `1.500.000 ₫` (khoảng trắng thường trước ₫). */
export function formatVnd(n: number): string {
  const abs = String(Math.abs(Math.round(n)));
  const grouped = abs.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const sign = n < 0 ? '-' : '';
  return `${sign}${grouped} ₫`;
}

/** Chuyển giá trị (thường từ DB dạng chuỗi) thành số. null → 0; chuỗi không phải số → lỗi. */
export function toNum(v: string | number | null): number {
  if (v === null) return 0;
  if (typeof v === 'number') return v;
  const t = v.trim();
  if (!/^[+-]?\d+(\.\d+)?$/.test(t)) {
    throw new Error('Giá trị không phải số: ' + v);
  }
  return Number(t);
}
