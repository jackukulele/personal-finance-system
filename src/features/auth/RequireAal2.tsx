import { useEffect, useState, type ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { logLoginOnce } from './loginEvent';

type Decision = 'loading' | '/login' | '/mfa' | '/mfa/enroll' | 'ok';

async function decide(): Promise<Decision> {
  const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (error || !data || !data.currentLevel) return '/login';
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
        if (!alive) return;
        if (r === 'ok') void logLoginOnce();
        setD(r);
      });
    return () => {
      alive = false;
    };
  }, []);

  if (d === 'loading') return <p className="p-4 text-slate-500">Đang tải…</p>;
  if (d === 'ok') return <>{children}</>;
  return <Navigate to={d} replace />;
}
