import { PGlite, type Transaction } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const migrationsDir = join(here, '..', '..', 'supabase', 'migrations');

export type TestUser = { sub: string; aal: 'aal1' | 'aal2' };

/** Fresh in-memory DB: auth stubs first, then every migration in filename order. */
export async function createTestDb(): Promise<PGlite> {
  const db = new PGlite();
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
  return db;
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
