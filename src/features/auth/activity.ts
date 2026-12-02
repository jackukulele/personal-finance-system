/**
 * Mốc "lần thao tác cuối" lưu trong localStorage để thời hạn không thao tác vẫn đúng khi đóng rồi mở lại app
 * (phiên Supabase cũng nằm trong localStorage nên không tự mất khi đóng PWA).
 * Mọi truy cập storage đều bọc try/catch: storage bị chặn thì coi như không có mốc (an toàn: hết hạn).
 */
export const IDLE_TIMEOUT_MS = 30 * 60 * 1000;
export const ACTIVITY_KEY = 'pf.lastActivity';
/** Ghi storage tối đa mỗi khoảng này khi có thao tác liên tục. */
export const ACTIVITY_WRITE_THROTTLE_MS = 15 * 1000;

export function readLastActivity(): number | null {
  try {
    const raw = localStorage.getItem(ACTIVITY_KEY);
    if (raw === null) return null;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

export function recordActivity(now = Date.now()): void {
  try {
    localStorage.setItem(ACTIVITY_KEY, String(now));
  } catch {
    // storage bị chặn: bỏ qua
  }
}

export function clearActivity(): void {
  try {
    localStorage.removeItem(ACTIVITY_KEY);
  } catch {
    // bỏ qua
  }
}

/** Không có mốc (mà đang có phiên) cũng coi là hết hạn; đăng nhập mới sẽ ghi mốc. */
export function isActivityExpired(now = Date.now(), timeoutMs = IDLE_TIMEOUT_MS): boolean {
  const last = readLastActivity();
  return last === null || now - last >= timeoutMs;
}
