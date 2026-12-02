import type { ImportType } from './types';

const OWNERS = ['legal_owner', 'real_owner', 'manager', 'purpose'];

/** Cột của từng mẫu, đúng thứ tự trong public/templates/*.csv. */
export const TEMPLATE_COLUMNS: Record<ImportType, string[]> = {
  savings: [
    'import_key', 'opened_on', 'account_no', 'platform', 'bank', 'has_paper_book', 'term_months',
    'maturity_on', 'annual_rate_pct', 'principal', 'interest_mode', 'prepaid_interest', ...OWNERS,
    'platform_txn_ref', 'note', 'parent_import_key', 'closed_on', 'proceeds',
  ],
  cd: [
    'import_key', 'opened_on', 'contract_no', 'issuer', 'rate_table_name', 'platform', 'maturity_on',
    'principal', ...OWNERS, 'platform_txn_ref', 'note', 'parent_import_key', 'closed_on', 'proceeds',
  ],
  metal: [
    'import_key', 'opened_on', 'metal', 'product', 'guarantor', 'unit', 'quantity', 'unit_price',
    'total', 'price_key', 'platform', ...OWNERS, 'platform_txn_ref', 'note', 'sold_on',
    'sold_quantity', 'proceeds',
  ],
  fund_ops: [
    'op', 'date', 'sub_account', 'fund_code', 'units', 'unit_price', 'total', 'proceeds', 'fee',
    'platform_txn_ref',
  ],
  prices: ['price_key', 'date', 'unit', 'buy_price', 'sell_price'],
};

/** Cột bắt buộc (thiếu cột → một lỗi tiêu đề duy nhất). */
export const REQUIRED_COLUMNS: Record<ImportType, string[]> = {
  savings: ['import_key', 'opened_on', 'term_months', 'maturity_on', 'annual_rate_pct', 'principal', 'interest_mode'],
  cd: ['import_key', 'opened_on', 'maturity_on', 'principal', 'rate_table_name'],
  metal: ['import_key', 'opened_on', 'metal', 'unit', 'quantity', 'total', 'price_key'],
  fund_ops: ['op', 'date', 'sub_account', 'fund_code', 'units'],
  prices: ['price_key', 'date', 'unit', 'buy_price'],
};
