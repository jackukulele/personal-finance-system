import { pathToFileURL } from 'node:url';
import { backup } from './backup';
import { createDrive, createOAuthClient, createSheets, type DriveApi, type SheetsApi } from './lib/google';
import { createSupabaseDb, readSnapshot, requireEnv, type Db, type Snapshot } from './lib/supabaseAdmin';
import { mirrorSheet } from './mirrorSheet';

export type DailyDeps = {
  db: Db;
  drive: DriveApi;
  sheets: SheetsApi;
  env: Record<string, string | undefined>;
  now?: Date;
  log?: (message: string) => void;
};

const SECRET_ENV = [
  'SUPABASE_SERVICE_ROLE_KEY',
  'GOOGLE_CLIENT_SECRET',
  'GOOGLE_REFRESH_TOKEN',
  'GOOGLE_CLIENT_ID',
  'SUPABASE_URL',
];

/** Thông điệp lỗi đã gỡ giá trị bí mật và cắt ngắn; không bao giờ kèm nội dung dòng dữ liệu. */
function safeMessage(e: unknown, env: DailyDeps['env']): string {
  let msg = e instanceof Error ? e.message : String(e);
  for (const k of SECRET_ENV) {
    const v = env[k];
    if (v) msg = msg.split(v).join('***');
  }
  return msg.slice(0, 300);
}

/**
 * Chạy heartbeat, sao lưu Drive, bản sao Sheet. Mỗi bước ghi một dòng job_runs; bước lỗi ghi ok=false
 * nhưng các bước còn lại vẫn chạy. Trả về mã thoát: 0 nếu mọi bước ok, 1 nếu có bước lỗi.
 */
export async function runDaily(deps: DailyDeps): Promise<number> {
  const { db, drive, sheets, env } = deps;
  const log = deps.log ?? ((m: string) => console.log(m));
  let failed = false;

  async function record(job: string, ok: boolean, detail: string | null): Promise<void> {
    try {
      await db.insertJobRun({ job, ok, detail });
    } catch (e) {
      failed = true; // không ghi được thì ít nhất workflow phải đỏ để GitHub gửi email
      log(`job_runs: không ghi được dòng "${job}": ${safeMessage(e, env)}`);
    }
  }

  async function step<T>(job: string, fn: () => Promise<T>, describe: (r: T) => string): Promise<T | null> {
    try {
      const r = await fn();
      const detail = describe(r);
      log(`${job}: ok (${detail})`);
      await record(job, true, detail);
      return r;
    } catch (e) {
      failed = true;
      const msg = safeMessage(e, env);
      log(`${job}: LỖI ${msg}`);
      await record(job, false, msg);
      return null;
    }
  }

  await step('heartbeat', async () => undefined, () => 'alive');

  const snapshot: Snapshot | null = await step('read_tables', () => readSnapshot(db), (s) => {
    const lists = Object.values(s);
    return `${lists.length} tables, ${lists.reduce((n, r) => n + r.length, 0)} rows`;
  });
  if (!snapshot) return 1;

  let folderId = env.DRIVE_FOLDER_ID ?? '';
  let createdFolder = false;
  await step(
    'backup',
    async () => {
      if (!folderId) {
        folderId = await drive.createFolder('Sao luu tai chinh');
        createdFolder = true;
      }
      return backup({ snapshot, drive, folderId, now: deps.now });
    },
    (r) =>
      `${r.name}, ${r.tables} tables, ${r.rows} rows, ${r.deleted} pruned` +
      (createdFolder ? `; created DRIVE_FOLDER_ID=${folderId}` : ''),
  );
  if (createdFolder) log(`Đã tạo thư mục Drive. Hãy lưu DRIVE_FOLDER_ID=${folderId} vào GitHub Secrets.`);

  await step(
    'mirror_sheet',
    () =>
      mirrorSheet({
        snapshot,
        sheets,
        sheetId: env.SHEET_ID,
        now: deps.now,
        // Ghi lại id ngay khi tạo, kể cả khi bước ghi tab sau đó lỗi (không để Sheet mồ côi không rõ id).
        onCreated: async (id) => {
          log(`Đã tạo Google Sheet. Hãy lưu SHEET_ID=${id} vào GitHub Secrets.`);
          await record('mirror_sheet_created', true, `created SHEET_ID=${id}`);
        },
      }),
    (r) => `${r.tabs} tabs` + (r.created ? `; created SHEET_ID=${r.sheetId}` : ''),
  );

  return failed ? 1 : 0;
}

async function main(): Promise<void> {
  const env = process.env;
  let code: number;
  try {
    requireEnv(env, [
      'SUPABASE_URL',
      'SUPABASE_SERVICE_ROLE_KEY',
      'GOOGLE_CLIENT_ID',
      'GOOGLE_CLIENT_SECRET',
      'GOOGLE_REFRESH_TOKEN',
    ]);
    const db = createSupabaseDb(env);
    const auth = createOAuthClient(env);
    code = await runDaily({ db, drive: createDrive(auth), sheets: createSheets(auth), env });
  } catch (e) {
    console.error('daily: không khởi động được: ' + safeMessage(e, env));
    code = 1;
  }
  process.exit(code);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) void main();
