import { PGlite, type Transaction } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const migrationsDir = join(here, '..', '..', 'supabase', 'migrations');

export type TestUser = { sub: string; aal: 'aal1' | 'aal2' };

async function buildTemplate(): Promise<Blob | File> {
  const db = new PGlite();
  try {
    await db.exec(readFileSync(join(here, 'auth-stubs.sql'), 'utf8'));
    const files = readdirSync(migrationsDir)
      .filter((f) => f.endsWith('.sql'))
      .sort();
    for (const f of files) {
      try {
        await db.exec(readFileSync(join(migrationsDir, f), 'utf8'));
      } catch (e) {
        throw new Error(`migration ${f} failed: ${(e as Error).message}`, { cause: e });
      }
    }
    return await db.dumpDataDir('none');
  } finally {
    await db.close();
  }
}

// Migrated data dir, built once per worker module instance. Each test still
// gets its own isolated PGlite loaded from this immutable snapshot.
let template: Promise<Blob | File> | undefined;

/** Fresh isolated in-memory DB: auth stubs + every migration (via a per-worker migrated template). */
export async function createTestDb(): Promise<PGlite> {
  template ??= buildTemplate().catch((e) => {
    template = undefined; // don't cache a failure
    throw e;
  });
  const db = new PGlite({ loadDataDir: await template });
  opened.add(db);
  return db;
}

const opened = new Set<PGlite>();

/** Close every DB handed out by createTestDb (called after each test). */
export async function closeTestDbs(): Promise<void> {
  const dbs = [...opened];
  opened.clear();
  await Promise.all(dbs.map((d) => d.close().catch(() => {})));
}

/** Run fn in a transaction as an authenticated Supabase user (RLS applies). */
export function asUser<T>(
  db: PGlite,
  user: TestUser,
  fn: (tx: Transaction) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.query('set local role authenticated');
    await tx.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ sub: user.sub, aal: user.aal, role: 'authenticated' }),
    ]);
    return fn(tx);
  });
}

/** Run fn in a transaction as superuser (bypasses RLS; for seeding). */
export function asService<T>(db: PGlite, fn: (tx: Transaction) => Promise<T>): Promise<T> {
  return db.transaction(fn);
}

/** Run fn in a transaction as the unauthenticated `anon` role (no claims). */
export function asAnon<T>(db: PGlite, fn: (tx: Transaction) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.query('set local role anon');
    return fn(tx);
  });
}
