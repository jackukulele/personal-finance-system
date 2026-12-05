import { Link, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useAsset, useAssets } from './useAssets';
import { ActionButtons } from './detail/ActionButtons';
import { DetailFields } from './detail/DetailFields';
import { LineageSection } from './detail/LineageSection';
import { TransactionLog } from './detail/TransactionLog';

export function AssetDetailPage() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const { row, isPending, error } = useAsset(id);
  // Số CCQ đang giữ của tiểu khoản (bán/chuyển két) tính từ mọi lô đang mở.
  const needsLots = row?.status === 'open' && row.assetType === 'fund_lot';
  const lots = useAssets(false, needsLots);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['positions'] });
    void qc.invalidateQueries({ queryKey: ['transactions'] });
  };

  return (
    <section className="flex flex-col gap-4">
      <Link to="/" className="inline-flex min-h-11 items-center text-sm text-blue-700 underline">
        ← Danh sách tài sản
      </Link>
      {isPending && <p className="text-slate-500">Đang tải…</p>}
      {error && <p className="text-red-600">Không tải được tài sản: {error.message}</p>}
      {!isPending && !error && !row && <p className="text-slate-500">Không tìm thấy tài sản.</p>}
      {row && (
        <>
          <h1 className="text-xl font-semibold">{row.code}</h1>
          <DetailFields row={row} />
          <ActionButtons row={row} openRows={lots.rows ?? []} onDone={refresh} />
          <LineageSection id={row.id} code={row.code} />
          <TransactionLog row={row} />
        </>
      )}
    </section>
  );
}
