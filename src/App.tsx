import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppRoutes } from './app/routes';
import { supabaseConfigured } from './lib/supabase';

const queryClient = new QueryClient();

export default function App() {
  if (!supabaseConfigured) {
    return (
      <main className="mx-auto max-w-sm p-4">
        <h1 className="text-xl font-semibold text-red-600">Thiếu cấu hình</h1>
        <p className="mt-2 text-sm">
          Chưa đặt biến môi trường <code>VITE_SUPABASE_URL</code> và{' '}
          <code>VITE_SUPABASE_ANON_KEY</code>. Hãy tạo file <code>.env</code> (xem{' '}
          <code>.env.example</code>) rồi chạy lại.
        </p>
      </main>
    );
  }
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </QueryClientProvider>
  );
}
