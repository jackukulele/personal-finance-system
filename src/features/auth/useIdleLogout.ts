import { useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import { clearLoginLogged } from './loginEvent';

const EVENTS = ['pointerdown', 'keydown', 'visibilitychange'] as const;

/** Tự đăng xuất sau `timeoutMs` không thao tác (mặc định 30 phút). */
export function useIdleLogout(timeoutMs = 30 * 60 * 1000): void {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const arm = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        clearLoginLogged();
        void supabase.auth.signOut();
      }, timeoutMs);
    };
    arm();
    for (const e of EVENTS) document.addEventListener(e, arm);
    return () => {
      clearTimeout(timer);
      for (const e of EVENTS) document.removeEventListener(e, arm);
    };
  }, [timeoutMs]);
}
