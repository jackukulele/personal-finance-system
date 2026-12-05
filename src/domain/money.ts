/** Tiền VND: số nguyên. Số lượng (vàng/CCQ): số thập phân. */

/**
 * Chuyển chuỗi số tiền người dùng nhập thành số nguyên.
 * Chấp nhận: chữ số thuần; nhóm nghìn đồng nhất (nhóm 3 chữ số, bằng `.` hoặc `,`);
 * đuôi thập phân toàn số 0 dùng dấu còn lại (vd "1.500.000,00"). Mọi dạng khác → lỗi.
 * Khoảng trắng và đ/₫/VND/VNĐ được bỏ qua.
 */
export function parseVnd(s: string): number {
  const body = s.replace(/vn[đĐ]|vnd|[đĐ₫]/gi, '').replace(/\s+/g, '');
  const m = /^(-?)(?:(\d{1,3}(?:\.\d{3})+)|(\d{1,3}(?:,\d{3})+)|(\d+))(?:([.,])0+)?$/.exec(body);
  if (!m) {
    throw new Error('Số tiền không hợp lệ: ' + s);
  }
  const [, sign, dotGroup, commaGroup, plain, tailSep] = m;
  const groupSep = dotGroup !== undefined ? '.' : commaGroup !== undefined ? ',' : undefined;
  if (groupSep !== undefined && tailSep === groupSep) {
    throw new Error('Số tiền không hợp lệ: ' + s);
  }
  const digits = (dotGroup ?? commaGroup ?? plain).replace(/[.,]/g, '');
  const n = Number(sign + digits);
  if (!Number.isSafeInteger(n)) {
    throw new Error('Số tiền không hợp lệ: ' + s);
  }
  return n;
}

/**
 * Số lượng: `.` chỉ là phân cách nghìn (nhóm 3 chữ số); `,` là dấu thập phân duy nhất,
 * đứng sau mọi dấu `.`. Mọi dạng khác (vd "1.5", "1,234.5") → lỗi.
 */
export function parseQuantity(s: string): number {
  const m = /^(-?)(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+))?$/.exec(s.trim());
  if (!m) {
    throw new Error('Số lượng không hợp lệ: ' + s);
  }
  const [, sign, intPart, dec] = m;
  const digits = intPart.replace(/\./g, '');
  return Number(sign + digits + (dec !== undefined ? '.' + dec : ''));
}

/**
 * Số lượng gõ tay trong form, kiểu quốc tế: `.` là thập phân, `,` là phân cách nghìn
 * ("28.37", "1,234.5", "1,500" = 1500). Vẫn nhận kiểu Việt khi không mơ hồ: có cả hai dấu
 * ("1.234,5"), nhiều dấu chấm nhóm 3 ("1.234.567"), hoặc một dấu phẩy không nhóm 3 ("28,37").
 * Import CSV vẫn dùng parseQuantity (kiểu Việt, chặt).
 */
export function parseQuantityInput(s: string): number {
  const t = s.trim();
  const fail = () => {
    throw new Error('Số lượng không hợp lệ: ' + s);
  };
  const toNumber = (sign: string, intDigits: string, dec?: string) =>
    Number(sign + intDigits + (dec !== undefined ? '.' + dec : ''));
  // Quốc tế: 1,234,567.89 | 1234.5 | 1,500
  let m = /^(-?)(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?$/.exec(t);
  if (m) return toNumber(m[1], m[2].replace(/,/g, ''), m[3]);
  // Kiểu Việt: 1.234.567,89 | 28,37 | 1.234.567
  m = /^(-?)(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+))?$/.exec(t);
  if (m) return toNumber(m[1], m[2].replace(/\./g, ''), m[3]);
  return fail();
}

/** Định dạng VND dạng `1,500,000 ₫` (khoảng trắng thường trước ₫). */
export function formatVnd(n: number): string {
  const abs = String(Math.abs(Math.round(n)));
  const grouped = abs.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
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

/** "5,5" (% mỗi năm) → 0.055, chính xác tới 5 chữ số thập phân (numeric(7,5)). */
export function parsePercent(s: string): number {
  return Math.round(parseQuantity(s) * 1000) / 100000;
}
