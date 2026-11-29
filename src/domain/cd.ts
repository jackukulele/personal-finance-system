import { addMonths, daysBetween } from './dates';
import { accruedSimple } from './savings';

export type RateRow = { unit: 'day' | 'month'; fromN: number; toN: number; annualRate: number };

export class RateTableGapError extends Error {
  constructor() {
    super('Bảng lãi suất không có dòng cho thời gian nắm giữ này');
    this.name = 'RateTableGapError';
  }
}

/** Lỗi nhập bảng lãi suất (tiếng Việt): từ > đến, và chồng lấn khoảng trong cùng đơn vị. */
export function validateRateRows(rows: RateRow[]): string[] {
  const errors: string[] = [];
  const label = (u: RateRow['unit']) => (u === 'day' ? 'ngày' : 'tháng');
  rows.forEach((r, i) => {
    if (r.fromN > r.toN) {
      errors.push(`Dòng ${i + 1}: "từ" (${r.fromN}) lớn hơn "đến" (${r.toN})`);
    }
  });
  for (let i = 0; i < rows.length; i++) {
    for (let j = i + 1; j < rows.length; j++) {
      const a = rows[i];
      const b = rows[j];
      if (a.unit === b.unit && a.fromN <= b.toN && b.fromN <= a.toN) {
        errors.push(`Dòng ${i + 1} và dòng ${j + 1} chồng lấn khoảng ${label(a.unit)}`);
      }
    }
  }
  return errors;
}

/** Số tháng lịch trọn vẹn đã nắm giữ: m lớn nhất sao cho addMonths(openedOn, m) <= onDate. */
function fullMonthsHeld(openedOn: string, onDate: string): number {
  if (onDate < openedOn) return 0;
  let m = Math.max(0, Math.floor(daysBetween(openedOn, onDate) / 31));
  while (addMonths(openedOn, m + 1) <= onDate) m++;
  while (m > 0 && addMonths(openedOn, m) > onDate) m--;
  return m;
}

/** Lãi suất năm theo thời gian nắm giữ; dòng đơn vị ngày thắng dòng đơn vị tháng. */
export function cdRateFor(rows: RateRow[], openedOn: string, onDate: string): number {
  const days = Math.max(0, daysBetween(openedOn, onDate));
  const months = fullMonthsHeld(openedOn, onDate);
  const hit = (unit: RateRow['unit'], n: number) =>
    rows.find((r) => r.unit === unit && r.fromN <= n && n <= r.toN);
  const row = hit('day', days) ?? hit('month', months);
  if (!row) throw new RateTableGapError();
  return row.annualRate;
}

/** Giá trị tại một ngày: gốc + lãi đơn; ngừng dồn lãi sau đáo hạn. */
export function cdValueOn(
  cd: { principal: number; openedOn: string; maturityOn: string; rows: RateRow[] },
  onDate: string,
): number {
  const until = onDate < cd.maturityOn ? onDate : cd.maturityOn;
  const rate = cdRateFor(cd.rows, cd.openedOn, until);
  return cd.principal + accruedSimple(cd.principal, rate, cd.openedOn, until);
}
