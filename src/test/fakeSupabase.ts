/** Minimal in-memory stand-in for the supabase query builder (select/eq/in/order/limit/single). */
export type Tables = Record<string, Record<string, unknown>[]>;

export function makeFakeSupabase(tables: Tables) {
  return {
    from(name: string) {
      const filters: ((r: Record<string, unknown>) => boolean)[] = [];
      let win: [number, number] | null = null;
      const rows = () => {
        const r = (tables[name] ?? []).filter((x) => filters.every((f) => f(x)));
        return win ? r.slice(win[0], win[1] + 1) : r;
      };
      const q = {
        select: () => q,
        order: () => q,
        limit: () => q,
        range(from: number, to: number) {
          win = [from, to];
          return q;
        },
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
