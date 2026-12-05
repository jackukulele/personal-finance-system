/**
 * Nạp bản sao lưu backup-YYYY-MM-DD.json.gz vào một Supabase MỚI (đã áp migration, đã tạo đúng 1 người dùng).
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npm run job:restore -- <file.json.gz> [--force]
 * Không in nội dung dòng dữ liệu; chỉ in tên bảng và số dòng. Từ chối chạy nếu DB đã có dữ liệu ở bất kỳ bảng nào (trừ
 * job_runs, login_events), trừ khi --force: khi đó bỏ qua dòng đã có (ON CONFLICT DO NOTHING), nên chạy lại để
 * tiếp tục sau lỗi giữa chừng là an toàn và không đụng trigger append-only của transactions.
 */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { requireEnv, TABLES, type Row, type Snapshot } from './lib/supabaseAdmin';

export const BATCH_SIZE = 500;

/** Thứ tự nạp: cha trước con. TABLES đã được sắp theo khoá ngoại (kiểm thử khẳng định điều này). */
export const RESTORE_ORDER: string[] = TABLES.map((t) => t.name);

/** Cột tự tham chiếu: dòng được tham chiếu phải vào trước dòng tham chiếu. */
export const SELF_REFS: Record<string, string> = {
  positions: 'parent_id',
  transactions: 'related_txn_id',
};

export function chunk<T>(items: T[], size = BATCH_SIZE): T[][] {
  if (size < 1) throw new Error('size phải >= 1');
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Sắp dòng để mọi dòng cha (theo cột tự tham chiếu) đứng trước con. Ném lỗi nếu có vòng lặp. */
export function orderSelfRef(rows: Row[], refCol: string): Row[] {
  const byId = new Map(rows.map((r) => [String(r.id), r]));
  const out: Row[] = [];
  const state = new Map<string, 1 | 2>(); // 1 = đang duyệt, 2 = xong
  function visit(row: Row): void {
    const id = String(row.id);
    if (state.get(id) === 2) return;
    if (state.get(id) === 1) throw new Error(`Vòng tham chiếu ở cột ${refCol}`);
    state.set(id, 1);
    const ref = row[refCol];
    const parent = ref == null ? undefined : byId.get(String(ref));
    if (parent) visit(parent);
    state.set(id, 2);
    out.push(row);
  }
  for (const r of rows) visit(r);
  return out;
}

export function remapOwner(rows: Row[], ownerId: string): Row[] {
  return rows.map((r) => ('owner_id' in r ? { ...r, owner_id: ownerId } : r));
}

/** Giải nén + kiểm tra hình dạng; bảng lạ bị bỏ qua (chỉ báo tên), bảng thiếu coi như rỗng. */
export function parseBackup(bytes: Uint8Array): { snapshot: Snapshot; unknown: string[] } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(gunzipSync(bytes).toString('utf8'));
  } catch {
    throw new Error('File sao lưu không giải nén / đọc được');
  }
  const tables = (parsed as { tables?: unknown } | null)?.tables;
  if (!tables || typeof tables !== 'object' || Array.isArray(tables)) throw new Error('File sao lưu thiếu "tables"');
  const known = new Set(RESTORE_ORDER);
  const snapshot: Snapshot = {};
  const unknown: string[] = [];
  for (const [name, rows] of Object.entries(tables)) {
    if (!known.has(name)) unknown.push(name);
    else if (!Array.isArray(rows)) throw new Error(`Bảng ${name} không phải mảng`);
    else snapshot[name] = rows as Row[];
  }
  return { snapshot, unknown };
}

export type ConflictMode = { onConflict: string; ignoreDuplicates: true };

/** Bảng job có thể đã có dòng do heartbeat trên DB mới; không tính vào kiểm tra "DB đích đang trống". */
export const GUARD_EXEMPT = ['job_runs', 'login_events'];

export interface RestoreDb {
  countRows(table: string): Promise<number>;
  /** conflict != null: upsert với ignoreDuplicates (ON CONFLICT DO NOTHING); null: insert thuần. */
  insertBatch(table: string, rows: Row[], conflict: ConflictMode | null): Promise<void>;
}

