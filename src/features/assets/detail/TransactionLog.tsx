import { formatVnd, toNum } from '../../../domain/money';
import { fmtNum } from '../forms/fields';
import { TXN_KIND_LABEL, isQuantityAsset, type AssetRow } from '../assetRows';
import { useTransactions } from '../useAssets';

export function TransactionLog({ row }: { row: AssetRow }) {
  const q = useTransactions(row.id);
  const qty = (n: number) => (isQuantityAsset(row.assetType) ? fmtNum(n) : formatVnd(n));
  return (
    <section aria-label="Giao dịch" className="flex flex-col gap-1">
      <h2 className="font-semibold">Giao dịch</h2>
      {q.isPending && <p className="text-sm text-slate-500">Đang tải…</p>}
      {q.error && <p className="text-sm text-red-600">Không tải được giao dịch: {q.error.message}</p>}
      {q.data && q.data.length === 0 && <p className="text-sm text-slate-500">Chưa có giao dịch.</p>}
      <ul className="divide-y divide-slate-200 rounded border border-slate-200">
        {q.data?.map((t) => {
          const cash = toNum(t.cash);
          const fee = toNum(t.fee);
          return (
            <li key={t.id} className="flex flex-col gap-0.5 p-2 text-sm">
              <div className="flex justify-between gap-2">
                <span className="font-medium">{TXN_KIND_LABEL[t.kind] ?? t.kind}</span>
                <span className="text-slate-500">{t.occurred_on}</span>
              </div>
              <div className="flex justify-between gap-2 text-slate-700">
                <span>SL/số tiền: {qty(toNum(t.quantity))}</span>
                <span>{cash === 0 ? '' : `${cash > 0 ? '+' : ''}${formatVnd(cash)}`}</span>
              </div>
              {fee > 0 && <div className="text-slate-500">Phí: {formatVnd(fee)}</div>}
              {t.note && <div className="text-slate-500">{t.note}</div>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
