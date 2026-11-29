import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** false khi thiếu biến môi trường; giao diện hiển thị lỗi cấu hình thay vì sập. */
export const supabaseConfigured = Boolean(url && anonKey);

// Giá trị giữ chỗ chỉ để createClient không ném lỗi khi thiếu cấu hình;
// App không render gì dùng tới client khi supabaseConfigured = false.
export const supabase = createClient(url || 'http://localhost:54321', anonKey || 'missing-anon-key');
