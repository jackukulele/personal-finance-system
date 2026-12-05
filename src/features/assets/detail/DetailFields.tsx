import type { ReactNode } from 'react';
import { formatVnd } from '../../../domain/money';
import { MaskedField } from '../../../components/MaskedField';
import { ASSET_TYPE_LABEL, CLOSE_REASON_LABEL, isQuantityAsset, type AssetRow } from '../assetRows';
import { ValueCell, remainingText } from '../ValueCell';
import { fmtNum } from '../forms/fields';

const MODE_LABEL: Record<string, string> = {
  postpaid: 'Trả lãi cuối kỳ',
  prepaid_spent: 'Trả lãi trước (đã chi)',
  prepaid_subbook: 'Trả lãi trước (sổ con)',
};

function Item({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col">
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="break-words">{children}</dd>
    </div>
  );
}

/** Thông tin chi tiết. Vị thế đã đóng: không hiện giá vốn / còn lại (đã cũ), giá trị là "—". */
export function DetailFields({ row }: { row: AssetRow }) {
  const open = row.status === 'open';
  const qtyAsset = isQuantityAsset(row.assetType);
  const text = (v: string | null) => v ?? '—';
  return (
    <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
      <Item label="Loại">{ASSET_TYPE_LABEL[row.assetType]}</Item>
      <Item label="Trạng thái">
        {row.statusLabel}
        {!open && ` (${(row.closeReason && CLOSE_REASON_LABEL[row.closeReason]) ?? 'đã đóng'}, ${row.closedOn ?? '—'})`}
      </Item>
      <Item label="Ngày mở">{row.openedOn}</Item>
      {row.maturityOn && <Item label="Ngày đáo hạn">{row.maturityOn}</Item>}
      {row.termMonths !== null && <Item label="Kỳ hạn">{row.termMonths} tháng</Item>}
      {row.annualRate !== null && (
        <Item label="Lãi suất">{String(Math.round(row.annualRate * 100000) / 1000).replace('.', ',')}%/năm</Item>
      )}
      {row.interestMode && <Item label="Hình thức trả lãi">{MODE_LABEL[row.interestMode]}</Item>}
      <Item label={qtyAsset ? 'Số lượng ban đầu' : 'Tiền gốc ban đầu'}>
        {qtyAsset ? fmtNum(row.amount) : formatVnd(row.amount)}
      </Item>
      {open && <Item label="Còn lại">{remainingText(row)}</Item>}
      {open && <Item label="Giá vốn phần còn lại">{formatVnd(row.cost)}</Item>}
      <Item label="Giá trị hiện tại">
        <ValueCell row={row} testId="current-value" />
      </Item>
      <Item label="Chủ sở hữu pháp lý">{text(row.legalOwner)}</Item>
      <Item label="Chủ sở hữu thực">{text(row.realOwner)}</Item>
      <Item label="Người quản lý">{text(row.manager)}</Item>
      <Item label="Mục đích">{text(row.purpose)}</Item>
      <Item label="Nơi mua / nền tảng">{text(row.platform)}</Item>
      {row.institution && <Item label="Ngân hàng / tổ chức">{row.institution}</Item>}
      {row.product && <Item label="Sản phẩm">{row.product}</Item>}
      {row.fundCode && <Item label="Mã quỹ">{row.fundCode}</Item>}
      {row.subAccount && <Item label="Tiểu khoản">{row.subAccount}</Item>}
      <Item label="Số tài khoản">
        <MaskedField value={row.accountNo} />
      </Item>
      <Item label="Số hợp đồng">
        <MaskedField value={row.contractNo} />
      </Item>
      <Item label="Mã giao dịch">
        <MaskedField value={row.platformTxnRef} />
      </Item>
      {row.note && <Item label="Ghi chú">{row.note}</Item>}
    </dl>
  );
}
