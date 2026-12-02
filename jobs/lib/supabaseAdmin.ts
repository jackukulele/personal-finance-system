import { createClient } from '@supabase/supabase-js';

export const PAGE_SIZE = 1000;

export type Row = Record<string, unknown>;

/** Mọi bảng dữ liệu của app, kèm cột sắp xếp duy nhất để phân trang không chồng/sót dòng. */
export const TABLES: { name: string; order: string[] }[] = [
  { name: 'catalog_items', order: ['id'] },
  { name: 'positions', order: ['id'] },
  { name: 'transactions', order: ['id'] },
  { name: 'login_events', order: ['id'] },
  { name: 'job_runs', order: ['id'] },
  { name: 'savings_details', order: ['position_id'] },
  { name: 'subbook_contributions', order: ['subbook_id', 'source_id'] },
  { name: 'rate_tables', order: ['id'] },
  { name: 'rate_table_rows', order: ['id'] },
  { name: 'cd_details', order: ['position_id'] },
  { name: 'metal_details', order: ['position_id'] },
  { name: 'fund_sub_accounts', order: ['id'] },
  { name: 'fund_details', order: ['position_id'] },
  { name: 'lot_consumptions', order: ['id'] },
  { name: 'planned_cashflows', order: ['id'] },
  { name: 'bank_accounts', order: ['id'] },
  { name: 'prices', order: ['id'] },
];

export type Snapshot = Record<string, Row[]>;

/** Lớp mỏng quanh Supabase để job kiểm thử được mà không cần mạng. */
export interface Db {
  /** Một trang [from, to] (gồm cả hai đầu) của bảng, đã sắp xếp ổn định. */
  page(table: string, from: number, to: number): Promise<Row[]>;
  insertJobRun(run: { job: string; ok: boolean; detail: string | null }): Promise<void>;
}

/** Đọc toàn bộ một bảng; PostgREST cắt 1000 dòng/lần nên phải phân trang. */
export async function fetchAllRows(db: Db, table: string): Promise<Row[]> {
  const out: Row[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const rows = await db.page(table, from, from + PAGE_SIZE - 1);
    out.push(...rows);
    if (rows.length < PAGE_SIZE) return out;
  }
}

export async function readSnapshot(db: Db): Promise<Snapshot> {
  const snap: Snapshot = {};
  for (const t of TABLES) snap[t.name] = await fetchAllRows(db, t.name);
  return snap;
}

export function requireEnv(env: NodeJS.ProcessEnv, names: string[]): void {
  const missing = names.filter((n) => !env[n]);
  if (missing.length) throw new Error('Thiếu biến môi trường: ' + missing.join(', '));
}

/** Client service-role (bỏ qua RLS); chỉ chạy trong GitHub Actions, không bao giờ ở giao diện. */
export function createSupabaseDb(env: NodeJS.ProcessEnv): Db {
  requireEnv(env, ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY']);
  const client = createClient(env.SUPABASE_URL!, env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const order = new Map(TABLES.map((t) => [t.name, t.order]));
  let owner: string | null = null;

  // service role không có auth.uid() nên owner_id phải điền tay: app chỉ có đúng 1 người dùng.
  async function ownerId(): Promise<string> {
    if (owner) return owner;
    const { data, error } = await client.auth.admin.listUsers({ page: 1, perPage: 2 });
    if (error) throw new Error('Không đọc được người dùng: ' + error.message);
    if (data.users.length !== 1) throw new Error(`Cần đúng 1 người dùng, có ${data.users.length}`);
    owner = data.users[0]!.id;
    return owner;
  }

  return {
    async page(table, from, to) {
      let q = client.from(table).select('*');
      for (const col of order.get(table) ?? ['id']) q = q.order(col);
      const { data, error } = await q.range(from, to);
      if (error) throw new Error(`Đọc bảng ${table} lỗi: ${error.message}`);
      return (data ?? []) as Row[];
    },
    async insertJobRun(run) {
      const owner_id = await ownerId();
      const { error } = await client.from('job_runs').insert({ owner_id, ...run });
      if (error) throw new Error('Ghi job_runs lỗi: ' + error.message);
    },
  };
}
