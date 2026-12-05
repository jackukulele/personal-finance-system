import { useCallback, useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useIdleLogout } from '../features/auth/useIdleLogout';

export const NAV_ITEMS = [
  { to: '/', label: 'Tài sản', end: true },
  { to: '/add', label: 'Thêm', end: false },
  { to: '/cashflows', label: 'Thu/Chi', end: false },
  { to: '/bank-accounts', label: 'Danh bạ QR', end: false },
  { to: '/more', label: 'Khác', end: false },
] as const;

export function Layout() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  // Dù signOut thành công hay phải rơi về đăng xuất cục bộ, giao diện đều rời trang được bảo vệ.
  const leave = useCallback(() => {
    queryClient.clear();
    navigate('/login', { replace: true });
  }, [navigate, queryClient]);
  useIdleLogout(undefined, leave);

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') leave();
    });
    return () => data.subscription.unsubscribe();
  }, [leave]);

  const link = ({ isActive }: { isActive: boolean }) =>
    `flex flex-1 items-center justify-center px-2 py-3 text-xs md:flex-none md:justify-start md:rounded md:px-3 md:py-2 md:text-sm ${
      isActive ? 'font-semibold text-slate-900 md:bg-slate-200' : 'text-slate-500'
    }`;

  return (
    <div className="min-h-screen md:flex">
      <nav
        aria-label="Điều hướng chính"
        className="fixed inset-x-0 bottom-0 z-10 flex border-t border-slate-200 bg-white md:static md:inset-auto md:w-52 md:flex-col md:gap-1 md:border-r md:border-t-0 md:p-3"
      >
        {NAV_ITEMS.map((i) => (
          <NavLink key={i.to} to={i.to} end={i.end} className={link}>
            {i.label}
          </NavLink>
        ))}
      </nav>
      <main className="flex-1 p-4 pb-20 md:pb-4">
        <Outlet />
      </main>
    </div>
  );
}
