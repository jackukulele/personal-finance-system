import { formatVnd } from '../../domain/money';
import { fmtNum } from './forms/fields';
import { isQuantityAsset, type AssetRow } from './assetRows';

/** Giá trị hiện tại + ngày giá + nhãn "giá cũ". Vị thế đã đóng không có giá trị: "—". */
export function ValueCell({ row, testId }: { row: AssetRow; testId: string }) {
  const v = row.valuation;
  if (row.status !== 'open' || !v) {
    return (
      <span data-testid={testId} className="text-slate-500">
        —
      </span>
    );
  }
  return (
    <span data-testid={testId}>
      <span className="font-medium">{formatVnd(v.value)}</span>
      {v.priceDate && <span className="ml-1 text-xs text-slate-500">giá ngày {v.priceDate}</span>}
      {v.stale && (
        <span className="ml-1 rounded bg-amber-100 px-1 text-xs text-amber-800">giá cũ</span>
      )}
    </span>
  );
}

/** Số còn lại: VND cho tiết kiệm/CCTG, số lượng + đơn vị cho vàng/quỹ. */
export function remainingText(row: AssetRow): string {
  if (!isQuantityAsset(row.assetType)) return formatVnd(row.remaining);
  const unit = row.assetType === 'fund_lot' ? 'CCQ' : (row.unit ?? '');
  return `${fmtNum(row.remaining)} ${unit}`.trim();
}