export async function restore(opts: {
  db: RestoreDb;
  snapshot: Snapshot;
  ownerId: string;
  force?: boolean;
  batchSize?: number;
  log?: (m: string) => void;
}): Promise<{ tables: number; rows: number }> {
  const log = opts.log ?? ((m: string) => console.log(m));
  if (!opts.force) {
    const nonEmpty: string[] = [];
    for (const name of RESTORE_ORDER) {
      if (GUARD_EXEMPT.includes(name)) continue;
      if ((await opts.db.countRows(name)) > 0) nonEmpty.push(name);
    }
    if (nonEmpty.length) {
      throw new Error(`DB đích đã có dữ liệu ở: ${nonEmpty.join(', ')}; từ chối nạp. Dùng --force để tiếp tục (bỏ qua dòng đã có).`);
    }
  }
  const orderCols = new Map(TABLES.map((t) => [t.name, t.order]));
  let rows = 0;
  let tables = 0;
  for (const name of RESTORE_ORDER) {
    let list = opts.snapshot[name] ?? [];
    if (list.length === 0) continue;
    list = remapOwner(list, opts.ownerId);
    const selfRef = SELF_REFS[name];
    if (selfRef) list = orderSelfRef(list, selfRef);
    const conflict: ConflictMode | null = opts.force
      ? { onConflict: (orderCols.get(name) ?? ['id']).join(','), ignoreDuplicates: true }
      : null;
    for (const batch of chunk(list, opts.batchSize ?? BATCH_SIZE)) {
      await opts.db.insertBatch(name, batch, conflict);
    }
    log(`${name}: ${list.length} dòng`);
    rows += list.length;
    tables++;
  }
  return { tables, rows };
}

/** Tối thiểu phần client Supabase mà restore cần (để kiểm thử bằng client giả). */
export interface RestoreClient {
  from(table: string): {
    select(cols: string, opts: { count: 'exact'; head: true }): PromiseLike<{ count: number | null; error: { message: string } | null }>;
    insert(rows: Row[]): PromiseLike<{ error: { message: string; code?: string } | null }>;
    upsert(rows: Row[], opts: ConflictMode): PromiseLike<{ error: { message: string; code?: string } | null }>;
  };
}

/** Một số bảng chi tiết (savings_details, cd_details, ...) không có cột id: đếm bằng '*'. */
export function supabaseRestoreDb(client: RestoreClient): RestoreDb {
  return {
    async countRows(table) {
      const { count, error } = await client.from(table).select('*', { count: 'exact', head: true });
      if (error) throw new Error(`Đếm bảng ${table} lỗi: ` + error.message.slice(0, 200));
      return count ?? 0;
    },
    async insertBatch(table, rows, conflict) {
      const q = conflict
        ? client.from(table).upsert(rows, conflict)
        : client.from(table).insert(rows);
      const { error } = await q;
      if (error) throw new Error(`Nạp bảng ${table} lỗi (${error.code ?? 'no-code'}): ${error.message.slice(0, 200)}`);
    },
  };
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const force = args.includes('--force');
  const file = args.find((a) => !a.startsWith('--'));
  if (!file) throw new Error('Cách dùng: npm run job:restore -- <backup-YYYY-MM-DD.json.gz> [--force]');
  requireEnv(process.env, ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY']);

  const { snapshot, unknown } = parseBackup(readFileSync(file));
  if (unknown.length) console.log('Bỏ qua bảng không biết: ' + unknown.join(', '));

  const client = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.admin.listUsers({ page: 1, perPage: 2 });
  if (error) throw new Error('Không đọc được người dùng: ' + error.message.slice(0, 200));
  if (data.users.length !== 1) throw new Error(`Cần đúng 1 người dùng, có ${data.users.length}`);

  const db = supabaseRestoreDb(client);
  const r = await restore({ db, snapshot, ownerId: data.users[0]!.id, force });
  console.log(`Xong: ${r.tables} bảng, ${r.rows} dòng.`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((e) => {
    console.error('restore: ' + (e instanceof Error ? e.message : String(e)).slice(0, 300));
    process.exit(1);
  });
}
