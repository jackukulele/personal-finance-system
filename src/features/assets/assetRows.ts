import { toNum } from '../../domain/money';
import { savingsStatusLabel } from '../../domain/savings';
import { positionValueOn, type PositionForValuation, type Quote, type Valuation } from '../../domain/valuation';
import type { RateRow } from '../../domain/cd';
import type { MetalUnit } from '../../domain/units';
import type { AssetType } from './filters';

export const POSITION_SELECT =
  '*, savings_details(*), cd_details(*), metal_details(*), fund_details(*)';

type Num = string | number | null;
type Embedded = Record<string, unknown> | Record<string, unknown>[] | null | undefined;

/** Hàng `positions` thô từ supabase kèm bảng chi tiết nhúng. */
export type RawPosition = {
  id: string;
  code: string;
  asset_type: AssetType;
  status: 'open' | 'closed';
  parent_id: string | null;
  opened_on: string;
  closed_on: string | null;
  close_reason: string | null;
  legal_owner_id: string | null;
  real_owner_id: string | null;
  manager_id: string | null;
  purpose_id: string | null;
  platform_id: string | null;
  platform_txn_ref: string | null;
  note: string | null;
  amount: Num;
  remaining: Num;
  cost: Num;
  savings_details?: Embedded;
  cd_details?: Embedded;
  metal_details?: Embedded;
  fund_details?: Embedded;
};

export type AssetContext = {
  names: Map<string, string>;
  /** Id các mục danh mục đánh dấu test; tài sản dùng bất kỳ mục nào trong đó là tài sản test. */
  testIds?: Set<string>;
  subAccounts: Map<string, string>;
  quotes: Quote[];
  rateRows: Map<string, RateRow[]>;
  today: string;
};

export type InterestMode = 'postpaid' | 'prepaid_spent' | 'prepaid_subbook';

export type AssetRow = {
  id: string;
  code: string;
  assetType: AssetType;
  status: 'open' | 'closed';
  parentId: string | null;
  openedOn: string;
  closedOn: string | null;
  closeReason: string | null;
  legalOwnerId: string | null;
  realOwnerId: string | null;
  managerId: string | null;
  purposeId: string | null;
  platformId: string | null;
  subAccountId: string | null;
  legalOwner: string | null;
  realOwner: string | null;
  manager: string | null;
  purpose: string | null;
  platform: string | null;
  institution: string | null;
  subAccount: string | null;
  platformTxnRef: string | null;
  note: string | null;
  amount: number;
  remaining: number;
  cost: number;
  accountNo: string | null;
  contractNo: string | null;
  product: string | null;
  fundCode: string | null;
  maturityOn: string | null;
  /** Phân số, vd 0.055. */
  annualRate: number | null;
  termMonths: number | null;
  interestMode: InterestMode | null;
  unit: string | null;
  priceKey: string | null;
  metal: string | null;
  statusLabel: string;
  /** Dùng mục danh mục test (chủ sở hữu, người quản lý, mục đích, nền tảng): loại khỏi báo cáo. */
  isTest: boolean;
  /** null khi đã đóng (không bao giờ định giá) hoặc không tính được. */
  valuation: Valuation | null;
  /** Bảng chi tiết (cột snake_case) cho CorrectDialog. */
  detail: Record<string, unknown>;
};

const one = (e: Embedded): Record<string, unknown> =>
  (Array.isArray(e) ? e[0] : e) ?? {};
const str = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);
const numOrNull = (v: unknown): number | null =>
  v === null || v === undefined ? null : toNum(v as string | number);

export const OPEN_LABEL = 'Đang mở';
export const CLOSED_LABEL = 'Đã đóng';
export const OVERDUE_LABEL = 'Quá hạn chờ xử lý';

function statusLabelOf(
  assetType: AssetType,
  status: 'open' | 'closed',
  maturityOn: string | null,
  today: string,
): string {
  if (assetType === 'savings' && maturityOn) {
    const s = savingsStatusLabel(status, maturityOn, today);
    return s === 'overdue' ? OVERDUE_LABEL : s === 'closed' ? CLOSED_LABEL : OPEN_LABEL;
  }
  return status === 'closed' ? CLOSED_LABEL : OPEN_LABEL;
}

function valuationInput(r: AssetRow, ctx: AssetContext): PositionForValuation | null {
  const base = { status: r.status, cost: r.cost } as const;
  switch (r.assetType) {
    case 'savings':
      if (!r.maturityOn || r.annualRate === null || !r.interestMode) return null;
      return {
        ...base,
        assetType: 'savings',
        savings: {
          principal: r.remaining,
          openedOn: r.openedOn,
          maturityOn: r.maturityOn,
          annualRate: r.annualRate,
          interestMode: r.interestMode,
        },
      };
    case 'cd': {
      if (!r.maturityOn) return null;
      const tableId = str(r.detail.rate_table_id);
      return {
        ...base,
        assetType: 'cd',
        cd: {
          principal: r.remaining,
          openedOn: r.openedOn,
          maturityOn: r.maturityOn,
          rows: (tableId && ctx.rateRows.get(tableId)) || [],
        },
      };
    }
    case 'metal':
      if (!r.unit || !r.priceKey) return null;
      return { ...base, assetType: 'metal', remaining: r.remaining, unit: r.unit as MetalUnit, priceKey: r.priceKey };
    case 'fund_lot':
      if (!r.fundCode) return null;
      return { ...base, assetType: 'fund_lot', remaining: r.remaining, fundCode: r.fundCode };
  }
}

