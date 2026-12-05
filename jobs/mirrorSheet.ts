import { todayVN } from '../src/domain/dates';
import { toNum } from '../src/domain/money';
import type { RateRow } from '../src/domain/cd';
import type { Quote } from '../src/domain/valuation';
import {
  ASSET_TYPE_LABEL,
  buildAssetRow,
  type AssetContext,
  type RawPosition,
} from '../src/features/assets/assetRows';
import type { SheetValues, SheetsApi } from './lib/google';
import { TABLES, type Row, type Snapshot } from './lib/supabaseAdmin';

export const CURRENT_TAB = 'Gia tri hien tai';
const MAX_CELL = 50_000; // giới hạn ký tự mỗi ô của Google Sheets

function cell(v: unknown): string | number {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  const s = typeof v === 'string' ? v : JSON.stringify(v);
  return s.length > MAX_CELL ? s.slice(0, MAX_CELL) : s;
}

/** Hàng đầu là header (hợp các khóa theo thứ tự gặp); bảng rỗng cho ra mảng rỗng. */
export function tableToSheetValues(rows: Record<string, unknown>[]): SheetValues {
  if (rows.length === 0) return [];
  const keys: string[] = [];
  const seen = new Set<string>();
  for (const r of rows) {
    for (const k of Object.keys(r)) {
      if (!seen.has(k)) {
        seen.add(k);
        keys.push(k);
      }
    }
  }
  return [keys, ...rows.map((r) => keys.map((k) => cell(r[k])))];
}

const byPosition = (rows: Row[] | undefined) => new Map((rows ?? []).map((r) => [String(r.position_id), r]));

/** Mỗi vị thế đang mở một dòng: mã, loại, chủ sở hữu, mục đích, giá trị, ngày giá, giá cũ?. */
export function currentValuesTab(snap: Snapshot, today: string): SheetValues {
  const names = new Map((snap.catalog_items ?? []).map((c) => [String(c.id), String(c.name)]));
  const quotes: Quote[] = (snap.prices ?? []).map((p) => ({
    priceKey: String(p.price_key),
    onDate: String(p.on_date),
    unit: String(p.unit),
    buyPrice: toNum(p.buy_price as string | number),
  }));
  const rateRows = new Map<string, RateRow[]>();
  for (const r of snap.rate_table_rows ?? []) {
    const id = String(r.table_id);
    const list = rateRows.get(id) ?? [];
    list.push({
      unit: r.unit as RateRow['unit'],
      fromN: Number(r.from_n),
      toN: Number(r.to_n),
      annualRate: toNum(r.annual_rate as string | number),
    });
    rateRows.set(id, list);
  }
  const testIds = new Set(
    (snap.catalog_items ?? []).filter((c) => c.is_test === true).map((c) => String(c.id)),
  );
  const ctx: AssetContext = {
    names,
    testIds,
    subAccounts: new Map((snap.fund_sub_accounts ?? []).map((s) => [String(s.id), String(s.name)])),
    quotes,
    rateRows,
    today,
  };
  const details = {
    savings: byPosition(snap.savings_details),
    cd: byPosition(snap.cd_details),
    metal: byPosition(snap.metal_details),
    fund_lot: byPosition(snap.fund_details),
  };

  const out: SheetValues = [['Mã', 'Loại', 'Chủ sở hữu', 'Mục đích', 'Giá trị', 'Ngày giá', 'Giá cũ?']];
  for (const p of snap.positions ?? []) {
    if (p.status !== 'open') continue;
    const type = p.asset_type as RawPosition['asset_type'];
    const detail = details[type].get(String(p.id));
    const raw = {
      ...p,
      savings_details: type === 'savings' ? detail : null,
      cd_details: type === 'cd' ? detail : null,
      metal_details: type === 'metal' ? detail : null,
      fund_details: type === 'fund_lot' ? detail : null,
    } as unknown as RawPosition;
    const row = buildAssetRow(raw, ctx);
    if (row.isTest) continue; // dữ liệu test không vào báo cáo
    out.push([
      row.code,
      ASSET_TYPE_LABEL[row.assetType],
      row.realOwner ?? '',
      row.purpose ?? '',
      row.valuation ? row.valuation.value : '',
      row.valuation?.priceDate ?? '',
      row.valuation?.stale ? 'Có' : '',
    ]);
  }
  return out;
}

/** Ghi lại mọi bảng (mỗi bảng một tab) và tab giá trị hiện tại; tạo Sheet mới nếu chưa có id. */
export async function mirrorSheet(opts: {
  snapshot: Snapshot;
  sheets: SheetsApi;
  sheetId?: string;
  now?: Date;
  /** Gọi ngay sau khi tạo Sheet mới, trước khi ghi tab: để id không bị mất nếu bước ghi sau đó lỗi. */
  onCreated?: (sheetId: string) => void | Promise<void>;
}): Promise<{ sheetId: string; created: boolean; tabs: number }> {
  const tabNames = [...TABLES.map((t) => t.name), CURRENT_TAB];
  let sheetId = opts.sheetId ?? '';
  const created = !sheetId;
  if (created) {
    sheetId = await opts.sheets.createSpreadsheet('Tai chinh - ban sao hang ngay', tabNames);
    await opts.onCreated?.(sheetId);
  }

  for (const t of TABLES) {
    await opts.sheets.writeTab(sheetId, t.name, tableToSheetValues(opts.snapshot[t.name] ?? []));
  }
  await opts.sheets.writeTab(sheetId, CURRENT_TAB, currentValuesTab(opts.snapshot, todayVN(opts.now)));
  return { sheetId, created, tabs: tabNames.length };
}
