import { daysBetween } from './dates';

export type InterestMode = 'postpaid' | 'prepaid_spent' | 'prepaid_subbook';

export type Savings = {
  principal: number;
  openedOn: string;
  maturityOn: string;
  annualRate: number;
  interestMode: InterestMode;
};

/** Lãi đơn dồn theo ngày lịch, làm tròn xuống; to < from → 0. */
export function accruedSimple(
  principal: number,
  annualRate: number,
  from: string,
  to: string,
): number {
  const days = Math.max(0, daysBetween(from, to));
  return Math.floor((principal * annualRate * days) / 365);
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
