import { REQUIRED_COLUMNS, TEMPLATE_COLUMNS } from './templates';
import { Row, readCsv, type Ctx } from './reader';
import type { CatalogIndex, ImportError, ImportOp, ImportType, ParseResult } from './types';

const MODES = ['postpaid', 'prepaid_spent', 'prepaid_subbook'] as const;
const METALS = ['gold', 'silver'] as const;
const METAL_ALIASES = { vang: 'gold', bac: 'silver' } as const;
const METAL_UNITS = ['chi', 'luong', 'gram', 'kg'] as const;
const PRICE_UNITS = [...METAL_UNITS, 'unit'] as const;

type RawRow = { line: number; cells: Record<string, string> };

function baseOf(r: Row, opened: string | null) {
  return {
    opened_on: opened,
    legal_owner_id: r.catalog('person', 'legal_owner'),
    real_owner_id: r.catalog('person', 'real_owner'),
    manager_id: r.catalog('person', 'manager'),
    purpose_id: r.catalog('purpose', 'purpose'),
    platform_id: r.catalog('platform', 'platform'),
    platform_txn_ref: r.str('platform_txn_ref') || null,
    note: r.str('note') || null,
  };
}

/** Dòng đóng/bán: cột ngày và proceeds phải cùng có hoặc cùng không. */
function closing(r: Row, dateCol: string, opened: string | null) {
  const hasDate = r.str(dateCol) !== '';
  const hasProceeds = r.str('proceeds') !== '';
  if (!hasDate && !hasProceeds) return null;
  if (!hasDate) {
    r.fail(`Có proceeds nhưng thiếu cột ${dateCol}`);
    return null;
  }
  const on = r.date(dateCol);
  const proceeds = r.vnd('proceeds');
  if (on && opened && on < opened) r.fail(`Cột ${dateCol}: không được trước ngày mở`);
  return on !== null && proceeds !== null ? { on, proceeds } : null;
}

function parseCreateRows(type: 'savings' | 'cd' | 'metal', rows: RawRow[], cx: Ctx, out: ImportOp[]) {
  const firstLine = new Map<string, number>();
  for (const { line, cells } of rows) {
    const k = (cells.import_key ?? '').trim();
    if (k && !firstLine.has(k)) firstLine.set(k, line);
  }
  const openedByKey = new Map<string, string | null>();
  for (const { line, cells } of rows) {
    const r = new Row(line, cells, cx);
    const key = r.str('import_key');
    if (key === '') r.fail('Thiếu giá trị cột import_key');
    else if (firstLine.get(key) !== line) r.fail(`import_key "${key}" bị trùng (đã dùng ở dòng ${firstLine.get(key)})`);
    const opened = r.date('opened_on');
    const ops: ImportOp[] = [];
    const push = (date: string | null, kind: string, payload: unknown) => {
      if (date) ops.push({ line, date, kind, payload });
    };

    if (type === 'metal') {
      const quantity = r.qty('quantity', 6);
      const total = r.vnd('total', true, true);
      const metal = r.oneOf('metal', METALS, METAL_ALIASES);
      const unit = r.oneOf('unit', METAL_UNITS);
      const unitPrice = r.vnd('unit_price', false, true);
      const priceKey = r.str('price_key');
      if (!priceKey) r.fail('Thiếu giá trị cột price_key');
      const sold = closing(r, 'sold_on', opened);
      let soldQty = quantity;
      if (r.str('sold_quantity') !== '') {
        if (r.str('sold_on') === '') r.fail('Có sold_quantity nhưng thiếu sold_on');
        soldQty = r.qty('sold_quantity', 6);
        if (soldQty !== null && quantity !== null && soldQty > quantity) r.fail('Cột sold_quantity: vượt số lượng mua');
      }
      push(opened, 'create_metal', {
        importKey: key,
        base: { ...baseOf(r, opened), quantity, total },
        detail: {
          metal,
          product: r.str('product') || null,
          guarantor_id: r.catalog('institution', 'guarantor'),
          unit,
          unit_price: unitPrice,
          price_key: priceKey,
        },
      });
      if (sold && soldQty !== null) push(sold.on, 'sell', { importKey: key, quantity: soldQty, proceeds: sold.proceeds });
    } else {
      const principal = r.vnd('principal', true, true);
      const maturity = r.date('maturity_on');
      if (opened && maturity && maturity <= opened) r.fail('Cột maturity_on: phải sau ngày mở');
      const base = { ...baseOf(r, opened), principal };
      if (type === 'savings') {
        const termMonths = r.int('term_months');
        const annualRate = r.percent('annual_rate_pct');
        const mode = r.oneOf('interest_mode', MODES);
        const prepaid = r.vnd('prepaid_interest', mode !== null && mode !== 'postpaid', true);
        if (mode === 'postpaid' && prepaid !== null) r.fail('Trả lãi cuối kỳ không có prepaid_interest');
        push(opened, 'create_savings', {
          importKey: key,
          base,
          detail: {
            account_no: r.str('account_no') || null,
            bank_id: r.catalog('institution', 'bank'),
            has_paper_book: r.bool('has_paper_book'),
            term_months: termMonths,
            maturity_on: maturity,
            annual_rate: annualRate,
            interest_mode: mode,
            prepaid_interest: mode === 'postpaid' ? null : prepaid,
          },
        });
      } else {
        const tableId = r.existing('rateTable', 'rate_table_name', 'bảng lãi');
        push(opened, 'create_cd', {
          importKey: key,
          base,
          detail: {
            contract_no: r.str('contract_no') || null,
            issuer_id: r.catalog('institution', 'issuer'),
            maturity_on: maturity,
            rate_table_id: tableId,
            expected_at_maturity: null,
          },
        });
      }
      const closed = closing(r, 'closed_on', opened);
      if (closed && principal !== null) push(closed.on, 'sell', { importKey: key, quantity: principal, proceeds: closed.proceeds });
      const parent = r.str('parent_import_key');
      if (parent) {
        const pl = firstLine.get(parent);
        if (pl === undefined) r.fail(`parent_import_key "${parent}" không khớp import_key nào`);
        else if (pl >= line) r.fail(`parent_import_key "${parent}" phải nằm ở dòng phía trước (dòng ${pl})`);
        else {
          const po = openedByKey.get(parent);
          // set_parent chạy khi cả hai đã tồn tại: ngày muộn hơn trong hai ngày mở.
          push(po && opened && po > opened ? po : opened, 'set_parent', { childKey: key, parentKey: parent });
        }
      }
    }
    if (r.flush()) out.push(...ops);
    if (key && firstLine.get(key) === line) openedByKey.set(key, opened);
  }
}

