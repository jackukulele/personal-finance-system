import { useEffect, useRef } from 'react';
import { supabase } from '../../lib/supabase';

/**
 * Tự đăng xuất sau `timeoutMs` không thao tác (mặc định 30 phút).
 * Dùng giờ thực (Date.now) để đúng cả khi tab bị đóng băng / máy ngủ làm setTimeout dừng:
 * mỗi sự kiện kiểm tra hết hạn TRƯỚC khi gia hạn. Nếu signOut lỗi (offline) vẫn đăng xuất cục bộ.
 * `onLoggedOut` để giao diện rời trang được bảo vệ.
 */
export function useIdleLogout(timeoutMs = 30 * 60 * 1000, onLoggedOut?: () => void): void {
  const cb = useRef(onLoggedOut);
  cb.current = onLoggedOut;

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let lastActivity = Date.now();
    let done = false;

    const logout = async () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try {
        const { error } = await supabase.auth.signOut();
        if (error) await supabase.auth.signOut({ scope: 'local' });
      } catch {
        try {
          await supabase.auth.signOut({ scope: 'local' });
        } catch {
          // bỏ qua: vẫn điều hướng ra khỏi trang được bảo vệ bên dưới
        }
      }
      cb.current?.();
    };

    const arm = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void logout(), Math.max(0, lastActivity + timeoutMs - Date.now()));
    };

    function onEvent() {
      if (document.visibilityState === 'hidden') return;
      if (Date.now() - lastActivity >= timeoutMs) {
        void logout();
        return;
      }
      // visibilitychange chỉ kiểm tra hết hạn, không gia hạn.
      lastActivity = Date.now();
      arm();
    }

    function onVisibility() {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastActivity >= timeoutMs) void logout();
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
