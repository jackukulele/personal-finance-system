import { Link, Navigate, Route, Routes } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Layout } from './Layout';
import { RequireAal2 } from '../features/auth/RequireAal2';
import { LoginPage } from '../features/auth/LoginPage';
import { MfaEnrollPage } from '../features/auth/MfaEnrollPage';
import { MfaVerifyPage } from '../features/auth/MfaVerifyPage';
import { supabase } from '../lib/supabase';
import { CatalogsPage } from '../features/catalogs/CatalogsPage';
import { RateTablesPage } from '../features/cd/RateTablesPage';
import { ManualPricesPage } from '../features/prices/ManualPricesPage';
import { NewAssetPage } from '../features/assets/NewAssetPage';
import { SubAccountsPage } from '../features/funds/SubAccountsPage';
import { AssetsPage } from '../features/assets/AssetsPage';
import { AssetDetailPage } from '../features/assets/AssetDetailPage';
import { ImportPage } from '../features/import/ImportPage';

function Placeholder({ title }: { title: string }) {
  return (
    <section>
      <h1 className="text-xl font-semibold">{title}</h1>
      <p className="mt-2 text-slate-500">Đang xây dựng</p>
    </section>
  );
}

const MORE_LINKS = [
  { to: '/more/catalog', label: 'Danh mục' },
  { to: '/more/rates', label: 'Bảng lãi' },
  { to: '/more/prices', label: 'Giá' },
  { to: '/more/funds', label: 'Tiểu khoản quỹ' },
  { to: '/more/import-export', label: 'Import / Export' },
  { to: '/more/login-log', label: 'Nhật ký đăng nhập' },
] as const;

function MorePage() {
  return (
    <section>
      <h1 className="text-xl font-semibold">Khác</h1>
      <ul className="mt-3 divide-y divide-slate-200 rounded border border-slate-200">
        {MORE_LINKS.map((l) => (
          <li key={l.to}>
            <Link to={l.to} className="block p-3">
              {l.label}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function LoginLogPage() {
  const q = useQuery({
    queryKey: ['login_events'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('login_events')
        .select('id, at, user_agent')
        .order('at', { ascending: false })
        .limit(50);
      if (error) throw new Error(error.message);
      return data;
    },
  });
  return (
    <section>
      <h1 className="text-xl font-semibold">Nhật ký đăng nhập</h1>
      {q.isPending && <p className="mt-2 text-slate-500">Đang tải…</p>}
      {q.isError && <p className="mt-2 text-red-600">Không tải được nhật ký</p>}
      <ul className="mt-3 divide-y divide-slate-200">
        {q.data?.map((e) => (
          <li key={e.id} className="py-2 text-sm">
            <div>
              {new Date(e.at).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}
            </div>
            <div className="break-all text-xs text-slate-500">{e.user_agent}</div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/mfa" element={<MfaVerifyPage />} />
      <Route path="/mfa/enroll" element={<MfaEnrollPage />} />
      <Route
        element={
          <RequireAal2>
            <Layout />
          </RequireAal2>
        }
      >
        <Route index element={<AssetsPage />} />
        <Route path="add" element={<NewAssetPage />} />
        <Route path="assets/:id" element={<AssetDetailPage />} />
        <Route path="cashflows" element={<Placeholder title="Thu/Chi" />} />
        <Route path="bank-accounts" element={<Placeholder title="Danh bạ QR" />} />
        <Route path="more" element={<MorePage />} />
        <Route path="more/catalog" element={<CatalogsPage />} />
        <Route path="more/rates" element={<RateTablesPage />} />
        <Route path="more/prices" element={<ManualPricesPage />} />
        <Route path="more/funds" element={<SubAccountsPage />} />
        <Route path="more/import-export" element={<ImportPage />} />
        <Route path="more/login-log" element={<LoginLogPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
