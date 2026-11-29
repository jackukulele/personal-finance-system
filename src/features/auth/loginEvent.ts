import { supabase } from '../../lib/supabase';

/** Ghi một dòng login_events tại đúng thời điểm đăng nhập thật (ngay sau khi xác thực 2FA thành công). */
export async function recordLogin(): Promise<void> {
  try {
    await supabase.from('login_events').insert({ user_agent: navigator.userAgent });
  } catch {
    // Nhật ký lỗi không được chặn việc đăng nhập.
  }
}
