import { supabase } from '../../lib/supabase';

const KEY = 'login-event-logged';

function store(): Storage | null {
  try {
    return sessionStorage;
  } catch {
    return null;
  }
}

/** Ghi một dòng login_events cho mỗi phiên đăng nhập (cờ trong sessionStorage chống ghi trùng khi render lại). */
export async function logLoginOnce(): Promise<void> {
  const s = store();
  if (s?.getItem(KEY)) return;
  s?.setItem(KEY, '1');
  const { error } = await supabase.from('login_events').insert({ user_agent: navigator.userAgent });
  if (error) s?.removeItem(KEY);
}

export function clearLoginLogged(): void {
  store()?.removeItem(KEY);
}
