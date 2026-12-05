const DAY_MS = 86_400_000;

const VN_DATE = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Ho_Chi_Minh',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function parseYmd(s: string): { y: number; m: number; d: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!match) throw new Error('Ngày không hợp lệ: ' + s);
  return { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) };
}

/** Hôm nay theo giờ Việt Nam, dạng YYYY-MM-DD. */
export function todayVN(now: Date = new Date()): string {
  const parts = VN_DATE.formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** Số ngày lịch từ `from` đến `to` (to − from); có thể âm. */
export function daysBetween(from: string, to: string): number {
  const a = parseYmd(from);
  const b = parseYmd(to);
  const diff = Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d);
  return Math.round(diff / DAY_MS);
}

/** Cộng n tháng, kẹp ngày về cuối tháng đích nếu cần. n có thể âm. */
export function addMonths(date: string, n: number): string {
  const { y, m, d } = parseYmd(date);
  const monthIndex = m - 1 + n;
  const targetYear = y + Math.floor(monthIndex / 12);
  const targetMonth = ((monthIndex % 12) + 12) % 12; // 0-based
  const lastDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const day = Math.min(d, lastDay);
  return `${targetYear}-${pad(targetMonth + 1)}-${pad(day)}`;
}
