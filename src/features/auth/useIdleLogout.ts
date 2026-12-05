import { useEffect, useRef } from 'react';
import { supabase } from '../../lib/supabase';
import { ACTIVITY_WRITE_THROTTLE_MS, IDLE_TIMEOUT_MS, readLastActivity, recordActivity } from './activity';

/**
 * Tự đăng xuất sau `timeoutMs` không thao tác (mặc định 30 phút).
 * Dùng giờ thực (Date.now) để đúng cả khi tab bị đóng băng / máy ngủ làm setTimeout dừng:
 * mỗi sự kiện kiểm tra hết hạn TRƯỚC khi gia hạn. Nếu signOut lỗi (offline) vẫn đăng xuất cục bộ.
 * `onLoggedOut` để giao diện rời trang được bảo vệ.
 * Mốc thao tác cuối được lưu (có giãn cách) vào localStorage để RequireAal2 kiểm tra khi mở lại app, và để tab
 * khác đang được dùng không bị tab này đăng xuất. signOut dùng scope 'local': chỉ thiết bị này, không đăng xuất
 * máy khác.
 */
export function useIdleLogout(timeoutMs = IDLE_TIMEOUT_MS, onLoggedOut?: () => void): void {
  const cb = useRef(onLoggedOut);
  cb.current = onLoggedOut;

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    // Tiếp tục từ mốc đã lưu (mở lại app trong thời hạn không được tính là thao tác mới).
    let lastActivity = readLastActivity() ?? Date.now();
    let lastWritten = 0;
    let done = false;

    /** Thao tác mới nhất, tính cả tab khác (qua localStorage). */
    const latest = () => Math.max(lastActivity, readLastActivity() ?? 0);
    const expired = () => Date.now() - latest() >= timeoutMs;

    const logout = async () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try {
        await supabase.auth.signOut({ scope: 'local' });
      } catch {
        // bỏ qua: vẫn điều hướng ra khỏi trang được bảo vệ bên dưới
      }
      cb.current?.();
    };

    const arm = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (expired()) void logout();
        else arm(); // tab khác vừa có thao tác
      }, Math.max(0, latest() + timeoutMs - Date.now()));
    };

    function onEvent() {
      if (document.visibilityState === 'hidden') return;
      if (expired()) {
        void logout();
        return;
      }
      // visibilitychange chỉ kiểm tra hết hạn, không gia hạn.
      lastActivity = Date.now();
      if (lastActivity - lastWritten >= ACTIVITY_WRITE_THROTTLE_MS) {
        lastWritten = lastActivity;
        recordActivity(lastActivity);
      }
      arm();
    }

    function onVisibility() {
      if (document.visibilityState !== 'visible') return;
      if (expired()) void logout();
    }

    arm();
    document.addEventListener('pointerdown', onEvent);
    document.addEventListener('keydown', onEvent);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      done = true;
      clearTimeout(timer);
      document.removeEventListener('pointerdown', onEvent);
      document.removeEventListener('keydown', onEvent);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [timeoutMs]);
}
