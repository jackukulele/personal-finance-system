import { gunzipSync } from 'node:zlib';
import { describe, expect, test } from 'vitest';
import { backup, selectBackupsToDelete } from './backup';
import type { DriveApi, DriveFile } from './lib/google';
import { PAGE_SIZE, fetchAllRows, type Db, type Snapshot } from './lib/supabaseAdmin';

const day = (i: number) => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);

function fakeDrive(initial: DriveFile[] = []) {
  const files = [...initial];
  const uploads: { folderId: string; name: string; bytes: Uint8Array; mime: string }[] = [];
  const deleted: string[] = [];
  const drive: DriveApi = {
    async createFolder() {
      return 'folder-new';
    },
    async listFiles() {
      return [...files];
    },
    async uploadFile(folderId, name, bytes, mime) {
      uploads.push({ folderId, name, bytes, mime });
      files.push({ id: 'up-' + uploads.length, name });
      return 'up-' + uploads.length;
    },
    async deleteFile(id) {
      deleted.push(id);
    },
  };
  return { drive, uploads, deleted };
}

describe('selectBackupsToDelete', () => {
  test('keeps the 30 newest by date in the name', () => {
    const files = Array.from({ length: 32 }, (_, i) => ({ id: String(i), name: `backup-${day(i)}.json.gz` })).reverse();
    expect(selectBackupsToDelete(files)).toEqual(['1', '0']);
  });

  test('never selects files that are not backups, and honours keep', () => {
    const files = [
      { id: 'a', name: 'backup-2026-01-01.json.gz' },
      { id: 'b', name: 'backup-2026-01-02.json.gz' },
      { id: 'c', name: 'notes.txt' },
      { id: 'd', name: 'backup-2026-01-03.json.gz' },
    ];
    expect(selectBackupsToDelete(files, 2)).toEqual(['a']);
    expect(selectBackupsToDelete(files)).toEqual([]);
  });
});

describe('fetchAllRows', () => {
  test('pages past the 1000-row cap until a short page', async () => {
    const total = PAGE_SIZE + 5;
    const calls: [number, number][] = [];
    const db: Db = {
      async page(_t, from, to) {
        calls.push([from, to]);
        const n = Math.max(0, Math.min(to + 1, total) - from);
        return Array.from({ length: n }, (_, i) => ({ id: from + i }));
      },
      async insertJobRun() {},
    };
    const rows = await fetchAllRows(db, 'positions');
    expect(rows).toHaveLength(total);
    expect(calls).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
  });
});

describe('backup', () => {
  const snapshot: Snapshot = { positions: [{ id: 'p1', code: 'TK-0001' }], prices: [] };
  const now = new Date('2026-03-05T20:00:00Z'); // 03:00 on 2026-03-06 in Vietnam

  test('uploads a gzip of every table named by the Vietnam date', async () => {
    const { drive, uploads } = fakeDrive();
    const r = await backup({ snapshot, drive, folderId: 'F', now });
    expect(uploads).toHaveLength(1);
    expect(uploads[0]!.folderId).toBe('F');
    expect(uploads[0]!.name).toBe('backup-2026-03-06.json.gz');
    const parsed = JSON.parse(gunzipSync(uploads[0]!.bytes).toString('utf8'));
    expect(parsed.tables).toEqual(snapshot);
    expect(r).toMatchObject({ name: 'backup-2026-03-06.json.gz', rows: 1 });
  });

  test('prunes old backups only after a successful upload', async () => {
    const old = Array.from({ length: 31 }, (_, i) => ({ id: 'o' + i, name: `backup-${day(i)}.json.gz` }));
    const ok = fakeDrive(old);
    const r = await backup({ snapshot, drive: ok.drive, folderId: 'F', now });
    expect(ok.deleted).toEqual(['o1', 'o0']);
    expect(r.deleted).toBe(2);

    const bad = fakeDrive(old);
    bad.drive.uploadFile = async () => {
      throw new Error('quota');
    };
    await expect(backup({ snapshot, drive: bad.drive, folderId: 'F', now })).rejects.toThrow('quota');
    expect(bad.deleted).toEqual([]);
  });
});