/** Chỉ gọi positionValueOn cho vị thế đang mở (đã đóng giữ cost cũ, không được định giá). */
function valueOf(r: AssetRow, ctx: AssetContext): Valuation | null {
  if (r.status !== 'open') return null;
  const input = valuationInput(r, ctx);
  if (!input) return null;
  try {
    return positionValueOn(input, ctx.today, ctx.quotes);
  } catch {
    return null;
  }
}

export function buildAssetRow(p: RawPosition, ctx: AssetContext): AssetRow {
  const detail =
    p.asset_type === 'savings' ? one(p.savings_details)
    : p.asset_type === 'cd' ? one(p.cd_details)
    : p.asset_type === 'metal' ? one(p.metal_details)
    : one(p.fund_details);
  const name = (id: string | null) => (id ? (ctx.names.get(id) ?? null) : null);
  const subId = str(detail.sub_account_id);
  const instId = str(detail.bank_id) ?? str(detail.issuer_id) ?? str(detail.guarantor_id);
  const maturityOn = str(detail.maturity_on);
  const row: AssetRow = {
    id: p.id,
    code: p.code,
    assetType: p.asset_type,
    status: p.status,
    parentId: p.parent_id,
    openedOn: p.opened_on,
    closedOn: p.closed_on,
    closeReason: p.close_reason,
    legalOwnerId: p.legal_owner_id,
    realOwnerId: p.real_owner_id,
    managerId: p.manager_id,
    purposeId: p.purpose_id,
    platformId: p.platform_id,
    subAccountId: subId,
    legalOwner: name(p.legal_owner_id),
    realOwner: name(p.real_owner_id),
    manager: name(p.manager_id),
    purpose: name(p.purpose_id),
    platform: name(p.platform_id),
    institution: name(instId),
    subAccount: subId ? (ctx.subAccounts.get(subId) ?? null) : null,
    platformTxnRef: p.platform_txn_ref,
    note: p.note,
    amount: toNum(p.amount),
    remaining: toNum(p.remaining),
    cost: toNum(p.cost),
    accountNo: str(detail.account_no),
    contractNo: str(detail.contract_no),
    product: str(detail.product),
    fundCode: str(detail.fund_code),
    maturityOn,
    annualRate: numOrNull(detail.annual_rate),
    termMonths: numOrNull(detail.term_months),
    interestMode: (str(detail.interest_mode) as InterestMode | null),
    unit: str(detail.unit),
    priceKey: str(detail.price_key),
    metal: str(detail.metal),
    statusLabel: statusLabelOf(p.asset_type, p.status, maturityOn, ctx.today),
    isTest: [p.legal_owner_id, p.real_owner_id, p.manager_id, p.purpose_id, p.platform_id].some(
      (id) => id !== null && (ctx.testIds?.has(id) ?? false),
    ),
    valuation: null,
    detail,
  };
  row.valuation = valueOf(row, ctx);
  return row;
}

/** Bản ghi phẳng (snake_case) cho matchesSearch. */
export function searchRecord(r: AssetRow): Record<string, unknown> {
  return {
    code: r.code,
    account_no: r.accountNo,
    contract_no: r.contractNo,
    platform_txn_ref: r.platformTxnRef,
    note: r.note,
    legal_owner: r.legalOwner,
    real_owner: r.realOwner,
    manager: r.manager,
    purpose: r.purpose,
    platform: r.platform,
    institution: r.institution,
    sub_account: r.subAccount,
    fund_code: r.fundCode,
    product: r.product,
  };
}

export const ASSET_TYPE_LABEL: Record<AssetType, string> = {
  savings: 'Tiết kiệm',
  cd: 'CCTG',
  metal: 'Vàng / Bạc',
  fund_lot: 'Quỹ',
};

export const CLOSE_REASON_LABEL: Record<string, string> = {
  sold: 'Đã bán',
  split: 'Đã tách',
  corrected: 'Đã sửa',
  rolled_over: 'Đã tái tục',
  transferred: 'Đã chuyển',
};

export const TXN_KIND_LABEL: Record<string, string> = {
  buy: 'Mua',
  sell: 'Bán',
  split_out: 'Tách (đóng)',
  split_in: 'Tách (mới)',
  correct: 'Sửa',
  rollover_out: 'Tái tục (đóng)',
  rollover_in: 'Tái tục (mới)',
  transfer_out: 'Chuyển (đi)',
  transfer_in: 'Chuyển (đến)',
  interest_prepaid: 'Lãi trả trước',
};

/** Tiền VND (savings/cd) hay số lượng (metal/fund_lot). */
export const isQuantityAsset = (t: AssetType) => t === 'metal' || t === 'fund_lot';
