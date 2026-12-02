import { gzipSync } from 'node:zlib';
import { todayVN } from '../src/domain/dates';
import type { DriveApi } from './lib/google';
import type { Snapshot } from './lib/supabaseAdmin';

export const KEEP_BACKUPS = 30;
const NAME_RE = /^backup-(\d{4}-\d{2}-\d{2})\.json\.gz$/;

/** Id các bản sao lưu cần xoá: giữ `keep` bản mới nhất theo ngày trong tên; file lạ không bao giờ bị chọn. */
export function selectBackupsToDelete(files: { id: string; name: string }[], keep = KEEP_BACKUPS): string[] {
  const dated = files.flatMap((f) => {
    const m = NAME_RE.exec(f.name);
    return m ? [{ id: f.id, date: m[1]! }] : [];
  });
  dated.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  return dated.slice(keep).map((f) => f.id);
}

/** Nén toàn bộ dữ liệu thành backup-YYYY-MM-DD.json.gz, tải lên Drive, rồi mới dọn bản cũ. */
export async function backup(opts: {
  snapshot: Snapshot;
  drive: DriveApi;
  folderId: string;
  now?: Date;
}): Promise<{ name: string; tables: number; rows: number; deleted: number }> {
  const now = opts.now ?? new Date();
  const name = `backup-${todayVN(now)}.json.gz`;
  const payload = { generated_at: now.toISOString(), tables: opts.snapshot };
  const bytes = gzipSync(Buffer.from(JSON.stringify(payload), 'utf8'));
  await opts.drive.uploadFile(opts.folderId, name, bytes, 'application/gzip');

  const toDelete = selectBackupsToDelete(await opts.drive.listFiles(opts.folderId));
  for (const id of toDelete) await opts.drive.deleteFile(id);

  const lists = Object.values(opts.snapshot);
  return { name, tables: lists.length, rows: lists.reduce((n, r) => n + r.length, 0), deleted: toDelete.length };
}
