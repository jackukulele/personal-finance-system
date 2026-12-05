import { useEffect, useState, type ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { isActivityExpired } from './activity';

type Decision = 'loading' | '/login' | '/mfa' | '/mfa/enroll' | 'ok';

async function decide(): Promise<Decision> {
  const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (error || !data || !data.currentLevel) return '/login';
  // Phiên còn trong localStorage nhưng đã quá thời hạn không thao tác (vd. đóng app rồi mở lại sau nhiều giờ),
  // hoặc không có mốc thao tác: đăng xuất cục bộ trước khi hiện dữ liệu.
  if (isActivityExpired()) {
    try {
      await supabase.auth.signOut({ scope: 'local' });
    } catch {
      // vẫn về trang đăng nhập
    }
    return '/login';
  }
  if (data.currentLevel === 'aal2') return 'ok';
  const { data: f } = await supabase.auth.mfa.listFactors();
  const hasVerified = (f?.all ?? []).some((x) => x.factor_type === 'totp' && x.status === 'verified');
  return hasVerified ? '/mfa' : '/mfa/enroll';
}

export function RequireAal2({ children }: { children: ReactNode }) {
  const [d, setD] = useState<Decision>('loading');

  useEffect(() => {
    let alive = true;
    decide()
      .catch((): Decision => '/login')
      .then((r) => {
        if (alive) setD(r);
      });
    return () => {
      alive = false;
    };
  }, []);

  if (d === 'loading') return <p className="p-4 text-slate-500">Đang tải…</p>;
  if (d === 'ok') return <>{children}</>;
  return <Navigate to={d} replace />;
}
