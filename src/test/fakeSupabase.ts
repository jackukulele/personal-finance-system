/** Minimal in-memory stand-in for the supabase query builder (select/eq/in/order/limit/single). */
export type Tables = Record<string, Record<string, unknown>[]>;

export function makeFakeSupabase(tables: Tables) {
  return {
    from(name: string) {
      const filters: ((r: Record<string, unknown>) => boolean)[] = [];
      const rows = () => (tables[name] ?? []).filter((r) => filters.every((f) => f(r)));
      const q = {
        select: () => q,
        order: () => q,
        limit: () => q,
        eq(col: string, val: unknown) {
          filters.push((r) => r[col] === val);
          return q;
        },
        in(col: string, vals: unknown[]) {
          filters.push((r) => vals.includes(r[col]));
          return q;
        },
        maybeSingle: () => Promise.resolve({ data: rows()[0] ?? null, error: null }),
        single: () => Promise.resolve({ data: rows()[0] ?? null, error: null }),
        then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) =>
          Promise.resolve({ data: rows(), error: null }).then(res, rej),
      };
      return q;
    },
    rpc: () => Promise.resolve({ data: null, error: null }),
  };
}
