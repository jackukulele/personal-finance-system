import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { api, translateError } from '../../lib/api';
import { parseQuantity, parseVnd } from '../../domain/money';
import { todayVN } from '../../domain/dates';

type Unit = 'luong' | 'chi' | 'gram' | 'kg' | 'unit';
type PriceRow = {
  id: string;
  price_key: string;
  on_date: string;
  unit: Unit;
  buy_price: number | string;
  sell_price: number | string | null;
};

const UNIT_LABELS: Record<Unit, string> = {
  luong: 'lượng',
  chi: 'chỉ',
  gram: 'gram',
  kg: 'kg',
  unit: 'CCQ',
};

/** Tiền kim loại: số nguyên VND; giá CCQ (unit): tối đa 4 chữ số thập phân. */
const money = (v: number | string, unit: Unit) =>
  unit === 'unit'
    ? Number(v).toLocaleString('vi-VN', { maximumFractionDigits: 4 })
    : Math.round(Number(v)).toLocaleString('vi-VN');

function parsePrice(s: string, unit: Unit): number {
  if (unit !== 'unit') return parseVnd(s);
  const t = s.trim();
  const dec = /,(\d+)$/.exec(t);
  if (dec && dec[1].length > 4) throw new Error('Giá tối đa 4 chữ số thập phân');
  return parseQuantity(t);
}

export function ManualPricesPage() {
  const qc = useQueryClient();
  const prices = useQuery({
    queryKey: ['prices'],
    queryFn: async (): Promise<PriceRow[]> => {
      const { data, error } = await supabase
        .from('prices')
        .select('id, price_key, on_date, unit, buy_price, sell_price')
        .order('on_date', { ascending: false });
      if (error) throw new Error(translateError(error.message));
      return (data ?? []) as PriceRow[];
    },
  });

  const [priceKey, setPriceKey] = useState('');
  const [onDate, setOnDate] = useState(todayVN());
  const [unit, setUnit] = useState<Unit>('luong');
  const [buy, setBuy] = useState('');
  const [sell, setSell] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: api.upsertManualPrice,
    onSuccess: async () => {
      setBuy('');
      setSell('');
      await qc.invalidateQueries({ queryKey: ['prices'] });
    },
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    try {
      const key = priceKey.trim();
      if (!key) throw new Error('Cần nhập mã giá');
      const buyPrice = parsePrice(buy, unit);
      const sellPrice = sell.trim() === '' ? null : parsePrice(sell, unit);
      if (buyPrice <= 0) throw new Error('Giá mua phải lớn hơn 0');
      if (sellPrice !== null && sellPrice <= 0) throw new Error('Giá bán phải lớn hơn 0');
      save.mutate({ priceKey: key, onDate, unit, buyPrice, sellPrice });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : String(err));
    }
  }

  // Nhóm theo price_key; danh sách đã sắp ngày giảm dần nên 5 dòng đầu là gần nhất.
  const groups = new Map<string, PriceRow[]>();
  for (const p of prices.data ?? []) {
    const g = groups.get(p.price_key) ?? [];
    if (g.length < 5) g.push(p);
    groups.set(p.price_key, g);
  }

  const input = 'min-h-11 w-full rounded border border-slate-300 p-2 text-base';
  const error = formError ?? save.error?.message ?? null;

  return (
    <section>
      <h1 className="text-xl font-semibold">Giá</h1>
      <form onSubmit={onSubmit} className="mt-3 flex flex-col gap-3">
        <label className="flex flex-col gap-1 text-sm">
          Mã giá
          <input
            value={priceKey}
            onChange={(e) => setPriceKey(e.target.value)}
            placeholder="vd SJC, VCBF-BCF"
            className={input}
          />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1 text-sm">
            Ngày
            <input type="date" value={onDate} onChange={(e) => setOnDate(e.target.value)} className={input} />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Đơn vị
            <select value={unit} onChange={(e) => setUnit(e.target.value as Unit)} className={input}>
              {(Object.keys(UNIT_LABELS) as Unit[]).map((u) => (
                <option key={u} value={u}>
                  {UNIT_LABELS[u]}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Giá mua
            <input inputMode="numeric" value={buy} onChange={(e) => setBuy(e.target.value)} className={input} />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Giá bán (không bắt buộc)
            <input inputMode="numeric" value={sell} onChange={(e) => setSell(e.target.value)} className={input} />
          </label>
        </div>
        {error && (
          <p role="alert" className="text-sm text-red-600">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={save.isPending}
          className="min-h-11 rounded bg-slate-900 text-white disabled:opacity-50"
        >
          Lưu giá
        </button>
      </form>

      <h2 className="mt-6 text-lg font-semibold">Giá gần đây</h2>
      {prices.isPending && <p className="mt-2 text-slate-500">Đang tải…</p>}
      {prices.error && (
        <p role="alert" className="mt-2 text-red-600">
          {prices.error.message}
        </p>
      )}
      {!prices.isPending && groups.size === 0 && (
        <p className="mt-2 text-sm text-slate-500">Chưa có giá nào</p>
      )}
      {[...groups.entries()].map(([key, rows]) => (
        <div key={key} className="mt-3">
          <h3 className="font-medium">{key}</h3>
          <ul className="divide-y divide-slate-200 rounded border border-slate-200 text-sm">
            {rows.map((p) => (
              <li key={p.id} className="flex justify-between gap-2 p-2">
                <span>{p.on_date}</span>
                <span>
                  mua {money(p.buy_price, p.unit)}
                  {p.sell_price !== null && ` / bán ${money(p.sell_price, p.unit)}`} ₫/{UNIT_LABELS[p.unit]}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
