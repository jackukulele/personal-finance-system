import { supabase } from './supabase';

/** Thông báo lỗi Postgres (từ `raise exception` trong supabase/migrations) → tiếng Việt. */
export const ERROR_VI: Record<string, string> = {
  'actual_amount must be a whole number of VND': 'Số tiền thực tế phải là số nguyên (VND)',
  'actual_amount must not be negative': 'Số tiền thực tế không được âm',
  'actual_on is required': 'Cần nhập ngày thực tế',
  'amount must be a whole number of VND': 'Số tiền phải là số nguyên (VND)',
  'amount must be positive': 'Số tiền phải lớn hơn 0',
  'buy_price must be positive': 'Giá mua phải lớn hơn 0',
  'cannot correct amount after partial sell': 'Không được sửa số tiền sau khi đã bán một phần',
  'cannot sell more than remaining': 'Không được bán vượt số còn lại',
  'cannot transfer to the same sub-account': 'Không thể chuyển sang cùng một tiểu khoản',
  'cashflow is not pending': 'Khoản thu/chi này không còn ở trạng thái chờ',
  'cashflow not found': 'Không tìm thấy khoản thu/chi',
  'cost must equal principal for savings and cd': 'Giá vốn của tiết kiệm và CCTG luôn bằng tiền gốc',
  'cost must not be negative': 'Giá vốn không được âm',
  'direction must be in or out': 'Chiều phải là thu hoặc chi',
  'due_on is required': 'Cần nhập ngày đến hạn',
  'fee must not exceed proceeds': 'Phí không được vượt quá số tiền thu về',
  'fund_code is required': 'Cần nhập mã quỹ',
  'incoming cashflow requires payer and receiver': 'Khoản thu cần có người trả và người nhận',
  'invalid interest_mode': 'Hình thức trả lãi không hợp lệ',
  'invalid mode': 'Chế độ không hợp lệ',
  'invalid rate table row': 'Dòng trong bảng lãi không hợp lệ',
  'invalid unit': 'Đơn vị không hợp lệ',
  'maturity_on must be after opened_on': 'Ngày đáo hạn phải sau ngày gửi',
  'metal must be gold or silver': 'Kim loại phải là vàng hoặc bạc',
  'mode must be book or real': 'Chế độ phải là ghi sổ hoặc thực tế',
  'monthly_count must be between 1 and 120': 'Số tháng lặp lại phải từ 1 đến 120',
  'not a savings position': 'Không phải khoản tiết kiệm',
  'not matured yet': 'Chưa đến ngày đáo hạn',
  'outgoing cashflow requires executor': 'Khoản chi cần có người thực hiện',
  'position is not open': 'Khoản này đã đóng',
  'position not found': 'Không tìm thấy khoản này',
  'postpaid savings must not have prepaid_interest': 'Tiết kiệm trả lãi cuối kỳ không được có lãi trả trước',
  'prepaid savings requires prepaid_interest > 0': 'Tiết kiệm trả lãi trước cần lãi trả trước lớn hơn 0',
  'price_key is required': 'Cần nhập mã giá',
  'principal must be positive': 'Tiền gốc phải lớn hơn 0',
  'proceeds and fee must not be negative': 'Tiền thu về và phí không được âm',
  'proceeds is required for real transfer': 'Chuyển thực tế cần nhập tiền thu về',
  'quantity must be positive': 'Số lượng phải lớn hơn 0',
  'rate table must have rows': 'Bảng lãi phải có ít nhất một dòng',
  'rate table name is required': 'Cần nhập tên bảng lãi',
  'rate table not found': 'Không tìm thấy bảng lãi',
  'rate table rows overlap': 'Các dòng trong bảng lãi bị chồng lấn',
  'rollover only supports postpaid savings': 'Chỉ tái tục được tiết kiệm trả lãi cuối kỳ',
  'rollover only supports savings': 'Chỉ tái tục được khoản tiết kiệm',
  'sell_price must be positive': 'Giá bán phải lớn hơn 0',
  'split parts must sum to remaining': 'Tổng các phần tách phải bằng số còn lại',
  'sub-account not found': 'Không tìm thấy tiểu khoản',
  'subbook contributions must equal principal': 'Tổng các phần góp phải bằng tiền gốc',
  'subbook source must be an open prepaid_subbook savings': 'Nguồn phải là khoản tiết kiệm sổ con trả trước đang mở',
  'total must be positive': 'Tổng tiền phải lớn hơn 0',
  'transactions are append-only': 'Giao dịch chỉ được thêm, không được sửa hoặc xoá',
  'unit must be chi, luong, gram or kg': 'Đơn vị phải là chỉ, lượng, gram hoặc kg',
  'unit price must be positive': 'Đơn giá phải lớn hơn 0',
  'use fund_sell for fund lots': 'Lô quỹ phải bán bằng chức năng bán quỹ',
  'use fund_transfer for fund lots': 'Lô quỹ phải chuyển bằng chức năng chuyển quỹ',
  'use fund_transfer to change sub-account or owner': 'Đổi tiểu khoản hoặc chủ sở hữu phải dùng chức năng chuyển quỹ',
};

/** Thông báo có hậu tố động: khớp theo tiền tố, giữ lại phần hậu tố. */
const ERROR_VI_PREFIX: [string, string][] = [
  ['unknown field ', 'Trường không hợp lệ: '],
  ['no detail copier for asset type ', 'Chưa hỗ trợ sao chép chi tiết cho loại tài sản: '],
  ['unknown asset type: ', 'Loại tài sản không hợp lệ: '],
];

