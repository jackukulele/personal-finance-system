import { describe, expect, test } from 'vitest';
import { runDaily, type DailyDeps } from './daily';
import type { DriveApi, SheetsApi } from './lib/google';
import type { Db } from './lib/supabaseAdmin';

const SECRET = 'srv-role-key-0123456789';

function makeDeps(over: Partial<DailyDeps> = {}) {
  const runs: { job: string; ok: boolean; detail: string | null }[] = [];
  const logs: string[] = [];
  const uploads: string[] = [];
  const db: Db = {
    async page(table) {
      return table === 'positions' ? [{ id: 'p1', code: 'TK-0001', note: 'SENSITIVE-NOTE' }] : [];
    },
    async insertJobRun(run) {
      runs.push(run);
    },
  };
  const drive: DriveApi = {
    async createFolder() {
      return 'folder-new';
    },
    async listFiles() {
      return [];
    },
    async uploadFile(_f, name) {
      uploads.push(name);
      return 'f1';
    },
    async deleteFile() {},
  };
  const sheets: SheetsApi = {
    async createSpreadsheet() {
      return 'sheet-new';
    },
    async writeTab() {},
  };
  const deps: DailyDeps = {
    db,
    drive,
    sheets,
    env: { DRIVE_FOLDER_ID: 'F', SHEET_ID: 'S', SUPABASE_SERVICE_ROLE_KEY: SECRET },
    now: new Date('2026-03-05T20:00:00Z'),
    log: (m) => logs.push(m),
    ...over,
  };
  return { deps, runs, logs, uploads };
}

describe('runDaily', () => {
  test('success: heartbeat and both steps recorded ok, exit code 0', async () => {
    const { deps, runs, uploads } = makeDeps();
    expect(await runDaily(deps)).toBe(0);
    expect(runs.map((r) => [r.job, r.ok])).toEqual([
      ['heartbeat', true],
      ['read_tables', true],
      ['backup', true],
      ['mirror_sheet', true],
    ]);
    expect(uploads).toEqual(['backup-2026-03-06.json.gz']);
  });

  test('daily exits with code 1 and records job_runs.ok=false when supabase is unreachable', async () => {
    const runs: { job: string; ok: boolean; detail: string | null }[] = [];
    const unreachable: Db = {
      async page() {
        throw new Error('fetch failed');
      },
      async insertJobRun(run) {
        runs.push(run); // the attempt is made even though the real write would also fail
        throw new Error('fetch failed');
      },
    };
    const { deps, uploads } = makeDeps({ db: unreachable });
    expect(await runDaily(deps)).toBe(1);
    expect(runs.some((r) => r.ok === false)).toBe(true);
    expect(uploads).toEqual([]);
  });

  test('a failing step is recorded ok=false with exit code 1 but later steps still run', async () => {
    const { deps, runs } = makeDeps();
    deps.drive.uploadFile = async () => {
      throw new Error('quota exceeded');
    };
    expect(await runDaily(deps)).toBe(1);
    expect(runs.find((r) => r.job === 'backup')).toMatchObject({ ok: false, detail: expect.stringContaining('quota') });
    expect(runs.find((r) => r.job === 'mirror_sheet')?.ok).toBe(true);
  });

  test('creates the folder and sheet on first run and reports their ids', async () => {
    const { deps, runs, logs } = makeDeps();
    deps.env = { ...deps.env, DRIVE_FOLDER_ID: '', SHEET_ID: '' };
    expect(await runDaily(deps)).toBe(0);
    expect(logs.join('\n')).toContain('folder-new');
    expect(logs.join('\n')).toContain('sheet-new');
    expect(runs.find((r) => r.job === 'backup')?.detail).toContain('folder-new');
  });

  test('records and logs a newly created sheet id even when writing the tabs then fails', async () => {
    const { deps, runs, logs } = makeDeps();
    deps.env = { ...deps.env, SHEET_ID: '' };
    deps.sheets.writeTab = async () => {
      throw new Error('rate limited');
    };
    expect(await runDaily(deps)).toBe(1);
    expect(logs.join(' ')).toContain('SHEET_ID=sheet-new');
    expect(runs.find((r) => r.job === 'mirror_sheet_created')).toMatchObject({
      ok: true,
      detail: expect.stringContaining('sheet-new'),
    });
    expect(runs.find((r) => r.job === 'mirror_sheet')).toMatchObject({ ok: false, detail: expect.stringContaining('rate limited') });
  });

  test('never logs secrets or row contents, even from error messages', async () => {
    const { deps, runs, logs } = makeDeps();
    deps.drive.uploadFile = async () => {
      throw new Error(`boom with ${SECRET}`);
    };
    await runDaily(deps);
    const all = logs.join('\n') + JSON.stringify(runs);
    expect(all).not.toContain(SECRET);
    expect(all).not.toContain('SENSITIVE-NOTE');
  });
});
