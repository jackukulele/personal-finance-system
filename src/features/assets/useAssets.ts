import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { translateError } from '../../lib/api';
import { fetchAll } from '../../lib/fetchAll';
import { toNum } from '../../domain/money';
import { todayVN } from '../../domain/dates';
import type { RateRow } from '../../domain/cd';
import type { Quote } from '../../domain/valuation';
import { useCatalog } from '../catalogs/useCatalog';
import { useSubAccounts } from '../funds/useSubAccounts';
import {
  POSITION_SELECT,
  buildAssetRow,
  type AssetContext,
  type AssetRow,
  type RawPosition,
} from './assetRows';

function fail(e: { message: string }): never {
  throw new Error(translateError(e.message));
}

function useQuotes() {
  return useQuery({
    queryKey: ['prices', 'latest'],
    queryFn: async (): Promise<Quote[]> => {
      const { data, error } = await supabase
        .from('latest_prices')
        .select('price_key, on_date, unit, buy_price');
      if (error) fail(error);
      return (data ?? []).map((r: Record<string, unknown>) => ({
        priceKey: String(r.price_key),
        onDate: String(r.on_date),
        unit: String(r.unit),
        buyPrice: toNum(r.buy_price as string | number),
      }));
    },
  });
}

function useRateRows() {
  return useQuery({
    queryKey: ['rate_table_rows', 'all'],
    queryFn: async (): Promise<Map<string, RateRow[]>> => {
      const { data, error } = await supabase
        .from('rate_table_rows')
        .select('table_id, unit, from_n, to_n, annual_rate');
      if (error) fail(error);
      const map = new Map<string, RateRow[]>();
      for (const r of (data ?? []) as Record<string, unknown>[]) {
        const id = String(r.table_id);
        const list = map.get(id) ?? [];
        list.push({
          unit: r.unit as RateRow['unit'],
          fromN: Number(r.from_n),
          toN: Number(r.to_n),
          annualRate: toNum(r.annual_rate as string | number),
        });
        map.set(id, list);
      }
      return map;
    },
  });
}

/** Danh mục (tên), tiểu khoản, giá và bảng lãi: mọi thứ cần để dựng/định giá AssetRow. */
export function useAssetContext() {
  const person = useCatalog('person');
  const purpose = useCatalog('purpose');
  const platform = useCatalog('platform');
  const institution = useCatalog('institution');
  const subs = useSubAccounts();
  const quotes = useQuotes();
  const rates = useRateRows();
  const all = [person, purpose, platform, institution, subs, quotes, rates];
  const error = all.find((q) => q.error)?.error ?? null;
  const ready = all.every((q) => q.data !== undefined);

  const ctx = useMemo<AssetContext | undefined>(() => {
    if (!ready) return undefined;
    const names = new Map<string, string>();
    const testIds = new Set<string>();
    for (const list of [person.data, purpose.data, platform.data, institution.data]) {
      for (const i of list ?? []) {
        names.set(i.id, i.name);
        if (i.is_test) testIds.add(i.id);
      }
    }
    return {
      names,
      testIds,
      subAccounts: new Map((subs.data ?? []).map((s) => [s.id, s.name])),
      quotes: quotes.data ?? [],
      rateRows: rates.data ?? new Map(),
      today: todayVN(),
    };
  }, [ready, person.data, purpose.data, platform.data, institution.data, subs.data, quotes.data, rates.data]);

  return {
    ctx,
    error: error as Error | null,
    catalogs: {
      person: person.data ?? [],
      purpose: purpose.data ?? [],
      platform: platform.data ?? [],
      subAccounts: subs.data ?? [],
    },
  };
}

function useBuilt(raw: RawPosition[] | undefined, ctx: AssetContext | undefined) {
  return useMemo(
    () => (raw && ctx ? raw.map((p) => buildAssetRow(p, ctx)) : undefined),
    [raw, ctx],
  );
}

/** Tất cả vị thế đang mở; kèm đã đóng khi includeClosed. */
export function useAssets(includeClosed: boolean, enabled = true) {
  const c = useAssetContext();
  const q = useQuery({
    queryKey: ['positions', 'list', includeClosed],
    enabled,
    queryFn: async (): Promise<RawPosition[]> => {
      return fetchAll<RawPosition>((from, to) => {
        let req = supabase.from('positions').select(POSITION_SELECT);
        if (!includeClosed) req = req.eq('status', 'open');
        return req.order('opened_on', { ascending: false }).order('id').range(from, to);
      });
    },
  });
  const rows = useBuilt(q.data, c.ctx);
  return {
    rows: rows as AssetRow[] | undefined,
    isPending: !rows && !q.error && !c.error,
    error: (q.error ?? c.error) as Error | null,
    catalogs: c.catalogs,
  };
}

/** Một vị thế theo id (kể cả đã đóng). */
export function useAsset(id: string) {
  const c = useAssetContext();
  const q = useQuery({
    queryKey: ['positions', 'one', id],
    queryFn: async (): Promise<RawPosition | null> => {
      const { data, error } = await supabase
        .from('positions')
        .select(POSITION_SELECT)
        .eq('id', id)
        .maybeSingle();
      if (error) fail(error);
      return (data ?? null) as unknown as RawPosition | null;
    },
  });
  const rows = useBuilt(q.data ? [q.data] : q.data === null ? [] : undefined, c.ctx);
  return {
    row: rows?.[0] ?? null,
    isPending: !rows && !q.error && !c.error,
    error: (q.error ?? c.error) as Error | null,
  };
}

export type LineageNode = { id: string; code: string; parent_id: string | null };

/** id/code/parent_id của mọi vị thế, đủ để đi ngược lên gốc và liệt kê con. */
export function useLineageIndex() {
  return useQuery({
    queryKey: ['positions', 'lineage'],
    queryFn: async (): Promise<LineageNode[]> => {
      return fetchAll<LineageNode>((from, to) =>
        supabase.from('positions').select('id, code, parent_id').order('id').range(from, to),
      );
    },
  });
}

export type TxnRow = {
  id: string;
  kind: string;
  occurred_on: string;
  quantity: number | string;
  cash: number | string;
  fee: number | string;
  note: string | null;
};

export function useTransactions(positionId: string) {
  return useQuery({
    queryKey: ['transactions', positionId],
    queryFn: async (): Promise<TxnRow[]> => {
      return fetchAll<TxnRow>((from, to) =>
        supabase
          .from('transactions')
          .select('id, kind, occurred_on, quantity, cash, fee, note')
          .eq('position_id', positionId)
          .order('occurred_on', { ascending: true })
          .order('created_at', { ascending: true })
          .order('id')
          .range(from, to),
      );
    },
  });
}