export function translateError(msg: string): string {
  const exact = ERROR_VI[msg];
  if (exact !== undefined) return exact;
  for (const [prefix, vi] of ERROR_VI_PREFIX) {
    if (msg.startsWith(prefix)) return vi + msg.slice(prefix.length);
  }
  return msg;
}

async function call<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(translateError(error.message));
  return data as T;
}

type Json = Record<string, unknown>;
type DateStr = string; // YYYY-MM-DD

export const api = {
  createSavings: (a: { base: Json; detail: Json; sources?: Json[] | null }) =>
    call<string>('create_savings', { base: a.base, detail: a.detail, sources: a.sources ?? null }),

  createCd: (a: { base: Json; detail: Json }) =>
    call<string>('create_cd', { base: a.base, detail: a.detail }),

  createMetal: (a: { base: Json; detail: Json }) =>
    call<string>('create_metal', { base: a.base, detail: a.detail }),

  saveRateTable: (a: { name: string; rows: Json[]; tableId?: string | null }) =>
    call<string>('save_rate_table', { name: a.name, rows: a.rows, table_id: a.tableId ?? null }),

  sellPosition: (a: {
    positionId: string;
    onDate: DateStr;
    quantity: number;
    proceeds: number;
    fee?: number;
  }) =>
    call<string>('sell_position', {
      position_id: a.positionId,
      on_date: a.onDate,
      quantity: a.quantity,
      proceeds: a.proceeds,
      fee: a.fee ?? 0,
    }),

  splitPosition: (a: { positionId: string; onDate: DateStr; parts: Json[] }) =>
    call<string[]>('split_position', {
      position_id: a.positionId,
      on_date: a.onDate,
      parts: a.parts,
    }),

  correctPosition: (a: {
    positionId: string;
    basePatch: Json;
    detailPatch: Json;
    reason: string;
  }) =>
    call<string>('correct_position', {
      position_id: a.positionId,
      base_patch: a.basePatch,
      detail_patch: a.detailPatch,
      reason: a.reason,
    }),

  rolloverSavings: (a: {
    positionId: string;
    onDate: DateStr;
    newPrincipal: number;
    newAnnualRate: number;
    newMaturityOn: DateStr;
    newTermMonths: number;
  }) =>
    call<string>('rollover_savings', {
      position_id: a.positionId,
      on_date: a.onDate,
      new_principal: a.newPrincipal,
      new_annual_rate: a.newAnnualRate,
      new_maturity_on: a.newMaturityOn,
      new_term_months: a.newTermMonths,
    }),

  fundBuy: (a: {
    subAccountId: string;
    onDate: DateStr;
    fundCode: string;
    units: number;
    unitPrice: number;
    total: number;
    platformTxnRef?: string | null;
    issuerId?: string | null;
  }) =>
    call<string>('fund_buy', {
      sub_account_id: a.subAccountId,
      on_date: a.onDate,
      fund_code: a.fundCode,
      units: a.units,
      unit_price: a.unitPrice,
      total: a.total,
      platform_txn_ref: a.platformTxnRef ?? null,
      issuer_id: a.issuerId ?? null,
    }),

  fundSell: (a: {
    subAccountId: string;
    fundCode: string;
    onDate: DateStr;
    units: number;
    proceeds: number;
    fee?: number;
  }) =>
    call<string>('fund_sell', {
      sub_account_id: a.subAccountId,
      fund_code: a.fundCode,
      on_date: a.onDate,
      units: a.units,
      proceeds: a.proceeds,
      fee: a.fee ?? 0,
    }),

  fundTransfer: (a: {
    fromSub: string;
    toSub: string;
    fundCode: string;
    onDate: DateStr;
    units: number;
    mode: 'book' | 'real';
    proceeds?: number | null;
    fee?: number;
    buyUnitPrice?: number | null;
    buyUnits?: number | null;
  }) =>
    call<string[]>('fund_transfer', {
      from_sub: a.fromSub,
      to_sub: a.toSub,
      fund_code: a.fundCode,
      on_date: a.onDate,
      units: a.units,
      mode: a.mode,
      proceeds: a.proceeds ?? null,
      fee: a.fee ?? 0,
      buy_unit_price: a.buyUnitPrice ?? null,
      buy_units: a.buyUnits ?? null,
    }),

  createPlannedCashflow: (a: { cashflow: Json; monthlyCount?: number }) =>
    call<string[]>('create_planned_cashflow', {
      p: a.cashflow,
      monthly_count: a.monthlyCount ?? 1,
    }),

  completePlannedCashflow: (a: { id: string; actualOn: DateStr; actualAmount: number }) =>
    call<void>('complete_planned_cashflow', {
      p_id: a.id,
      p_actual_on: a.actualOn,
      p_actual_amount: a.actualAmount,
    }),

  cancelPlannedCashflow: (a: { id: string }) =>
    call<void>('cancel_planned_cashflow', { p_id: a.id }),

  upsertManualPrice: (a: {
    priceKey: string;
    onDate: DateStr;
    unit: 'luong' | 'chi' | 'gram' | 'kg' | 'unit';
    buyPrice: number;
    sellPrice?: number | null;
  }) =>
    call<string>('upsert_manual_price', {
      price_key: a.priceKey,
      on_date: a.onDate,
      unit: a.unit,
      buy_price: a.buyPrice,
      sell_price: a.sellPrice ?? null,
    }),
};