function parseFundRows(rows: RawRow[], cx: Ctx, out: ImportOp[]) {
  for (const { line, cells } of rows) {
    const r = new Row(line, cells, cx);
    const op = r.oneOf('op', ['buy', 'sell'] as const);
    const date = r.date('date');
    const subAccountId = r.existing('subAccount', 'sub_account', 'tiểu khoản');
    const fundCode = r.str('fund_code');
    if (!fundCode) r.fail('Thiếu giá trị cột fund_code');
    const units = r.qty('units', 6);
    let payload: unknown = null;
    if (op === 'buy') {
      const unitPrice = r.qty('unit_price', 4);
      const total = r.vnd('total', true, true);
      payload = { subAccountId, fundCode, units, unitPrice, total, platformTxnRef: r.str('platform_txn_ref') || null };
    } else if (op === 'sell') {
      const proceeds = r.vnd('proceeds');
      const fee = r.vnd('fee', false) ?? 0;
      if (proceeds !== null && fee > proceeds) r.fail('Cột fee: không được vượt proceeds');
      payload = { subAccountId, fundCode, units, proceeds, fee };
    }
    if (r.flush() && date && op) out.push({ line, date, kind: op === 'buy' ? 'fund_buy' : 'fund_sell', payload });
  }
}

function parsePriceRows(rows: RawRow[], cx: Ctx, out: ImportOp[]) {
  for (const { line, cells } of rows) {
    const r = new Row(line, cells, cx);
    const priceKey = r.str('price_key');
    if (!priceKey) r.fail('Thiếu giá trị cột price_key');
    const date = r.date('date');
    const unit = r.oneOf('unit', PRICE_UNITS);
    const price = (col: string, required: boolean) =>
      unit === 'unit' ? r.qty(col, 4, required) : r.vnd(col, required, true);
    const buyPrice = unit ? price('buy_price', true) : null;
    const sellPrice = unit ? price('sell_price', false) : null;
    if (r.flush() && date) out.push({ line, date, kind: 'price', payload: { priceKey, onDate: date, unit, buyPrice, sellPrice } });
  }
}

/** Phân tích CSV thành các thao tác (thuần, không I/O). Thứ tự thực thi: dùng `orderOps`. */
export function parseImport(type: ImportType, csv: string, catalogs: CatalogIndex): ParseResult {
  const cx: Ctx = { catalogs, errors: [], unknown: new Map() };
  const { header, headerLine, rows, rowErrors, fileError } = readCsv(csv);
  if (fileError) return { ops: [], errors: [fileError], unknownNames: [] };
  const headerErrors: ImportError[] = [];
  const missing = REQUIRED_COLUMNS[type].filter((c) => !header.includes(c));
  if (missing.length > 0) headerErrors.push({ line: headerLine, message: `Thiếu cột bắt buộc: ${missing.join(', ')}` });
  const known = new Set(TEMPLATE_COLUMNS[type]);
  const unknownCols = [...new Set(header.filter((h) => h !== '' && !known.has(h)))];
  for (const h of unknownCols) {
    headerErrors.push({ line: headerLine, message: `Cột không nhận ra: "${h}" (kiểm tra chính tả so với tệp mẫu)` });
  }
  if (headerErrors.length > 0) return { ops: [], errors: headerErrors, unknownNames: [] };
  cx.errors.push(...rowErrors);
  const ops: ImportOp[] = [];
  if (type === 'fund_ops') parseFundRows(rows, cx, ops);
  else if (type === 'prices') parsePriceRows(rows, cx, ops);
  else parseCreateRows(type, rows, cx, ops);
  cx.errors.sort((a, b) => a.line - b.line);
  return { ops, errors: cx.errors, unknownNames: [...cx.unknown.values()] };
}
