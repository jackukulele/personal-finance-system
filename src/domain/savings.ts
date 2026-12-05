import { daysBetween } from './dates';

export type InterestMode = 'postpaid' | 'prepaid_spent' | 'prepaid_subbook';

export type Savings = {
  principal: number;
  openedOn: string;
  maturityOn: string;
  annualRate: number;
  interestMode: InterestMode;
};

/**
 * Lãi đơn dồn theo ngày lịch, làm tròn xuống; to < from → 0.
 * Tính chính xác bằng BigInt (lãi suất quy về đơn vị 1e-5, khớp numeric(7,5) trong DB).
 */
export function accruedSimple(
  principal: number,
  annualRate: number,
  from: string,
  to: string,
): number {
  if (!Number.isSafeInteger(principal)) throw new Error('Gốc phải là số nguyên');
  const days = Math.max(0, daysBetween(from, to));
  const rate = BigInt(Math.round(annualRate * 1e5));
  return Number((BigInt(principal) * rate * BigInt(days)) / (365n * 100_000n));
}

/** Số tiền nhận khi đáo hạn: postpaid = gốc + lãi; prepaid = gốc (lãi đã nhận trước). */
export function expectedAtMaturity(s: Savings): number {
  if (s.interestMode !== 'postpaid') return s.principal;
  return s.principal + accruedSimple(s.principal, s.annualRate, s.openedOn, s.maturityOn);
}

/** Giá trị tại một ngày; postpaid ngừng dồn lãi sau đáo hạn. */
export function savingsValueOn(s: Savings, date: string): number {
  if (s.interestMode !== 'postpaid') return s.principal;
  const until = date < s.maturityOn ? date : s.maturityOn;
  return s.principal + accruedSimple(s.principal, s.annualRate, s.openedOn, until);
}

export function savingsStatusLabel(
  status: 'open' | 'closed',
  maturityOn: string,
  today: string,
): 'open' | 'overdue' | 'closed' {
  if (status === 'closed') return 'closed';
  return today > maturityOn ? 'overdue' : 'open';
}
