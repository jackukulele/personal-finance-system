/** Bỏ dấu, lowercase, đ → d. */
export function normalizeVi(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/đ/g, 'd');
}

/** Các trường được tìm kiếm (tên danh mục, không phải id). */
export const SEARCH_FIELDS = [
  'code',
  'account_no',
  'contract_no',
  'platform_txn_ref',
  'note',
  'legal_owner',
  'real_owner',
  'manager',
  'purpose',
  'platform',
  'institution',
  'sub_account',
  'fund_code',
  'product',
] as const;

/** Đúng khi mọi từ của q xuất hiện trong chuỗi gộp đã chuẩn hoá của các trường tìm kiếm. */
export function matchesSearch(row: Record<string, unknown>, q: string): boolean {
  const tokens = normalizeVi(q).split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;
  const hay = normalizeVi(
    SEARCH_FIELDS.map((k) => row[k])
      .filter((v): v is string | number => typeof v === 'string' || typeof v === 'number')
      .join(' '),
  );
  return tokens.every((t) => hay.includes(t));
}
