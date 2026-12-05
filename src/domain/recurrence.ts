import { addMonths } from './dates';

/**
 * Sinh `count` ngày hằng tháng từ `startOn`: ngày thứ i = addMonths(startOn, i).
 * Luôn tính từ ngày neo (không cộng dồn), nên 31/01 → 28/02 → 31/03.
 * Phải khớp với SQL trong create_planned_cashflow (`due_on + make_interval(months => i)`).
 */
export function expandMonthly(startOn: string, count: number): string[] {
  if (!Number.isInteger(count) || count < 1) {
    throw new Error('Số kỳ phải là số nguyên ≥ 1: ' + count);
  }
  return Array.from({ length: count }, (_, i) => addMonths(startOn, i));
}
