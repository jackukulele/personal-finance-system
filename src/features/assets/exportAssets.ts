import { toCsv } from '../../domain/csvExport';
import { todayVN } from '../../domain/dates';
import { ASSET_TYPE_LABEL, CLOSE_REASON_LABEL, type AssetRow } from './assetRows';

export const EXPORT_CONFIRM =
  'File này nằm ngoài vùng bảo vệ của app: số tài khoản, số hợp đồng và mã giao dịch được ghi đầy đủ, không che. Bạn vẫn muốn xuất file?';

const COLUMNS: { key: string; header: string }[] = [
  { key: 'code', header: 'Mã' },
  { key: 'type', header: 'Loại' },
  { key: 'status', header: 'Trạng thái' },
  { key: 'opened_on', header: 'Ngày mở' },
  { key: 'closed_on', header: 'Ngày đóng' },
  { key: 'close_reason', header: 'Lý do đóng' },
  { key: 'legal_owner', header: 'Chủ sở hữu pháp lý' },
  { key: 'real_owner', header: 'Chủ sở hữu thực' },
  { key: 'manager', header: 'Người quản lý' },
  { key: 'purpose', header: 'Mục đích' },
  { key: 'platform', header: 'Nơi mua / nền tảng' },
  { key: 'platform_txn_ref', header: 'Mã giao dịch' },
  { key: 'account_no', header: 'Số tài khoản' },
  { key: 'contract_no', header: 'Số hợp đồng' },
  { key: 'institution', header: 'Ngân hàng / tổ chức' },
  { key: 'sub_account', header: 'Tiểu khoản' },
  { key: 'fund_code', header: 'Mã quỹ' },
  { key: 'product', header: 'Sản phẩm' },
  { key: 'unit', header: 'Đơn vị' },
  { key: 'amount', header: 'Số tiền / số lượng gốc' },
  { key: 'remaining', header: 'Còn lại' },
  { key: 'cost', header: 'Giá vốn phần còn lại (VND)' },
  { key: 'maturity_on', header: 'Ngày đáo hạn' },
  { key: 'annual_rate', header: 'Lãi suất (%/năm)' },
  { key: 'value', header: 'Giá trị hiện tại (VND)' },
  { key: 'price_date', header: 'Ngày giá' },
  { key: 'stale', header: 'Giá cũ' },
  { key: 'note', header: 'Ghi chú' },
];

/** Giá trị và giá vốn chỉ có ý nghĩa với vị thế đang mở; vị thế đã đóng để trống. */
function record(r: AssetRow): Record<string, unknown> {
  const open = r.status === 'open';
  return {
    code: r.code,
    type: ASSET_TYPE_LABEL[r.assetType],
    status: r.statusLabel,
    opened_on: r.openedOn,
    closed_on: r.closedOn,
    close_reason: r.closeReason ? (CLOSE_REASON_LABEL[r.closeReason] ?? r.closeReason) : null,
    legal_owner: r.legalOwner,
    real_owner: r.realOwner,
    manager: r.manager,
    purpose: r.purpose,
    platform: r.platform,
    platform_txn_ref: r.platformTxnRef,
    account_no: r.accountNo,
    contract_no: r.contractNo,
    institution: r.institution,
    sub_account: r.subAccount,
    fund_code: r.fundCode,
    product: r.product,
    unit: r.unit,
    amount: r.amount,
    remaining: open ? r.remaining : null,
    cost: open ? r.cost : null,
    maturity_on: r.maturityOn,
    annual_rate: r.annualRate === null ? null : Math.round(r.annualRate * 100000) / 1000,
    value: r.valuation ? r.valuation.value : null,
    price_date: r.valuation?.priceDate ?? null,
    stale: r.valuation ? (r.valuation.stale ? 'Có' : 'Không') : null,
    note: r.note,
  };
}

export function buildAssetsCsv(rows: AssetRow[]): string {
  return toCsv(rows.map(record), COLUMNS);
}

export function csvFilename(today: string = todayVN()): string {
  return `tai-san-${today}.csv`;
}

export function downloadCsv(filename: string, csv: string): void {
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** Hỏi xác nhận (file nằm ngoài vùng bảo vệ) rồi tải xuống; trả true nếu đã tải. */
export function exportAssets(rows: AssetRow[]): boolean {
  if (!window.confirm(EXPORT_CONFIRM)) return false;
  downloadCsv(csvFilename(), buildAssetsCsv(rows));
  return true;
}
