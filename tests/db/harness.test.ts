import { describe, expect, test } from 'vitest';
import { asAnon, asService, asUser, createTestDb } from './harness';

const U1 = '11111111-1111-1111-1111-111111111111';

describe('db harness', () => {
  test('auth.uid() returns the sub of the current user', async () => {
    const db = await createTestDb();
    const r = await asUser(db, { sub: U1, aal: 'aal2' }, (tx) =>
      tx.query<{ id: string }>('select auth.uid() as id'),
    );
    expect(r.rows[0].id).toBe(U1);
  });

  test('auth.jwt() returns the claims', async () => {
    const db = await createTestDb();
    const r = await asUser(db, { sub: U1, aal: 'aal1' }, (tx) =>
      tx.query<{ aal: string }>("select auth.jwt()->>'aal' as aal"),
    );
    expect(r.rows[0].aal).toBe('aal1');
  });

  test('auth.uid() is null without claims', async () => {
    const db = await createTestDb();
    const r = await asService(db, (tx) => tx.query<{ id: string | null }>('select auth.uid() as id'));
    expect(r.rows[0].id).toBeNull();
  });

  test('authenticated role cannot bypass RLS', async () => {
    const db = await createTestDb();
    await asService(db, async (tx) => {
      await tx.query('create table t_rls (id int, owner_id uuid)');
      await tx.query('alter table t_rls enable row level security');
      await tx.query('create policy deny_all on t_rls using (false)');
      await tx.query('create policy own on t_rls for insert with check (auth.uid() = owner_id)');
      await tx.query('grant select, insert on t_rls to authenticated');
      await tx.query('insert into t_rls values (1, $1)', [U1]);
    });
    const seen = await asUser(db, { sub: U1, aal: 'aal2' }, (tx) => tx.query('select * from t_rls'));
    expect(seen.rows).toHaveLength(0);
    const asSvc = await asService(db, (tx) => tx.query('select * from t_rls'));
    expect(asSvc.rows).toHaveLength(1);
    // WITH CHECK is enforced too: inserting a row for another owner fails
    await expect(
      asUser(db, { sub: U1, aal: 'aal2' }, (tx) =>
        tx.query('insert into t_rls values (2, $1)', ['22222222-2222-2222-2222-222222222222']),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  test('anon, authenticated and service_role roles exist', async () => {
    const db = await createTestDb();
    const r = await db.query<{ rolname: string }>(
      "select rolname from pg_roles where rolname in ('anon','authenticated','service_role') order by 1",
    );
    expect(r.rows.map((x) => x.rolname)).toEqual(['anon', 'authenticated', 'service_role']);
  });

  test('role and claims do not leak after asUser returns', async () => {
    const db = await createTestDb();
    await asUser(db, { sub: U1, aal: 'aal2' }, (tx) => tx.query('select 1'));
    const r = await asService(db, (tx) =>
      tx.query<{ u: string; id: string | null }>('select current_user as u, auth.uid() as id'),
    );
    expect(r.rows[0].u).not.toBe('authenticated');
    expect(r.rows[0].id).toBeNull();
  });

  test('asAnon runs as anon with no claims', async () => {
    const db = await createTestDb();
    const r = await asAnon(db, (tx) =>
      tx.query<{ u: string; id: string | null }>('select current_user as u, auth.uid() as id'),
    );
    expect(r.rows[0]).toEqual({ u: 'anon', id: null });
  });
});
